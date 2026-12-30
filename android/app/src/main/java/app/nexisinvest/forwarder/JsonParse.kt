package app.nexisinvest.forwarder

/**
 * A small, strict JSON reader for the few things the app reads: the pairing QR code and the
 * server's answers to pairing, heartbeats and test messages.
 *
 * Pure Kotlin for the same reason as [Json]: Android's `org.json` is a throwing stub on the JVM
 * unit-test classpath, so anything built on it could not be tested without a device.
 *
 * Objects become `Map<String, Any?>` (key order kept), arrays `List<Any?>`, strings `String`,
 * numbers `Double`, true/false `Boolean`, and JSON null `null`.
 */
object JsonParse {

    class ParseException(message: String) : Exception(message)

    /** Nesting limit, so a hostile QR code cannot overflow the stack. */
    private const val MAX_DEPTH = 32

    /** Parses a complete JSON document or throws [ParseException]. */
    fun parse(text: String): Any? {
        val parser = Parser(text)
        val value = parser.readValue(0)
        parser.skipWhitespace()
        if (!parser.atEnd()) parser.fail("unexpected trailing characters")
        return value
    }

    /** The parsed value, or null for null input, invalid JSON or a JSON null. */
    fun parseOrNull(text: String?): Any? {
        if (text == null) return null
        return try {
            parse(text)
        } catch (e: ParseException) {
            null
        }
    }

    /** The parsed value if it is a JSON object, otherwise null. */
    fun objectOrNull(text: String?): Map<String, Any?>? = asObject(parseOrNull(text))

    /** [value] as a JSON object (string keys only), otherwise null. */
    fun asObject(value: Any?): Map<String, Any?>? {
        val map = value as? Map<*, *> ?: return null
        val out = LinkedHashMap<String, Any?>()
        for ((key, item) in map) {
            if (key is String) out[key] = item
        }
        return out
    }

    private class Parser(private val text: String) {
        private var index = 0

        fun atEnd(): Boolean = index >= text.length

        fun fail(message: String): Nothing = throw ParseException("$message at $index")

        private fun peek(): Char = if (index < text.length) text[index] else '\u0000'

        fun skipWhitespace() {
            while (index < text.length) {
                val ch = text[index]
                if (ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t') index++ else return
            }
        }

        fun readValue(depth: Int): Any? {
            if (depth > MAX_DEPTH) fail("nesting too deep")
            skipWhitespace()
            if (atEnd()) fail("unexpected end")
            val ch = text[index]
            return when {
                ch == '{' -> readObject(depth)
                ch == '[' -> readArray(depth)
                ch == '"' -> readString()
                ch == 't' -> readWord("true", true)
                ch == 'f' -> readWord("false", false)
                ch == 'n' -> readWord("null", null)
                ch == '-' || ch in '0'..'9' -> readNumber()
                else -> fail("unexpected character")
            }
        }

        private fun readWord(word: String, value: Any?): Any? {
            if (!text.startsWith(word, index)) fail("expected $word")
            index += word.length
            return value
        }

        private fun readObject(depth: Int): Map<String, Any?> {
            index++ // {
            val out = LinkedHashMap<String, Any?>()
            skipWhitespace()
            if (peek() == '}') {
                index++
                return out
            }
            while (true) {
                skipWhitespace()
                if (peek() != '"') fail("expected a key")
                val key = readString()
                skipWhitespace()
                if (peek() != ':') fail("expected ':'")
                index++
                out[key] = readValue(depth + 1)
                skipWhitespace()
                when (peek()) {
                    ',' -> index++
                    '}' -> {
                        index++
                        return out
                    }
                    else -> fail("expected ',' or '}'")
                }
            }
        }

        private fun readArray(depth: Int): List<Any?> {
            index++ // [
            val out = ArrayList<Any?>()
            skipWhitespace()
            if (peek() == ']') {
                index++
                return out
            }
            while (true) {
                out.add(readValue(depth + 1))
                skipWhitespace()
                when (peek()) {
                    ',' -> index++
                    ']' -> {
                        index++
                        return out
                    }
                    else -> fail("expected ',' or ']'")
                }
            }
        }

        private fun readString(): String {
            index++ // opening quote
            val out = StringBuilder()
            while (true) {
                if (atEnd()) fail("unterminated string")
                val ch = text[index++]
                if (ch == '"') return out.toString()
                if (ch < ' ') fail("control character in string")
                if (ch != '\\') {
                    out.append(ch)
                    continue
                }
                if (atEnd()) fail("unterminated escape")
                when (text[index++]) {
                    '"' -> out.append('"')
                    '\\' -> out.append('\\')
                    '/' -> out.append('/')
                    'b' -> out.append('\b')
                    'f' -> out.append('\u000C')
                    'n' -> out.append('\n')
                    'r' -> out.append('\r')
                    't' -> out.append('\t')
                    'u' -> {
                        if (index + 4 > text.length) fail("short unicode escape")
                        val code = text.substring(index, index + 4).toIntOrNull(16)
                            ?: fail("bad unicode escape")
                        out.append(code.toChar())
                        index += 4
                    }
                    else -> fail("bad escape")
                }
            }
        }

        private fun readNumber(): Double {
            val start = index
            if (peek() == '-') index++
            while (index < text.length) {
                val ch = text[index]
                if (ch in '0'..'9' || ch == '.' || ch == 'e' || ch == 'E' || ch == '+' || ch == '-') {
                    index++
                } else {
                    break
                }
            }
            val raw = text.substring(start, index)
            if (raw == "-" || raw.isEmpty()) fail("bad number")
            return raw.toDoubleOrNull() ?: fail("bad number")
        }
    }
}

/** A string field, or null when missing or not a string. */
internal fun Map<String, Any?>.jsonString(key: String): String? = this[key] as? String

/** A boolean field, or null when missing or not a boolean. */
internal fun Map<String, Any?>.jsonBoolean(key: String): Boolean? = this[key] as? Boolean

/** A whole-number field, or null when missing, not a number or not whole. */
internal fun Map<String, Any?>.jsonLong(key: String): Long? {
    val number = this[key] as? Double ?: return null
    if (number.isNaN() || number.isInfinite()) return null
    val whole = number.toLong()
    return if (whole.toDouble() == number) whole else null
}
