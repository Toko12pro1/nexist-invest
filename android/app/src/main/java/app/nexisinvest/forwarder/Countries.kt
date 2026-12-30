package app.nexisinvest.forwarder

import java.util.Locale

/**
 * The 14 franc-CFA countries the "Country of this SIM" setting offers.
 *
 * The chosen ISO code is sent as "country" with every SMS and heartbeat, so the server reads the
 * SMS with that country's formats. The server decides which countries it supports; an SMS from a
 * country it has no parser for is refused there, never guessed at.
 *
 * Pure Kotlin, so it is covered by JVM unit tests.
 */
object Countries {

    data class Country(val iso: String, val name: String) {
        val label: String get() = "$name ($iso)"
    }

    const val DEFAULT = "CM"

    val CFA: List<Country> = listOf(
        Country("CM", "Cameroon"),
        Country("CI", "Côte d'Ivoire"),
        Country("SN", "Senegal"),
        Country("BJ", "Benin"),
        Country("BF", "Burkina Faso"),
        Country("ML", "Mali"),
        Country("NE", "Niger"),
        Country("TG", "Togo"),
        Country("GW", "Guinea-Bissau"),
        Country("GA", "Gabon"),
        Country("CG", "Congo"),
        Country("TD", "Chad"),
        Country("CF", "Central African Republic"),
        Country("GQ", "Equatorial Guinea")
    )

    /** Trimmed, upper-cased ISO code if it is one of [CFA], otherwise [DEFAULT]. */
    fun normalize(raw: String?): String {
        val iso = raw?.trim()?.uppercase().orEmpty()
        return if (CFA.any { it.iso == iso }) iso else DEFAULT
    }

    /** Position of [iso] in [CFA]; the default country's position when unknown. */
    fun indexOf(iso: String?): Int {
        val normalized = normalize(iso)
        return CFA.indexOfFirst { it.iso == normalized }
    }

    /** The ISO code at [position], or [DEFAULT] when the position is out of range. */
    fun isoAt(position: Int): String = CFA.getOrNull(position)?.iso ?: DEFAULT

    /**
     * The country's name in [locale] ("Cameroun" in French), from the platform's own locale
     * data; the English name from [CFA] when the platform has none.
     */
    fun localName(iso: String?, locale: Locale = Locale.getDefault()): String {
        val normalized = normalize(iso)
        val fallback = CFA.first { it.iso == normalized }.name
        return try {
            Locale("", normalized).getDisplayCountry(locale)
                .takeIf { it.isNotBlank() && it != normalized }
                ?: fallback
        } catch (e: Exception) {
            fallback
        }
    }
}
