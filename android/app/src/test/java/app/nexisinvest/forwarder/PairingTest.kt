package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The pairing contract with the site: code format, QR payload, request and every answer. */
class PairingTest {

    // ------------------------------------------------------------------ code

    @Test
    fun `codes are upper cased with spaces and dashes removed`() {
        assertEquals("K7P29XQM", PairingCode.normalize("k7p2 9xqm"))
        assertEquals("K7P29XQM", PairingCode.normalize(" K7P2-9XQM "))
        assertEquals("K7P29XQM", PairingCode.normalize("K7P2 9XQM"))
        assertEquals("", PairingCode.normalize(null))
    }

    @Test
    fun `a complete code is exactly eight letters or digits`() {
        assertTrue(PairingCode.isComplete("K7P29XQM"))
        assertFalse(PairingCode.isComplete("K7P29XQ"))
        assertFalse(PairingCode.isComplete("K7P29XQMM"))
        assertFalse(PairingCode.isComplete("k7p29xqm"))
        assertFalse(PairingCode.isComplete(""))
    }

    @Test
    fun `the input field shows XXXX XXXX`() {
        assertEquals("", PairingCode.format(""))
        assertEquals("K7", PairingCode.format("k7"))
        assertEquals("K7P2", PairingCode.format("k7p2"))
        assertEquals("K7P2 9", PairingCode.format("k7p29"))
        assertEquals("K7P2 9XQM", PairingCode.format("k7p2-9xqm"))
        // Never more than eight characters.
        assertEquals("K7P2 9XQM", PairingCode.format("K7P2 9XQM ZZ"))
        // Formatting is stable, so the text watcher does not loop.
        assertEquals("K7P2 9XQM", PairingCode.format(PairingCode.format("K7P2 9XQM")))
        assertEquals("K7P2", PairingCode.format("K7P2 "))
    }

    @Test
    fun `the documented alphabet has no lookalike characters`() {
        for (ch in "0O1IL") assertFalse("$ch", PairingCode.ALPHABET.contains(ch))
        assertEquals(31, PairingCode.ALPHABET.length)
    }

    // ------------------------------------------------------------------ QR

    @Test
    fun `a v1 QR code over https is read`() {
        val qr = Pairing.parseQr("""{"v":1,"url":"https://nexist-invest.vercel.app/","code":"K7P29XQM"}""")
        assertEquals(PairingQr("https://nexist-invest.vercel.app", "K7P29XQM"), qr)
    }

    @Test
    fun `a QR code with a spaced code and surrounding whitespace is still read`() {
        val qr = Pairing.parseQr("""  {"code":"k7p2 9xqm","url":"https://nexis.app","v":1}  """)
        assertEquals("K7P29XQM", qr?.code)
        assertEquals("https://nexis.app", qr?.serverUrl)
    }

    @Test
    fun `anything that is not a v1 https pairing code is refused`() {
        val refused = listOf(
            null,
            "",
            "K7P29XQM",
            "https://nexis.app",
            "[1,2]",
            """{"v":2,"url":"https://nexis.app","code":"K7P29XQM"}""",
            """{"v":"1","url":"https://nexis.app","code":"K7P29XQM"}""",
            """{"url":"https://nexis.app","code":"K7P29XQM"}""",
            """{"v":1,"url":"http://nexis.app","code":"K7P29XQM"}""",
            """{"v":1,"url":"nexis.app","code":"K7P29XQM"}""",
            """{"v":1,"code":"K7P29XQM"}""",
            """{"v":1,"url":"https://nexis.app","code":"K7P29XQ"}""",
            """{"v":1,"url":"https://nexis.app","code":"K7P29XQMZ"}""",
            """{"v":1,"url":"https://nexis.app","code":12345678}""",
            """{"v":1,"url":"https://nexis.app"}"""
        )
        for (text in refused) {
            assertNull("should refuse <$text>", Pairing.parseQr(text))
        }
    }

    // ------------------------------------------------------------------ request

    @Test
    fun `the pairing request has exactly the agreed fields`() {
        assertEquals(
            "{\"code\":\"K7P29XQM\",\"deviceId\":\"dev-1\",\"appVersion\":\"2.0.0\"}",
            Pairing.requestBody("k7p2 9xqm", "dev-1", "2.0.0")
        )
    }

    // ------------------------------------------------------------------ response

    private fun answer(code: Int, body: String) = HttpResult(code, Http.classify(code), "HTTP $code", body)

