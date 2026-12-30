package app.nexisinvest.forwarder

import java.net.URI

/**
 * Builds the server URLs from whatever the owner typed into the settings screen or the pairing
 * QR code carried.
 *
 * People paste the full endpoint ("https://site.app/api/sms") as often as the bare origin, so
 * the trailing path is stripped before it is appended again.
 */
object Endpoints {

    const val SMS_PATH = "/api/sms"
    const val HEARTBEAT_PATH = "/api/sms/heartbeat"
    const val PAIR_PATH = "/api/sms/pair"

    fun normalizeBase(raw: String): String {
        var base = raw.trim()
        base = base.trimEnd('/')
        if (base.endsWith(HEARTBEAT_PATH, ignoreCase = true)) {
            base = base.dropLast(HEARTBEAT_PATH.length)
        } else if (base.endsWith(PAIR_PATH, ignoreCase = true)) {
            base = base.dropLast(PAIR_PATH.length)
        } else if (base.endsWith(SMS_PATH, ignoreCase = true)) {
            base = base.dropLast(SMS_PATH.length)
        }
        return base.trimEnd('/')
    }

    fun sms(raw: String): String = normalizeBase(raw) + SMS_PATH

    fun heartbeat(raw: String): String = normalizeBase(raw) + HEARTBEAT_PATH

    fun pair(raw: String): String = normalizeBase(raw) + PAIR_PATH

    /** True for a well-formed https:// address with a host name. */
    fun isHttpsUrl(raw: String?): Boolean {
        val uri = parse(raw) ?: return false
        return uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()
    }

    /** The lower-case host name of an address ("nexist-invest.vercel.app"), or null. */
    fun hostOf(raw: String?): String? = parse(raw)?.host?.lowercase()?.takeIf { it.isNotBlank() }

    /** Whether two addresses point at the same host (scheme, path and case ignored). */
    fun sameHost(first: String?, second: String?): Boolean {
        val a = hostOf(first) ?: return false
        val b = hostOf(second) ?: return false
        return a == b
    }

    private fun parse(raw: String?): URI? {
        val text = raw?.trim().orEmpty()
        if (text.isEmpty()) return null
        return try {
            URI(text)
        } catch (e: Exception) {
            null
        }
    }
}
