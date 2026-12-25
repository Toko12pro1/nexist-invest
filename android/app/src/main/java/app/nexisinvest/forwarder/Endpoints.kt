package app.nexisinvest.forwarder

/**
 * Builds the two server URLs from whatever the owner typed into the settings screen.
 *
 * People paste the full endpoint ("https://site.app/api/sms") as often as the bare origin, so
 * the trailing path is stripped before it is appended again.
 */
object Endpoints {

    const val SMS_PATH = "/api/sms"
    const val HEARTBEAT_PATH = "/api/sms/heartbeat"

    fun normalizeBase(raw: String): String {
        var base = raw.trim()
        base = base.trimEnd('/')
        if (base.endsWith(HEARTBEAT_PATH, ignoreCase = true)) {
            base = base.dropLast(HEARTBEAT_PATH.length)
        } else if (base.endsWith(SMS_PATH, ignoreCase = true)) {
            base = base.dropLast(SMS_PATH.length)
        }
        return base.trimEnd('/')
    }

    fun sms(raw: String): String = normalizeBase(raw) + SMS_PATH

    fun heartbeat(raw: String): String = normalizeBase(raw) + HEARTBEAT_PATH
}