    @Test
    fun `a successful answer gives the secret address operators and interval`() {
        val result = Pairing.parseResponse(
            answer(
                200,
                """{"ok":true,"secret":"s3cr3t","serverUrl":"https://nexis.app/","operators":[""" +
                    """{"code":"orange_money","name":"Orange Money","operator":"orange","country_iso":"CM",""" +
                    """"merchant_masked":"656 •• •• 29","active":true}],"heartbeatMinutes":15}"""
            ),
            "https://nexist-invest.vercel.app"
        )
        val paired = result as PairResult.Paired
        assertEquals("s3cr3t", paired.secret)
        assertEquals("https://nexis.app", paired.serverUrl)
        assertEquals(15, paired.heartbeatMinutes)
        assertEquals(
            listOf(OperatorInfo("orange_money", "Orange Money", "orange", "CM", "656 •• •• 29", true)),
            paired.operators
        )
    }

    @Test
    fun `a missing serverUrl falls back to the address that was called`() {
        val paired = Pairing.parseResponse(
            answer(200, """{"ok":true,"secret":"abc"}"""),
            "https://nexist-invest.vercel.app/"
        ) as PairResult.Paired
        assertEquals("https://nexist-invest.vercel.app", paired.serverUrl)
        assertNull(paired.operators)
        assertNull(paired.heartbeatMinutes)
    }

    @Test
    fun `a plain http serverUrl is refused`() {
        assertEquals(
            PairResult.Failed(PairError.BAD_ADDRESS),
            Pairing.parseResponse(
                answer(200, """{"ok":true,"secret":"abc","serverUrl":"http://nexis.app"}"""),
                "https://nexis.app"
            )
        )
    }

    @Test
    fun `a success without a secret is unexpected`() {
        assertEquals(
            PairResult.Failed(PairError.UNEXPECTED),
            Pairing.parseResponse(answer(200, """{"ok":true,"secret":"  "}"""), "https://nexis.app")
        )
    }

    @Test
    fun `each error code has its own message`() {
        val cases = mapOf(
            "invalid_code" to PairError.INVALID_CODE,
            "expired" to PairError.EXPIRED,
            "used" to PairError.USED,
            "rate_limited" to PairError.RATE_LIMITED,
            "not_configured" to PairError.NOT_CONFIGURED
        )
        for ((error, expected) in cases) {
            for (code in listOf(400, 404, 429)) {
                assertEquals(
                    "$error with HTTP $code",
                    PairResult.Failed(expected),
                    Pairing.parseResponse(answer(code, """{"ok":false,"error":"$error"}"""), "https://nexis.app")
                )
            }
        }
    }

    @Test
    fun `no answer at all means no internet`() {
        assertEquals(
            PairResult.Failed(PairError.NO_INTERNET),
            Pairing.parseResponse(HttpResult(0, Outcome.RETRY, "UnknownHostException: x"), "https://nexis.app")
        )
        assertEquals(
            PairResult.Failed(PairError.BAD_ADDRESS),
            Pairing.parseResponse(HttpResult(0, Outcome.PERMANENT, "Invalid server address"), "nope")
        )
    }

    @Test
    fun `a 429 without a body is still too many attempts`() {
        assertEquals(
            PairResult.Failed(PairError.RATE_LIMITED),
            Pairing.parseResponse(answer(429, ""), "https://nexis.app")
        )
    }

    @Test
    fun `a site without the pairing endpoint is not reported as a wrong code`() {
        // An older site answers its HTML 404 page.
        assertEquals(
            PairResult.Failed(PairError.UNEXPECTED),
            Pairing.parseResponse(answer(404, "<!DOCTYPE html><html>404</html>"), "https://nexis.app")
        )
        assertEquals(
            PairResult.Failed(PairError.UNEXPECTED),
            Pairing.parseResponse(answer(500, """{"ok":false,"error":"boom"}"""), "https://nexis.app")
        )
        assertEquals(
            PairResult.Failed(PairError.UNEXPECTED),
            Pairing.parseResponse(answer(200, """{"ok":false}"""), "https://nexis.app")
        )
    }

    @Test
    fun `an out of range heartbeat interval is ignored`() {
        val paired = Pairing.parseResponse(
            answer(200, """{"ok":true,"secret":"abc","heartbeatMinutes":0}"""),
            "https://nexis.app"
        ) as PairResult.Paired
        assertNull(paired.heartbeatMinutes)
    }
}
