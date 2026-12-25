package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SenderAllowlistTest {

    @Test
    fun `defaults are the two real Mobile Money sender ids`() {
        assertEquals(listOf("MobileMoney", "OrangeMoney"), SenderAllowlist.DEFAULT)
    }

    @Test
    fun `accepts the default senders in any case`() {
        val accepted = listOf(
            "MobileMoney",
            "mobilemoney",
            "MOBILEMONEY",
            "MobileMONEY",
            "OrangeMoney",
            "orangemoney",
            "ORANGEMONEY"
        )
        for (sender in accepted) {
            assertTrue("expected $sender to be allowed", SenderAllowlist.isAllowed(sender))
        }
    }

    @Test
    fun `accepts senders with stray whitespace`() {
        assertTrue(SenderAllowlist.isAllowed("  MobileMoney  "))
        assertTrue(SenderAllowlist.isAllowed("\tOrangeMoney\n"))
    }

    @Test
    fun `rejects every other sender`() {
        val rejected = listOf(
            "MTN",
            "Orange",
            "MobileMoney2",
            "XMobileMoney",
            "Mobile Money",
            "OrangeMone",
            "+237690000001",
            "237699000002",
            "InfoSMS",
            "",
            "   "
        )
        for (sender in rejected) {
            assertFalse("expected $sender to be rejected", SenderAllowlist.isAllowed(sender))
        }
        assertFalse(SenderAllowlist.isAllowed(null))
    }

    @Test
    fun `blank configuration falls back to the defaults`() {
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse(null))
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse(""))
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse("   "))
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse(" , ; "))
    }

    @Test
    fun `parses commas semicolons and new lines`() {
        assertEquals(
            listOf("MobileMoney", "OrangeMoney", "MTN"),
            SenderAllowlist.parse("MobileMoney, OrangeMoney;\nMTN")
        )
    }

    @Test
    fun `drops case insensitive duplicates and keeps the first spelling`() {
        assertEquals(listOf("MobileMoney"), SenderAllowlist.parse("MobileMoney, mobilemoney"))
    }

    @Test
    fun `a custom list replaces the defaults`() {
        val custom = SenderAllowlist.parse("MTN-Cameroon")
        assertTrue(SenderAllowlist.isAllowed("mtn-cameroon", custom))
        assertFalse(SenderAllowlist.isAllowed("MobileMoney", custom))
    }

    @Test
    fun `format round trips through parse`() {
        val formatted = SenderAllowlist.format(SenderAllowlist.DEFAULT)
        assertEquals("MobileMoney, OrangeMoney", formatted)
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse(formatted))
    }
}
