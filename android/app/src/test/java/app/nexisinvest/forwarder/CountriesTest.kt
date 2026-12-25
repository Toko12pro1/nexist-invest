package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CountriesTest {

    @Test
    fun `offers exactly the 14 franc CFA countries with Cameroon first`() {
        assertEquals(
            listOf("CM", "CI", "SN", "BJ", "BF", "ML", "NE", "TG", "GW", "GA", "CG", "TD", "CF", "GQ"),
            Countries.CFA.map { it.iso }
        )
        assertEquals("CM", Countries.DEFAULT)
        assertEquals(0, Countries.indexOf(Countries.DEFAULT))
    }

    @Test
    fun `iso codes are two upper case letters and unique`() {
        for (country in Countries.CFA) {
            assertTrue(country.iso, Regex("^[A-Z]{2}$").matches(country.iso))
        }
        assertEquals(Countries.CFA.size, Countries.CFA.map { it.iso }.toSet().size)
    }

    @Test
    fun `normalize accepts any case and whitespace`() {
        assertEquals("CI", Countries.normalize("ci"))
        assertEquals("SN", Countries.normalize("  sn "))
        assertEquals("GQ", Countries.normalize("GQ"))
    }

    @Test
    fun `anything unknown falls back to Cameroon`() {
        for (raw in listOf(null, "", "   ", "FR", "NG", "CMR", "C", "xx")) {
            assertEquals("input $raw", "CM", Countries.normalize(raw))
        }
    }

    @Test
    fun `positions round trip and out of range positions fall back`() {
        for ((index, country) in Countries.CFA.withIndex()) {
            assertEquals(index, Countries.indexOf(country.iso))
            assertEquals(country.iso, Countries.isoAt(index))
        }
        assertEquals("CM", Countries.isoAt(-1))
        assertEquals("CM", Countries.isoAt(Countries.CFA.size))
        assertEquals(0, Countries.indexOf("FR"))
    }

    @Test
    fun `labels show the name and the code`() {
        assertEquals("Cameroon (CM)", Countries.CFA[0].label)
    }
}
