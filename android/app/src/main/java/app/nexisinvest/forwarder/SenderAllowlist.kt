package app.nexisinvest.forwarder

/**
 * Which SMS senders are forwarded. Everything else is ignored and never stored anywhere.
 *
 * Senders are compared by their "key": lower case, letters and digits only. That is exactly
 * what the server does (`senderKey()` in src/lib/sms/parsers/shared.ts), so "Mobile Money",
 * "MOBILE-MONEY" and "MobileMoney" are one sender on both sides and a carrier that changes the
 * spacing of its sender id does not silently stop the payments.
 *
 * Dual-SIM phones deliver the SMS of both SIMs through the same receiver, so one list covers an
 * MTN SIM and an Orange SIM in the same phone.
 *
 * The defaults are the Mobile Money sender ids the server's Cameroon parsers accept (MTN MoMo
 * and Orange Money use the same ids in the other franc-CFA countries where they operate). The
 * bare network names ("MTN", "Orange", "OM") are deliberately left out: they mostly send
 * marketing and airtime notices. The owner can add them under Advanced.
 */
object SenderAllowlist {

    /** MTN Mobile Money sender ids (as the server's cm-mtn parser lists them, minus "MTN"). */
    private val MTN_SENDERS = listOf("MobileMoney", "MoMo", "MTNMoMo", "MTNMobileMoney")

    /** Orange Money sender ids (as the server's cm-orange parser lists them, minus "Orange"/"OM"). */
    private val ORANGE_SENDERS = listOf("OrangeMoney", "OrangeMoneyCM")

    val DEFAULT: List<String> = MTN_SENDERS + ORANGE_SENDERS

    /**
     * What versions up to 1.2.1 pre-filled and saved. A saved list that is exactly this is
     * upgraded to [DEFAULT], so pressing "Save" in an old version does not freeze the old list.
     */
    private val LEGACY_DEFAULT_KEYS = setOf("mobilemoney", "orangemoney")

    /** Every sender key the server maps to each operator, for labelling a forwarded payment. */
    private val MTN_KEYS = setOf("mobilemoney", "momo", "mtn", "mtnmomo", "mtnmobilemoney")
    private val ORANGE_KEYS = setOf("orangemoney", "orange", "om", "orangemoneycm")

    const val OPERATOR_MTN = "mtn"
    const val OPERATOR_ORANGE = "orange"

    private val SEPARATORS = Regex("[,;\\r\\n]+")

    /** Lower case, ASCII letters and digits only — the server's senderKey(). */
    fun key(sender: String?): String =
        sender.orEmpty().lowercase().filter { it in 'a'..'z' || it in '0'..'9' }

    /**
     * Parses the owner's configured list. A blank value falls back to [DEFAULT] so the app is
     * useful out of the box and can never end up silently forwarding nothing.
     */
    fun parse(raw: String?): List<String> {
        if (raw.isNullOrBlank()) return DEFAULT
        val unique = LinkedHashMap<String, String>()
        for (entry in raw.split(SEPARATORS)) {
            val trimmed = entry.trim()
            val entryKey = key(trimmed)
            if (entryKey.isEmpty()) continue
            if (!unique.containsKey(entryKey)) unique[entryKey] = trimmed
        }
        if (unique.isEmpty()) return DEFAULT
        if (unique.keys == LEGACY_DEFAULT_KEYS) return DEFAULT
        return unique.values.toList()
    }

    fun format(allowlist: List<String>): String = allowlist.joinToString(", ")

    /** True when [allowlist] says the same as [DEFAULT] (so it need not be stored). */
    fun isDefault(allowlist: List<String>): Boolean =
        allowlist.map { key(it) }.toSet() == DEFAULT.map { key(it) }.toSet()

    fun isAllowed(sender: String?, allowlist: List<String> = DEFAULT): Boolean {
        val candidate = key(sender)
        if (candidate.isEmpty()) return false
        return allowlist.any { key(it) == candidate }
    }

    /** [OPERATOR_MTN], [OPERATOR_ORANGE] or null, from the sender id alone. */
    fun operatorOf(sender: String?): String? {
        val candidate = key(sender)
        return when {
            candidate.isEmpty() -> null
            candidate in MTN_KEYS -> OPERATOR_MTN
            candidate in ORANGE_KEYS -> OPERATOR_ORANGE
            else -> null
        }
    }
}
