package app.nexisinvest.forwarder

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * HMAC-SHA256 rendered as lowercase hex. Http.kt signs "<timestamp>." + the raw body;
 * the server (src/lib/sms/signature.ts) computes the same. HmacTest holds the RFC 4231
 * known-answer vectors both sides can check themselves against.
 */
object Hmac {

    private const val ALGORITHM = "HmacSHA256"
    private val HEX_DIGITS = "0123456789abcdef".toCharArray()

    fun sha256Hex(key: ByteArray, message: ByteArray): String {
        require(key.isNotEmpty()) { "HMAC key must not be empty" }
        val mac = Mac.getInstance(ALGORITHM)
        mac.init(SecretKeySpec(key, ALGORITHM))
        return hex(mac.doFinal(message))
    }

    fun sha256Hex(secret: String, message: ByteArray): String =
        sha256Hex(secret.toByteArray(Charsets.UTF_8), message)

    fun hex(bytes: ByteArray): String {
        val out = CharArray(bytes.size * 2)
        for (i in bytes.indices) {
            val value = bytes[i].toInt() and 0xFF
            out[i * 2] = HEX_DIGITS[value ushr 4]
            out[i * 2 + 1] = HEX_DIGITS[value and 0x0F]
        }
        return String(out)
    }
}
