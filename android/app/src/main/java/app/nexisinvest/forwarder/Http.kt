package app.nexisinvest.forwarder

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** What the caller should do with a delivery result. */
enum class Outcome {
    /** 2xx — the server has the message. */
    SUCCESS,

    /** Network trouble, 5xx, 408 or 429 — try again later, keep the message. */
    RETRY,

    /** 4xx other than 408/429 — the server will never accept this; drop it. */
    PERMANENT
}

data class HttpResult(val code: Int, val outcome: Outcome, val detail: String)

/**
 * Signed JSON POST over HTTPS, on plain `HttpURLConnection` so the app needs no HTTP library.
 *
 * Signing contract (the server must do exactly the same):
 *   body      = the raw UTF-8 bytes of the JSON, byte for byte as sent
 *   signature = lowercase hex HMAC-SHA256(sharedSecret, "<timestamp>." + body)
 *   headers   = x-nexis-timestamp: epoch SECONDS, x-nexis-signature: that hex
 * The timestamp is inside the signed message, so the server's 5-minute window
 * also stops an old captured request from being replayed.
 */
object Http {

    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 20_000
    private const val MAX_DETAIL_CHARS = 200

    /** Pure, so it can be unit tested without a network. */
    fun classify(code: Int): Outcome = when {
        code in 200..299 -> Outcome.SUCCESS
        code == 408 || code == 429 -> Outcome.RETRY
        code in 400..499 -> Outcome.PERMANENT
        else -> Outcome.RETRY
    }

    fun postSigned(endpoint: String, secret: String, jsonBody: String): HttpResult {
        if (secret.isBlank()) {
            return HttpResult(0, Outcome.RETRY, "Shared secret is not set")
        }

        val url = try {
            URL(endpoint)
        } catch (e: Exception) {
            return HttpResult(0, Outcome.PERMANENT, "Invalid server address")
        }
        if (!url.protocol.equals("https", ignoreCase = true)) {
            return HttpResult(0, Outcome.PERMANENT, "Server address must start with https://")
        }

        // Sign the exact bytes that go on the wire — never a re-serialised copy.
        val payload = jsonBody.toByteArray(Charsets.UTF_8)
        val timestampSeconds = (System.currentTimeMillis() / 1000L).toString()
        val signature = Hmac.sha256Hex(secret, "$timestampSeconds.".toByteArray(Charsets.UTF_8) + payload)

        var connection: HttpURLConnection? = null
        return try {
            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                doOutput = true
                useCaches = false
                setFixedLengthStreamingMode(payload.size)
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("x-nexis-timestamp", timestampSeconds)
                setRequestProperty("x-nexis-signature", signature)
            }

            connection.outputStream.use { stream ->
                stream.write(payload)
                stream.flush()
            }

            val code = connection.responseCode
            val outcome = classify(code)
            val stream = if (outcome == Outcome.SUCCESS) {
                connection.inputStream
            } else {
                connection.errorStream
            }
            val text = stream
                ?.bufferedReader(Charsets.UTF_8)
                ?.use { it.readText() }
                ?.trim()
                ?.take(MAX_DETAIL_CHARS)
                .orEmpty()

            HttpResult(
                code = code,
                outcome = outcome,
                detail = if (text.isEmpty()) "HTTP $code" else "HTTP $code: $text"
            )
        } catch (e: IOException) {
            // Never include the secret in an error string.
            HttpResult(0, Outcome.RETRY, describe(e))
        } catch (e: Exception) {
            HttpResult(0, Outcome.RETRY, describe(e))
        } finally {
            try {
                connection?.disconnect()
            } catch (e: Exception) {
                // Nothing useful to do here.
            }
        }
    }

    private fun describe(e: Exception): String =
        e.javaClass.simpleName + ": " + (e.message?.take(MAX_DETAIL_CHARS) ?: "no details")
}
