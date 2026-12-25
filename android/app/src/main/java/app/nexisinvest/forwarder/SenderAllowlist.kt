package app.nexisinvest.forwarder

/**
 * Which SMS senders are forwarded. Everything else is ignored and never stored anywhere.
 *
 * The defaults are the real sender IDs that MTN MoMo and Orange Money use on the owner's phone.
 * Comparison is case-insensitive and trimmed, because carriers are inconsistent about both.
 */
object SenderAllowlist {

    val DEFAULT: List<String> = listOf("MobileMoney", "OrangeMoney")

    private val SEPARATORS = Regex("[,;\\r\\n]+")

    /**
     * Parses the owner's configured list. A blank value falls back to [DEFAULT] so the app is
     * useful out of the box and can never end up silently forwarding nothing.
     */
    fun parse(raw: String?): List<String> {
        if (raw.isNullOrBlank()) return DEFAULT
        val unique = LinkedHashMap<String, String>()
        for (entry in raw.split(SEPARATORS)) {
            val trimmed = entry.trim()
            if (trimmed.isEmpty()) continue
            val key = trimmed.lowercase()
            if (!unique.containsKey(key)) unique[key] = trimmed
        }
        return if (unique.isEmpty()) DEFAULT else unique.values.toList()
    }

    fun format(allowlist: List<String>): String = allowlist.joinToString(", ")

    fun isAllowed(sender: String?, allowlist: List<String> = DEFAULT): Boolean {
        val candidate = sender?.trim()?.lowercase().orEmpty()
        if (candidate.isEmpty()) return false
        return allowlist.any { it.trim().lowercase() == candidate }
    }
}
