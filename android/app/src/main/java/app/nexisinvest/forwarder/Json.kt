package app.nexisinvest.forwarder

/**
 * A deliberately tiny JSON writer.
 *
 * Why not `org.json`? On the JVM unit-test classpath `org.json` is an Android stub that throws
 * "not mocked", so anything built on it cannot be tested without a device. This writer is pure
 * Kotlin, so the exact bytes we sign are the exact bytes the tests check.
 *
 * It writes objects of strings, numbers and booleans, plus arrays of already-encoded values
 * (the stored operator list), which is all the app needs. The reader is [JsonParse].
 */
object Json {

    /** Escapes a raw string for use inside JSON double quotes. */
    fun escape(raw: String): String {
        val out = StringBuilder(raw.length + 16)
        for (ch in raw) {
            when (ch) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                '\b' -> out.append("\\b")
                '\u000C' -> out.append("\\f")
                else ->
                    if (ch < ' ' || ch == ' ' || ch == ' ') {
                        out.append("\\u").append(ch.code.toString(16).padStart(4, '0'))
                    } else {
                        out.append(ch)
                    }
            }
        }
        return out.toString()
    }

    /** Renders a string as a quoted JSON value. */
    fun str(value: String): String = "\"" + escape(value) + "\""

    /**
     * Renders a flat JSON object. Values must already be encoded JSON
     * (use [str] for text, `toString()` for numbers). Fields whose value is
     * `null` are omitted entirely, which is how the optional `simSlot` is handled.
     */
    fun obj(vararg fields: Pair<String, String?>): String =
        fields.asSequence()
            .filter { it.second != null }
            .joinToString(separator = ",", prefix = "{", postfix = "}") { (key, value) ->
                str(key) + ":" + value
            }

    /** Renders a JSON array of values that are already encoded JSON. */
    fun arr(items: List<String>): String =
        items.joinToString(separator = ",", prefix = "[", postfix = "]")

    /** Renders a boolean as a JSON value. */
    fun bool(value: Boolean): String = if (value) "true" else "false"
}
