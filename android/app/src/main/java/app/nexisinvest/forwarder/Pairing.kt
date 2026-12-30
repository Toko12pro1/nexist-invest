package app.nexisinvest.forwarder

/**
 * The one-time pairing code shown in the admin page, e.g. "K7P2 9XQM".
 *
 * The site never uses 0/O, 1/I or L, so a code read off a screen cannot be misread; the app
 * still sends whatever 8 letters and digits were typed and lets the server answer
 * "invalid_code", so a slightly different alphabet on the server can never lock the owner out.
 */
object PairingCode {

    const val LENGTH = 8

    /** Letters and digits the admin page uses. Informational; see the class comment. */
    const val ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

    /** Upper case with spaces, dashes and anything else that is not A-Z or 0-9 removed. */
    fun normalize(raw: String?): String =
        raw.orEmpty().uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }

    /** True for exactly [LENGTH] letters/digits (after [normalize]). */
    fun isComplete(normalized: String): Boolean =
        normalized.length == LENGTH && normalized.all { it in 'A'..'Z' || it in '0'..'9' }

    /** "k7p2-9xqm" -> "K7P2 9XQM", for the input field. Keeps at most [LENGTH] characters. */
    fun format(raw: String?): String {
        val code = normalize(raw).take(LENGTH)
        return if (code.length <= 4) code else code.substring(0, 4) + " " + code.substring(4)
    }
}

/** What a valid pairing QR code holds: {"v":1,"url":"https://…","code":"K7P29XQM"}. */
data class PairingQr(val serverUrl: String, val code: String)

/** Why pairing failed, each with its own plain-language message on screen. */
enum class PairError {
    INVALID_CODE,
    EXPIRED,
    USED,
    RATE_LIMITED,
    NOT_CONFIGURED,
    NO_INTERNET,
    BAD_ADDRESS,
    UNEXPECTED
}

sealed class PairResult {
    data class Paired(
        val secret: String,
        val serverUrl: String,
        /** Null when the server did not send the list. */
        val operators: List<OperatorInfo>?,
        val heartbeatMinutes: Int?
    ) : PairResult()

    data class Failed(val error: PairError) : PairResult()
}

/**
 * The pairing exchange: POST <url>/api/sms/pair {"code","deviceId","appVersion"} (unsigned —
 * it is what hands the phone its secret). Pure, so every branch is unit tested.
 */
object Pairing {

    /** Parses a scanned QR code; null for anything that is not a v1 pairing code over https. */
    fun parseQr(text: String?): PairingQr? {
        val obj = JsonParse.objectOrNull(text?.trim()) ?: return null
        val version = obj["v"] as? Double ?: return null
        if (version != 1.0) return null
        val url = obj.jsonString("url")?.trim() ?: return null
        if (!Endpoints.isHttpsUrl(url)) return null
        val code = PairingCode.normalize(obj.jsonString("code") ?: return null)
        if (!PairingCode.isComplete(code)) return null
        return PairingQr(Endpoints.normalizeBase(url), code)
    }

    fun requestBody(code: String, deviceId: String, appVersion: String): String = Json.obj(
        "code" to Json.str(PairingCode.normalize(code)),
        "deviceId" to Json.str(deviceId),
        "appVersion" to Json.str(appVersion)
    )

    /**
     * Reads the server's answer. [requestedBase] is the address the request went to; it is
     * used when a successful answer leaves out "serverUrl".
     */
    fun parseResponse(result: HttpResult, requestedBase: String): PairResult {
        if (result.code == 0) {
            return PairResult.Failed(
                if (result.outcome == Outcome.PERMANENT) PairError.BAD_ADDRESS else PairError.NO_INTERNET
            )
        }

        val obj = JsonParse.objectOrNull(result.body)

        if (result.code in 200..299 && obj != null && obj.jsonBoolean("ok") == true) {
            val secret = obj.jsonString("secret")?.trim().orEmpty()
            if (secret.isEmpty()) return PairResult.Failed(PairError.UNEXPECTED)

            val reported = obj.jsonString("serverUrl")?.trim().orEmpty()
            val serverUrl = when {
                reported.isEmpty() -> Endpoints.normalizeBase(requestedBase)
                Endpoints.isHttpsUrl(reported) -> Endpoints.normalizeBase(reported)
                // Never accept an instruction to send payment SMS over plain http.
                else -> return PairResult.Failed(PairError.BAD_ADDRESS)
            }

            val minutes = obj.jsonLong("heartbeatMinutes")
                ?.takeIf { it in 1L..1440L }
                ?.toInt()

            return PairResult.Paired(
                secret = secret,
                serverUrl = serverUrl,
                operators = Operators.fromJson(obj["operators"]),
                heartbeatMinutes = minutes
            )
        }

        val error = when (obj?.jsonString("error")) {
            "invalid_code" -> PairError.INVALID_CODE
            "expired" -> PairError.EXPIRED
            "used" -> PairError.USED
            "rate_limited" -> PairError.RATE_LIMITED
            "not_configured" -> PairError.NOT_CONFIGURED
            else -> if (result.code == 429) PairError.RATE_LIMITED else PairError.UNEXPECTED
        }
        return PairResult.Failed(error)
    }
}
