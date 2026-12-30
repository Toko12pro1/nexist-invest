package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The exact wire format: the JSON body, the endpoints it is posted to and how HTTP status codes
 * are classified. Changing any of these breaks the server contract, so they are pinned here.
 */
class PayloadTest {

    @Test
    fun `the sms payload has exactly the agreed fields in order`() {
        val message = PendingMessage(
            id = "ignored-locally",
            sender = "MobileMoney",
            body = "Vous avez recu 500 XAF",
            receivedAtMs = 1_766_268_266_000L,
            simSlot = 0,
            attempts = 7,
            lastError = "HTTP 503"
        )

        assertEquals(
            "{\"deviceId\":\"dev-1\"," +
                "\"sender\":\"MobileMoney\"," +
                "\"body\":\"Vous avez recu 500 XAF\"," +
                "\"receivedAt\":1766268266000," +
                "\"simSlot\":0," +
                "\"country\":\"CM\"}",
            message.jsonBody("dev-1", "CM")
        )
    }

    @Test
    fun `simSlot is left out when the phone does not report it`() {
        val json = PendingMessage(
            id = "x",
            sender = "OrangeMoney",
            body = "ok",
            receivedAtMs = 1L
        ).jsonBody("dev-1", "CM")

        assertEquals(
            "{\"deviceId\":\"dev-1\",\"sender\":\"OrangeMoney\",\"body\":\"ok\",\"receivedAt\":1," +
                "\"country\":\"CM\"}",
            json
        )
        assertFalse(json.contains("simSlot"))
    }

    @Test
    fun `the sms payload carries the configured country`() {
        val json = PendingMessage(
            id = "x",
            sender = "OrangeMoney",
            body = "ok",
            receivedAtMs = 1L
        ).jsonBody("dev-1", "CI")

        assertTrue(json.endsWith(",\"country\":\"CI\"}"))
    }

    @Test
    fun `a real sms never carries the test flag`() {
        val json = PendingMessage(
            id = "x",
            sender = "MobileMoney",
            body = "ok",
            receivedAtMs = 1L
        ).jsonBody("dev-1", "CM")

        assertFalse(json.contains("test"))
    }

    @Test
    fun `the send test button marks its payload as a test`() {
        val json = PendingMessage(
            id = "test-1",
            sender = "MobileMoney",
            body = "ok",
            receivedAtMs = 1L
        ).jsonBody("dev-1", "CM", test = true)

        assertEquals(
            "{\"deviceId\":\"dev-1\",\"sender\":\"MobileMoney\",\"body\":\"ok\",\"receivedAt\":1," +
                "\"country\":\"CM\",\"test\":true}",
            json
        )
    }

    @Test
    fun `local bookkeeping never leaks into the payload`() {
        val json = PendingMessage(
            id = "queue-id-not-for-the-server",
            sender = "MobileMoney",
            body = "ok",
            receivedAtMs = 1L,
            attempts = 3,
            lastError = "HTTP 502"
        ).jsonBody("dev-1", "CM")

        assertFalse(json.contains("queue-id-not-for-the-server"))
        assertFalse(json.contains("attempts"))
        assertFalse(json.contains("lastError"))
    }

    @Test
    fun `json escaping protects quotes backslashes and control characters`() {
        assertEquals("he said \\\"hi\\\"", Json.escape("he said \"hi\""))
        assertEquals("a\\\\b", Json.escape("a\\b"))
        assertEquals("one\\ntwo\\ttab\\rcr", Json.escape("one\ntwo\ttab\rcr"))
        assertEquals("\\u0000\\u001f", Json.escape("\u0000\u001F"))
        assertEquals("\\u2028", Json.escape(" "))
        // Accented and other printable non-ASCII characters are sent as plain UTF-8.
        assertEquals("Prix Cassés", Json.escape("Prix Cassés"))
    }

    @Test
    fun `a receipt containing quotes and newlines still produces valid json`() {
        val json = PendingMessage(
            id = "x",
            sender = "MobileMoney",
            body = "Message de l'expediteur: \"merci\"\nSolde: 0",
            receivedAtMs = 2L
        ).jsonBody("dev\"1", "CM")

        assertEquals(
            "{\"deviceId\":\"dev\\\"1\"," +
                "\"sender\":\"MobileMoney\"," +
                "\"body\":\"Message de l'expediteur: \\\"merci\\\"\\nSolde: 0\"," +
                "\"receivedAt\":2," +
                "\"country\":\"CM\"}",
            json
        )
    }

    @Test
    fun `the heartbeat payload has the agreed fields`() {
        val json = Payloads.heartbeat(
            deviceId = "dev-1",
            appVersion = "1.2.0",
            battery = 84,
            queuedCount = 3,
            country = "SN"
        )
        assertEquals(
            "{\"deviceId\":\"dev-1\"," +
                "\"appVersion\":\"1.2.0\"," +
                "\"battery\":84," +
                "\"queuedCount\":3," +
                "\"country\":\"SN\"}",
            json
        )
    }

