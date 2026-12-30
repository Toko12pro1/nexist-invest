package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OperatorsTest {

    private val orangeCm = OperatorInfo("orange_money", "Orange Money", "orange", "CM", "656 •• •• 29", true)
    private val mtnCm = OperatorInfo("mtn_momo", "MTN MoMo", "mtn", "CM", "670 •• •• 11", true)
    private val orangeCi = OperatorInfo("orange_money_ci", "Orange Money", "orange", "CI", "07 •• •• 45", true)

    @Test
    fun `reads the operators array from the site`() {
        val list = Operators.fromJson(
            JsonParse.parse(
                """[{"code":"orange_money","name":"Orange Money","operator":"orange","country_iso":"CM",""" +
                    """"merchant_masked":"656 •• •• 29","active":true},""" +
                    """{"code":"mtn_momo","name":"MTN MoMo","operator":"mtn","country_iso":"cm",""" +
                    """"merchant_masked":"","active":false}]"""
            )
        )!!
        assertEquals(2, list.size)
        assertEquals(orangeCm, list[0])
        assertEquals(OperatorInfo("mtn_momo", "MTN MoMo", "mtn", "CM", "", false), list[1])
    }

    @Test
    fun `missing fields get safe defaults and bad entries are skipped`() {
        val list = Operators.fromJson(
            JsonParse.parse("""[{"code":"mtn_momo"},{"name":"no code"},42,null,{"code":"moov_money_bj","country_iso":""}]""")
        )!!
        assertEquals(
            listOf(
                OperatorInfo("mtn_momo", "mtn_momo", "mtn", null, "", false),
                OperatorInfo("moov_money_bj", "moov_money_bj", "moov", null, "", false)
            ),
            list
        )
    }

    @Test
    fun `not an array means no list`() {
        assertNull(Operators.fromJson(null))
        assertNull(Operators.fromJson("text"))
        assertNull(Operators.fromJson(mapOf("code" to "x")))
        assertEquals(emptyList<OperatorInfo>(), Operators.fromJson(emptyList<Any?>()))
    }

    @Test
    fun `the stored list round trips`() {
        val list = listOf(orangeCm, mtnCm.copy(countryIso = null, active = false))
        assertEquals(list, Operators.decode(Operators.toJson(list)))
        assertNull(Operators.decode(null))
        assertNull(Operators.decode(""))
        assertEquals(emptyList<OperatorInfo>(), Operators.decode(Operators.toJson(emptyList())))
    }

    @Test
    fun `operator keys come from the provider code`() {
        assertEquals("mtn", Operators.operatorKeyOf("mtn_momo"))
        assertEquals("orange", Operators.operatorKeyOf("orange_money_ci"))
        assertEquals("orange", Operators.operatorKeyOf("ORANGE_MONEY"))
    }

    @Test
    fun `state follows the merchant number and the active flag`() {
        assertEquals(OperatorState.ACTIVE, Operators.stateOf(orangeCm))
        assertEquals(OperatorState.PAUSED, Operators.stateOf(orangeCm.copy(active = false)))
        assertEquals(OperatorState.NOT_CONFIGURED, Operators.stateOf(orangeCm.copy(merchantMasked = " ")))
    }

    @Test
    fun `Cameroon with only Orange shows MTN as not configured yet`() {
        assertEquals(
            listOf(
                OperatorRow("Orange Money", OperatorState.ACTIVE, "656 •• •• 29"),
                OperatorRow("MTN MoMo", OperatorState.NOT_CONFIGURED, "")
            ),
            Operators.rowsFor("CM", listOf(orangeCm))
        )
    }

    @Test
    fun `once the site lists MTN it shows by itself`() {
        assertEquals(
            listOf(
                OperatorRow("Orange Money", OperatorState.ACTIVE, "656 •• •• 29"),
                OperatorRow("MTN MoMo", OperatorState.ACTIVE, "670 •• •• 11")
            ),
            Operators.rowsFor("CM", listOf(orangeCm, mtnCm, orangeCi))
        )
    }

    @Test
    fun `an MTN row without a number counts as listed but not configured`() {
        val rows = Operators.rowsFor("CM", listOf(orangeCm, mtnCm.copy(merchantMasked = "", active = false)))
        assertEquals(2, rows.size)
        assertEquals(OperatorRow("MTN MoMo", OperatorState.NOT_CONFIGURED, ""), rows[1])
    }

    @Test
    fun `other countries are filtered out and get no placeholders`() {
        assertEquals(
            listOf(OperatorRow("Orange Money", OperatorState.ACTIVE, "07 •• •• 45")),
            Operators.rowsFor("CI", listOf(orangeCm, mtnCm, orangeCi))
        )
        assertTrue(Operators.rowsFor("SN", listOf(orangeCm, orangeCi)).isEmpty())
    }

    @Test
    fun `a method with no country shows everywhere`() {
        val anywhere = orangeCm.copy(countryIso = null)
        assertEquals(1, Operators.rowsFor("SN", listOf(anywhere)).size)
    }

    @Test
    fun `an empty list in Cameroon still shows both expected operators`() {
        assertEquals(
            listOf(
                OperatorRow("MTN MoMo", OperatorState.NOT_CONFIGURED, ""),
                OperatorRow("Orange Money", OperatorState.NOT_CONFIGURED, "")
            ),
            Operators.rowsFor("CM", emptyList())
        )
    }

    @Test
    fun `display names prefer the site list`() {
        val renamed = orangeCm.copy(name = "Orange Money Cameroun")
        assertEquals("Orange Money Cameroun", Operators.displayName("orange", "CM", listOf(renamed)))
        assertEquals("MTN MoMo", Operators.displayName("mtn", "CM", null))
        assertNull(Operators.displayName(null, "CM", null))
        assertNull(Operators.displayName("moov", "CM", null))
    }
}
