package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Reading /api/sms and /api/sms/heartbeat answers (see src/app/api/sms on the site). */
class ServerRepliesTest {

    private fun answer(code: Int, body: String = "") = HttpResult(code, Http.classify(code), "HTTP $code", body)

    @Test
    fun `signed results are put in plain terms`() {
        assertEquals(LinkCheck.OK, ServerReplies.linkCheck(answer(200, """{"ok":true}""")))
        assertEquals(LinkCheck.NO_INTERNET, ServerReplies.linkCheck(HttpResult(0, Outcome.RETRY, "IOException")))
        assertEquals(LinkCheck.BAD_ADDRESS, ServerReplies.linkCheck(HttpResult(0, Outcome.PERMANENT, "Invalid")))
        assertEquals(
            LinkCheck.SECRET_REJECTED,
            ServerReplies.linkCheck(answer(401, """{"ok":false,"error":"bad_signature"}"""))
        )
        assertEquals(
            LinkCheck.CLOCK_WRONG,
            ServerReplies.linkCheck(answer(401, """{"ok":false,"error":"stale_timestamp"}"""))
        )
        assertEquals(LinkCheck.SECRET_REJECTED, ServerReplies.linkCheck(answer(401)))
        assertEquals(
            LinkCheck.SERVER_ERROR,
            ServerReplies.linkCheck(answer(503, """{"ok":false,"error":"forwarder_not_configured"}"""))
        )
        assertEquals(LinkCheck.SERVER_ERROR, ServerReplies.linkCheck(answer(404, "<html>")))
    }

    @Test
    fun `only a 401 is an auth problem`() {
        assertEquals(AuthProblem.SIGNATURE, ServerReplies.authProblemOf(answer(401, """{"error":"missing_signature"}""")))
        assertEquals(AuthProblem.CLOCK, ServerReplies.authProblemOf(answer(401, """{"error":"bad_timestamp"}""")))
        assertNull(ServerReplies.authProblemOf(answer(200)))
        assertNull(ServerReplies.authProblemOf(answer(503)))
    }

    @Test
    fun `a recorded payment counts and carries the amount when the site sends one`() {
        val reply = ServerReplies.forwardReply("""{"ok":true,"handled":true,"status":"credited","amountCents":50000}""")
        assertTrue(reply.countsAsPayment)
        assertEquals(50000L, reply.amountCents)
        assertEquals("credited", reply.status)
    }

    @Test
    fun `ignored messages duplicates and tests do not count`() {
        assertFalse(ServerReplies.forwardReply("""{"ok":true,"handled":false,"reason":"balance_notice"}""").countsAsPayment)
        assertFalse(ServerReplies.forwardReply("""{"ok":true,"handled":true,"status":"duplicate"}""").countsAsPayment)
        val test = ServerReplies.forwardReply(
            """{"ok":true,"handled":false,"test":true,"result":"would_record","amountCents":50000}"""
        )
        assertFalse(test.countsAsPayment)
        assertEquals("would_record", test.testResult)
    }

    @Test
    fun `an unreadable answer from an older site still counts`() {
        val reply = ServerReplies.forwardReply("OK")
        assertTrue(reply.countsAsPayment)
        assertNull(reply.amountCents)
        assertTrue(ServerReplies.forwardReply(null).countsAsPayment)
    }

    @Test
    fun `the heartbeat answer refreshes the operators`() {
        val reply = ServerReplies.heartbeatReply(
            """{"ok":true,"handled":true,"country":"CM","countrySupported":true,"heartbeatMinutes":15,""" +
                """"operators":[{"code":"mtn_momo","name":"MTN MoMo","operator":"mtn","country_iso":"CM",""" +
                """"merchant_masked":"670 •• •• 11","active":true}]}"""
        )
        assertEquals(15, reply.heartbeatMinutes)
        assertEquals(listOf(OperatorInfo("mtn_momo", "MTN MoMo", "mtn", "CM", "670 •• •• 11", true)), reply.operators)
    }

    @Test
    fun `a heartbeat answer from an older site keeps the stored list`() {
        val reply = ServerReplies.heartbeatReply("""{"ok":true,"handled":true,"country":"CM","countrySupported":true}""")
        assertNull(reply.operators)
        assertNull(reply.heartbeatMinutes)
        assertNull(ServerReplies.heartbeatReply("not json").operators)
    }
}