    @Test
    fun `an unknown battery level is sent as -1`() {
        val json = Payloads.heartbeat("dev-1", "1.2.0", -1, 0, "CM")
        assertTrue(json.contains("\"battery\":-1,"))
    }

    @Test
    fun `endpoints are built from a bare origin`() {
        assertEquals("https://nexis.app/api/sms", Endpoints.sms("https://nexis.app"))
        assertEquals(
            "https://nexis.app/api/sms/heartbeat",
            Endpoints.heartbeat("https://nexis.app")
        )
    }

    @Test
    fun `endpoints tolerate trailing slashes and a pasted full path`() {
        val expected = "https://nexis.app/api/sms"
        assertEquals(expected, Endpoints.sms("https://nexis.app/"))
        assertEquals(expected, Endpoints.sms("  https://nexis.app///  "))
        assertEquals(expected, Endpoints.sms("https://nexis.app/api/sms"))
        assertEquals(expected, Endpoints.sms("https://nexis.app/api/sms/"))
        assertEquals(expected, Endpoints.sms("https://nexis.app/api/sms/heartbeat"))
        assertEquals(
            "https://nexis.app/api/sms/heartbeat",
            Endpoints.heartbeat("https://nexis.app/api/sms")
        )
    }

    @Test
    fun `a sub path in the server address is preserved`() {
        assertEquals("https://nexis.app/v2/api/sms", Endpoints.sms("https://nexis.app/v2"))
    }

    @Test
    fun `the pairing endpoint is built the same way`() {
        assertEquals("https://nexis.app/api/sms/pair", Endpoints.pair("https://nexis.app/"))
        assertEquals("https://nexis.app/api/sms/pair", Endpoints.pair("https://nexis.app/api/sms"))
        // A pasted pairing URL is reduced to the origin like the others.
        assertEquals("https://nexis.app", Endpoints.normalizeBase("https://nexis.app/api/sms/pair"))
        assertEquals("https://nexis.app/api/sms", Endpoints.sms("https://nexis.app/api/sms/pair/"))
    }

    @Test
    fun `only https addresses with a host are accepted`() {
        assertTrue(Endpoints.isHttpsUrl("https://nexist-invest.vercel.app"))
        assertTrue(Endpoints.isHttpsUrl("HTTPS://nexis.app/v2"))
        assertFalse(Endpoints.isHttpsUrl("http://nexis.app"))
        assertFalse(Endpoints.isHttpsUrl("nexis.app"))
        assertFalse(Endpoints.isHttpsUrl("https://"))
        assertFalse(Endpoints.isHttpsUrl("not a url"))
        assertFalse(Endpoints.isHttpsUrl(""))
        assertFalse(Endpoints.isHttpsUrl(null))
    }

    @Test
    fun `hosts are compared without scheme path or case`() {
        assertEquals("nexis.app", Endpoints.hostOf("https://Nexis.App/api/sms"))
        assertTrue(Endpoints.sameHost("https://nexis.app", "https://NEXIS.app/api/sms/"))
        assertFalse(Endpoints.sameHost("https://nexis.app", "https://evil.example"))
        assertFalse(Endpoints.sameHost(null, "https://nexis.app"))
    }

    @Test
    fun `the built in production address is a valid https address`() {
        assertTrue(Endpoints.isHttpsUrl(SecureSettings.DEFAULT_SERVER_URL))
    }

    @Test
    fun `json arrays and booleans are written as plain json`() {
        assertEquals("[]", Json.arr(emptyList()))
        assertEquals("[1,\"a\"]", Json.arr(listOf("1", Json.str("a"))))
        assertEquals("{\"ok\":true,\"no\":false}", Json.obj("ok" to Json.bool(true), "no" to Json.bool(false)))
    }

    @Test
    fun `status codes are classified the way the retry rules require`() {
        for (code in listOf(200, 201, 202, 204, 299)) {
            assertEquals("code $code", Outcome.SUCCESS, Http.classify(code))
        }
        // 4xx is permanent: the server will never accept this message.
        for (code in listOf(400, 401, 403, 404, 409, 422, 499)) {
            assertEquals("code $code", Outcome.PERMANENT, Http.classify(code))
        }
        // ...except the two that mean "later".
        assertEquals(Outcome.RETRY, Http.classify(408))
        assertEquals(Outcome.RETRY, Http.classify(429))
        // Server faults, redirects and "no response at all" are all worth retrying.
        for (code in listOf(0, 301, 500, 502, 503, 504)) {
            assertEquals("code $code", Outcome.RETRY, Http.classify(code))
        }
    }

    @Test
    fun `a plain http address is refused without touching the network`() {
        assertEquals(
            Outcome.PERMANENT,
            Http.postSigned("http://nexis.app/api/sms", "secret", "{}").outcome
        )
    }

    @Test
    fun `a missing secret is reported as retryable rather than crashing`() {
        assertEquals(
            Outcome.RETRY,
            Http.postSigned("https://nexis.app/api/sms", "", "{}").outcome
        )
    }

    @Test
    fun `a malformed address is permanent`() {
        assertEquals(Outcome.PERMANENT, Http.postSigned("not a url", "secret", "{}").outcome)
    }
}
