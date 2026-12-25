package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Known-answer tests for the signature scheme.
 *
 * The two vectors are RFC 4231 test cases 1 and 2 for HMAC-SHA-256. Any correct implementation
 * on the server side — Node's `crypto.createHmac('sha256', key).update(body).digest('hex')`,
 * Python's `hmac.new(key, body, 'sha256').hexdigest()`, and so on — produces exactly these
 * strings, so if the server reproduces them its signature check agrees with this app.
 */
class HmacTest {

    @Test
    fun `rfc 4231 test case 1`() {
        val key = ByteArray(20) { 0x0b }
        val data = "Hi There".toByteArray(Charsets.UTF_8)
        assertEquals(
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
            Hmac.sha256Hex(key, data)
        )
    }

    @Test
    fun `rfc 4231 test case 2`() {
        assertEquals(
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
            Hmac.sha256Hex("Jefe", "what do ya want for nothing?".toByteArray(Charsets.UTF_8))
        )
    }

    @Test
    fun `hex encoding is lowercase and zero padded`() {
        assertEquals(
            "00010f107f80ff",
            Hmac.hex(byteArrayOf(0, 1, 15, 16, 127, (-128).toByte(), (-1).toByte()))
        )
        assertEquals("", Hmac.hex(ByteArray(0)))
    }

    @Test
    fun `signature is 64 hex characters`() {
        val signature = Hmac.sha256Hex("secret", "{}".toByteArray(Charsets.UTF_8))
        assertEquals(64, signature.length)
        assertTrue(signature.all { it in '0'..'9' || it in 'a'..'f' })
    }

    @Test
    fun `the same body and key always give the same signature`() {
        val body = PendingMessage(
            id = "fixed-id",
            sender = Samples.MTN_SENDER,
            body = Samples.MTN_MOMO,
            receivedAtMs = 1_766_268_266_000L,
            simSlot = 0
        ).jsonBody("device-123", "CM")

        val first = Hmac.sha256Hex("shared-secret", body.toByteArray(Charsets.UTF_8))
        val second = Hmac.sha256Hex("shared-secret", body.toByteArray(Charsets.UTF_8))
        assertEquals(first, second)
    }

    @Test
    fun `a different key or a changed body changes the signature`() {
        val body = """{"deviceId":"d","sender":"MobileMoney","body":"x","receivedAt":1}"""
        val signature = Hmac.sha256Hex("secret-a", body.toByteArray(Charsets.UTF_8))

        assertNotEquals(signature, Hmac.sha256Hex("secret-b", body.toByteArray(Charsets.UTF_8)))
        assertNotEquals(
            signature,
            Hmac.sha256Hex("secret-a", (body + " ").toByteArray(Charsets.UTF_8))
        )
    }

    @Test
    fun `non ascii bodies are signed as utf-8`() {
        // "Prix Cassés" in the real MTN message must not change the byte count by accident.
        val body = Json.obj("body" to Json.str("Cassés"))
        assertEquals(
            Hmac.sha256Hex("k", body.toByteArray(Charsets.UTF_8)),
            Hmac.sha256Hex("k".toByteArray(Charsets.UTF_8), body.toByteArray(Charsets.UTF_8))
        )
        // 1 byte more than the character count, because é is two bytes in UTF-8.
        assertEquals(body.length + 1, body.toByteArray(Charsets.UTF_8).size)
    }
}
