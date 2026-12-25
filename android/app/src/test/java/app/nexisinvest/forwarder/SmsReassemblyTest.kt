package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Multipart reassembly only. SMS *parsing* is the server's job on purpose, so there is
 * deliberately no test here for amounts, phone numbers or transaction ids.
 */
class SmsReassemblyTest {

    @Test
    fun `parts are joined with no separator and in order`() {
        assertEquals("ABCD", SmsReassembly.assemble(listOf("AB", "CD")))
        assertEquals("one two", SmsReassembly.assemble(listOf("one", " ", "two")))
    }

    @Test
    fun `a real MTN receipt split into parts is rebuilt exactly`() {
        val parts = chunk(Samples.MTN_MOMO, 153)
        assertTrue("sample should need several parts", parts.size >= 2)
        assertEquals(Samples.MTN_MOMO, SmsReassembly.assemble(parts))
    }

    @Test
    fun `a real Orange receipt split into parts is rebuilt exactly`() {
        val parts = chunk(Samples.ORANGE_MONEY, 153)
        assertTrue("sample should need several parts", parts.size >= 2)
        assertEquals(Samples.ORANGE_MONEY, SmsReassembly.assemble(parts))
    }

    @Test
    fun `order matters`() {
        val parts = chunk(Samples.MTN_MOMO, 100)
        assertNotEquals(Samples.MTN_MOMO, SmsReassembly.assemble(parts.reversed()))
    }

    @Test
    fun `null parts are skipped rather than turned into the text null`() {
        assertEquals("AB", SmsReassembly.assemble(listOf("A", null, "B")))
        assertEquals("", SmsReassembly.assemble(listOf(null, null)))
        assertEquals("", SmsReassembly.assemble(emptyList()))
    }

    @Test
    fun `accented characters survive reassembly`() {
        val parts = listOf("Prix Cass", "és chez MoMo")
        assertEquals("Prix Cassés chez MoMo", SmsReassembly.assemble(parts))
    }

    @Test
    fun `sender is the first non blank one`() {
        assertEquals("MobileMoney", SmsReassembly.firstSender(listOf("MobileMoney", null)))
        assertEquals("OrangeMoney", SmsReassembly.firstSender(listOf(null, "  OrangeMoney  ")))
        assertEquals("MobileMoney", SmsReassembly.firstSender(listOf("", "MobileMoney")))
        assertNull(SmsReassembly.firstSender(listOf(null, "", "  ")))
        assertNull(SmsReassembly.firstSender(emptyList()))
    }

    /** Splits text the way the GSM network would, into fixed-size pieces in order. */
    private fun chunk(text: String, size: Int): List<String?> = text.chunked(size)
}
