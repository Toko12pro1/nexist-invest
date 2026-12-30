package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FormattingTest {

    private val minute = 60_000L

    @Test
    fun `elapsed time is shown in one unit`() {
        assertEquals(Elapsed(ElapsedUnit.JUST_NOW, 0), Formatting.elapsed(-5_000L))
        assertEquals(Elapsed(ElapsedUnit.JUST_NOW, 0), Formatting.elapsed(59_000L))
        assertEquals(Elapsed(ElapsedUnit.MINUTES, 1), Formatting.elapsed(minute))
        assertEquals(Elapsed(ElapsedUnit.MINUTES, 59), Formatting.elapsed(59 * minute + 59_000L))
        assertEquals(Elapsed(ElapsedUnit.HOURS, 1), Formatting.elapsed(60 * minute))
        assertEquals(Elapsed(ElapsedUnit.HOURS, 23), Formatting.elapsed(24 * 60 * minute - 1))
        assertEquals(Elapsed(ElapsedUnit.DAYS, 2), Formatting.elapsed(2 * 24 * 60 * minute))
    }

    @Test
    fun `francs are grouped like the website`() {
        assertEquals("500 FCFA", Formatting.francs(500))
        assertEquals("25 000 FCFA", Formatting.francs(25_000))
        assertEquals("1 250 000 FCFA", Formatting.francs(1_250_000))
        assertEquals("0 FCFA", Formatting.francs(0))
        assertEquals(500L, Formatting.centsToFrancs(50_000))
    }

    @Test
    fun `the MTN sample amount is found`() {
        assertEquals(500L, AmountHint.francsIn(Samples.MTN_MOMO))
    }

    @Test
    fun `the Orange sample amount is the transaction amount not the balance`() {
        assertEquals(500L, AmountHint.francsIn(Samples.ORANGE_MONEY))
    }

    @Test
    fun `grouped and decimal amounts are read`() {
        assertEquals(25_000L, AmountHint.francsIn("Vous avez reçu 25 000 FCFA de JEAN"))
        assertEquals(1_500L, AmountHint.francsIn("Montant Transaction: 1,500.00 FCFA"))
        assertEquals(25_000L, AmountHint.francsIn("Montant transaction : 25.000 XAF"))
        assertEquals(911L, AmountHint.toFrancs("911.52"))
    }

    @Test
    fun `no amount when unsure`() {
        assertNull(AmountHint.francsIn(null))
        assertNull(AmountHint.francsIn(""))
        assertNull(AmountHint.francsIn("Votre code OTP est 123456"))
        assertNull(AmountHint.francsIn("Vous avez recu 0 XAF"))
    }
}
