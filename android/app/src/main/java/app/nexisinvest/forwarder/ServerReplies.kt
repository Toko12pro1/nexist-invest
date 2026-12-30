package app.nexisinvest.forwarder

/** The result of a signed request, in the terms the owner sees. */
enum class LinkCheck {
    /** The site accepted the signature. */
    OK,

    /** No answer at all: no internet, or the site is unreachable. */
    NO_INTERNET,

    /** 401 bad signature: the secret is wrong or was replaced; connect the phone again. */
    SECRET_REJECTED,

    /** 401 stale timestamp: the phone's clock is wrong. */
    CLOCK_WRONG,

    /** The address is not a valid https:// address. */
    BAD_ADDRESS,

    /** Anything else (5xx, 404, unreadable answer…). */
    SERVER_ERROR
}

/** What /api/sms answered to one forwarded SMS. */
data class ForwardReply(
    val handled: Boolean?,
    val status: String?,
    val amountCents: Long?,
    val test: Boolean,
    /** For a test message: what the site would have done ("would_record", "provider_not_enabled"…). */
    val testResult: String?
) {
    /**
     * Whether it counts towards "payments forwarded today": the site recorded it (or an older
     * site did not say), and it is neither a duplicate nor a test.
     */
    val countsAsPayment: Boolean
        get() = !test && handled != false && status != "duplicate"
}

/** What the signed heartbeat answered that the app keeps. */
data class HeartbeatReply(val operators: List<OperatorInfo>?, val heartbeatMinutes: Int?)

/** Reads the server's answers. Pure, so it is unit tested. */
object ServerReplies {

    fun linkCheck(result: HttpResult): LinkCheck = when {
        result.code == 0 && result.outcome == Outcome.PERMANENT -> LinkCheck.BAD_ADDRESS
        result.code == 0 -> LinkCheck.NO_INTERNET
        result.code in 200..299 -> LinkCheck.OK
        result.code == 401 ->
            if (authProblemOf(result) == AuthProblem.CLOCK) LinkCheck.CLOCK_WRONG else LinkCheck.SECRET_REJECTED
        else -> LinkCheck.SERVER_ERROR
    }

    /** [AuthProblem.CLOCK] or [AuthProblem.SIGNATURE] for a 401, otherwise null. */
    fun authProblemOf(result: HttpResult): String? {
        if (result.code != 401) return null
        val error = JsonParse.objectOrNull(result.body)?.jsonString("error")
        return if (error == "stale_timestamp" || error == "bad_timestamp") AuthProblem.CLOCK else AuthProblem.SIGNATURE
    }

    fun forwardReply(body: String?): ForwardReply {
        val obj = JsonParse.objectOrNull(body)
            ?: return ForwardReply(handled = null, status = null, amountCents = null, test = false, testResult = null)
        return ForwardReply(
            handled = obj.jsonBoolean("handled"),
            status = obj.jsonString("status"),
            amountCents = obj.jsonLong("amountCents")?.takeIf { it > 0L },
            test = obj.jsonBoolean("test") == true,
            testResult = obj.jsonString("result")
        )
    }

    fun heartbeatReply(body: String?): HeartbeatReply {
        val obj = JsonParse.objectOrNull(body) ?: return HeartbeatReply(null, null)
        return HeartbeatReply(
            operators = Operators.fromJson(obj["operators"]),
            heartbeatMinutes = obj.jsonLong("heartbeatMinutes")?.takeIf { it in 1L..1440L }?.toInt()
        )
    }
}
