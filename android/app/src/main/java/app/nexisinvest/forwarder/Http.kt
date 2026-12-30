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

/**
 * [detail] is a short one-line summary for the diagnostic lines in Advanced; [body] is the whole
 * response text (capped), which the app reads for the operator list and test results.
 * [code] is 0 when no HTTP answer arrived at all.
 */
data class HttpResult(
    val code: Int,
    val outcome: Outcome,
    val detail: String,
    val body: String = ""
)

/**
 * JSON POSTs over HTTPS, on plain `HttpURLConnection` so the app needs no HTTP library.
 *
 * Signing contract for [postSigned] (the server must do exactly the same):
 *   body      = the raw UTF-8 bytes of the JSON, byte for byte as sent
 *   signature = lowercase hex HMAC-SHA256(sharedSecret, "<timestamp>." + body)
 *   headers   = x-nexis-timestamp: epoch SECONDS, x-nexis-signature: that hex
 * The timestamp is inside the signed message, so the server's 5-minute window
 * also stops an old captured request from being replayed.
 *
 * [postJson] is unsigned and only used for pairing, which is what hands the phone its secret.
 */
object Http {

    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 20_000
    private const val MAX_DETAIL_CHARS = 200
    private const val MAX_BODY_CHARS = 64 * 1024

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
        val url = httpsUrl(endpoint) ?: return invalidAddress(endpoint)

        // Sign the exact bytes that go on the wire — never a re-serialised copy.
        val payload = jsonBody.toByteArray(Charsets.UTF_8)
        val timestampSeconds = (System.currentTimeMillis() / 1000L).toString()
        val signature = Hmac.sha256Hex(secret, "$timestampSeconds.".toByteArray(Charsets.UTF_8) + payload)

        return post(
            url,
            payload,
            mapOf(
                "x-nexis-timestamp" to timestampSeconds,
                "x-nexis-signature" to signature
            )
        )
    }

    /** Unsigned JSON POST (pairing only). */
    fun postJson(endpoint: String, jsonBody: String): HttpResult {
        val url = httpsUrl(endpoint) ?: return invalidAddress(endpoint)
        return post(url, jsonBody.toByteArray(Charsets.UTF_8), emptyMap())
    }

    private fun httpsUrl(endpoint: String): URL? {
        val url = try {
            URL(endpoint)
        } catch (e: Exception) {
            return null
        }
        return if (url.protocol.equals("https", ignoreCase = true)) url else null
    }

    private fun invalidAddress(endpoint: String): HttpResult {
        val isUrl = try {
            URL(endpoint)
            true
        } catch (e: Exception) {
            false
        }
        val detail = if (isUrl) "Server address must start with https://" else "Invalid server address"
        return HttpResult(0, Outcome.PERMANENT, detail)
    }

    private fun post(url: URL, payload: ByteArray, extraHeaders: Map<String, String>): HttpResult {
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
                for ((name, value) in extraHeaders) {
                    setRequestProperty(name, value)
                }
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
                ?.take(MAX_BODY_CHARS)
                .orEmpty()
            val summary = text.replace('\n', ' ').take(MAX_DETAIL_CHARS)

            HttpResult(
                code = code,
                outcome = outcome,
                detail = if (summary.isEmpty()) "HTTP $code" else "HTTP $code: $summary",
                body = text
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
