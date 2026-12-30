package app.nexisinvest.forwarder

/** How long ago something happened, in the one unit worth showing. */
data class Elapsed(val unit: ElapsedUnit, val value: Long)

enum class ElapsedUnit { JUST_NOW, MINUTES, HOURS, DAYS }

/** Pure helpers behind the "il y a 5 min" and "500 FCFA" texts. */
object Formatting {

    private const val MINUTE_MS = 60_000L
    private const val HOUR_MS = 60L * MINUTE_MS
    private const val DAY_MS = 24L * HOUR_MS

    /** A duration rounded down to minutes, hours or days. Negative means "just now". */
    fun elapsed(durationMs: Long): Elapsed = when {
        durationMs < MINUTE_MS -> Elapsed(ElapsedUnit.JUST_NOW, 0)
        durationMs < HOUR_MS -> Elapsed(ElapsedUnit.MINUTES, durationMs / MINUTE_MS)
        durationMs < DAY_MS -> Elapsed(ElapsedUnit.HOURS, durationMs / HOUR_MS)
        else -> Elapsed(ElapsedUnit.DAYS, durationMs / DAY_MS)
    }

    /** 25000 -> "25 000 FCFA" (non-breaking spaces), like the website's formatMoney. */
    fun francs(amount: Long): String {
        val digits = kotlin.math.abs(amount).toString()
        val grouped = StringBuilder()
        for ((index, ch) in digits.withIndex()) {
            if (index > 0 && (digits.length - index) % 3 == 0) grouped.append(' ')
            grouped.append(ch)
        }
        val sign = if (amount < 0) "-" else ""
        return sign + grouped.toString() + " FCFA"
    }

    /** Amounts are stored like the website's: francs x 100. */
    fun centsToFrancs(cents: Long): Long = cents / 100L
}

/**
 * Best-effort amount of an incoming payment, for the "last payment" line on the home screen
 * ONLY. It never decides anything: the server parses every SMS itself and is the only one that
 * credits. Used only when the server's answer carries no amount; returns null when unsure.
 *
 * Patterns are the two Cameroon receipts ("Vous avez recu 500 XAF de …" for MTN,
 * "Montant Transaction: 500FCFA" for Orange). If an operator changes its wording the line
 * simply shows no amount.
 */
object AmountHint {

    private val PATTERNS = listOf(
        Regex("montant\\s+transaction\\s*:\\s*(\\d[\\d .,\\u00A0]*?)\\s*(?:XAF|FCFA|F\\s?CFA)", RegexOption.IGNORE_CASE),
        Regex("re[cç]u\\s+(\\d[\\d .,\\u00A0]*?)\\s*(?:XAF|FCFA|F\\s?CFA)", RegexOption.IGNORE_CASE)
    )

    private val DECIMALS = Regex("[.,]\\d{1,2}$")

    fun francsIn(body: String?): Long? {
        if (body.isNullOrBlank()) return null
        for (pattern in PATTERNS) {
            val match = pattern.find(body) ?: continue
            val amount = toFrancs(match.groupValues[1]) ?: continue
            return amount
        }
        return null
    }

    /** "25 000" -> 25000, "500.00" -> 500, "1,500.00" -> 1500, "25.000" -> 25000. */
    internal fun toFrancs(raw: String): Long? {
        var text = raw.trim()
        val decimals = DECIMALS.find(text)
        if (decimals != null) text = text.substring(0, decimals.range.first)
        val digits = text.filter { it in '0'..'9' }
        if (digits.isEmpty() || digits.length > 12) return null
        val value = digits.toLongOrNull() ?: return null
        return if (value > 0L) value else null
    }
}
