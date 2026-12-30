package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SenderAllowlistTest {

    @Test
    fun `defaults are the MTN MoMo and Orange Money sender ids the server accepts`() {
        assertEquals(
            listOf("MobileMoney", "MoMo", "MTNMoMo", "MTNMobileMoney", "OrangeMoney", "OrangeMoneyCM"),
            SenderAllowlist.DEFAULT
        )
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
            "ORANGEMONEY",
            "MoMo",
            "MTNMOMO",
            "OrangeMoneyCM"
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
    fun `matches like the server senderKey so spacing and dashes do not matter`() {
        for (sender in listOf("Mobile Money", "MTN MoMo", "MTN-MoMo", "Orange Money", "ORANGE-MONEY")) {
            assertTrue("expected $sender to be allowed", SenderAllowlist.isAllowed(sender))
        }
        assertEquals("mtnmomo", SenderAllowlist.key(" MTN-MoMo "))
        assertEquals("", SenderAllowlist.key(null))
    }

    @Test
    fun `rejects every other sender`() {
        val rejected = listOf(
            "MTN",
            "Orange",
            "OM",
            "MobileMoney2",
            "XMobileMoney",
            "OrangeMone",
            "+237690000001",
            "237699000002",
            "InfoSMS",
            "",
            "   ",
            "---"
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
    fun `the list saved by version 1 is upgraded to the new defaults`() {
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse("MobileMoney, OrangeMoney"))
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse("orangemoney;MOBILEMONEY"))
    }

    @Test
    fun `parses commas semicolons and new lines`() {
        assertEquals(
            listOf("MobileMoney", "OrangeMoney", "MTN"),
            SenderAllowlist.parse("MobileMoney, OrangeMoney;\nMTN")
        )
    }

    @Test
    fun `drops duplicates by sender key and keeps the first spelling`() {
        assertEquals(listOf("MobileMoney"), SenderAllowlist.parse("MobileMoney, mobilemoney"))
        assertEquals(listOf("Mobile Money"), SenderAllowlist.parse("Mobile Money, MobileMoney"))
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
        assertEquals("MobileMoney, MoMo, MTNMoMo, MTNMobileMoney, OrangeMoney, OrangeMoneyCM", formatted)
        assertEquals(SenderAllowlist.DEFAULT, SenderAllowlist.parse(formatted))
    }

    @Test
    fun `isDefault ignores order and spelling`() {
        assertTrue(SenderAllowlist.isDefault(SenderAllowlist.DEFAULT.reversed()))
        assertTrue(SenderAllowlist.isDefault(SenderAllowlist.DEFAULT.map { it.uppercase() }))
        assertFalse(SenderAllowlist.isDefault(listOf("MobileMoney")))
    }

    @Test
    fun `the operator is read from the sender id`() {
        assertEquals(SenderAllowlist.OPERATOR_MTN, SenderAllowlist.operatorOf("MobileMoney"))
        assertEquals(SenderAllowlist.OPERATOR_MTN, SenderAllowlist.operatorOf("MTN MoMo"))
        assertEquals(SenderAllowlist.OPERATOR_ORANGE, SenderAllowlist.operatorOf("OrangeMoney"))
        assertEquals(SenderAllowlist.OPERATOR_ORANGE, SenderAllowlist.operatorOf("Orange Money"))
        assertNull(SenderAllowlist.operatorOf("InfoSMS"))
        assertNull(SenderAllowlist.operatorOf(null))
    }
}
