package app.nexisinvest.forwarder

/**
 * One payment SMS waiting to reach the server.
 *
 * [encode]/[decode] use an escaped tab-separated line rather than JSON on purpose: the queue file
 * has to be readable from JVM unit tests, and Android's bundled `org.json` is a throwing stub
 * there. Tabs, newlines and backslashes inside the SMS text are escaped, so one record is always
 * exactly one line.
 */
data class PendingMessage(
    val id: String,
    val sender: String,
    val body: String,
    val receivedAtMs: Long,
    val simSlot: Int? = null,
    val attempts: Int = 0,
    val lastError: String? = null
) {

    /**
     * The exact JSON the server receives. `simSlot` is omitted when unknown. `country` is the
     * ISO code from the "Country of this SIM" setting at the moment the message is sent.
     * `test` = true only for the "Send test" button: the server then parses and checks the SMS
     * but never records or credits it. Real messages leave the field out entirely.
     */
    fun jsonBody(deviceId: String, country: String, test: Boolean = false): String = Json.obj(
        "deviceId" to Json.str(deviceId),
        "sender" to Json.str(sender),
        "body" to Json.str(body),
        "receivedAt" to receivedAtMs.toString(),
        "simSlot" to simSlot?.toString(),
        "country" to Json.str(country),
        "test" to (if (test) "true" else null)
    )

    fun encode(): String = listOf(
        RECORD_VERSION,
        id,
        sender,
        body,
        receivedAtMs.toString(),
        simSlot?.toString().orEmpty(),
        attempts.toString(),
        lastError.orEmpty()
    ).joinToString(FIELD_SEPARATOR) { escapeField(it) }

    companion object {
        private const val RECORD_VERSION = "1"
        private const val FIELD_SEPARATOR = "\t"

        /** Returns null for blank lines, unknown record versions and corrupt rows. */
        fun decode(line: String): PendingMessage? {
            if (line.isBlank()) return null
            val fields = line.split(FIELD_SEPARATOR).map { unescapeField(it) }
            if (fields.size < 7) return null
            if (fields[0] != RECORD_VERSION) return null
            val receivedAt = fields[4].toLongOrNull() ?: return null
            return PendingMessage(
                id = fields[1],
                sender = fields[2],
                body = fields[3],
                receivedAtMs = receivedAt,
                simSlot = fields[5].toIntOrNull(),
                attempts = fields[6].toIntOrNull() ?: 0,
                lastError = fields.getOrNull(7)?.takeIf { it.isNotEmpty() }
            )
        }

        internal fun escapeField(value: String): String {
            val out = StringBuilder(value.length + 8)
            for (ch in value) {
                when (ch) {
                    '\\' -> out.append("\\\\")
                    '\t' -> out.append("\\t")
                    '\n' -> out.append("\\n")
                    '\r' -> out.append("\\r")
                    else -> out.append(ch)
                }
            }
            return out.toString()
        }

        internal fun unescapeField(value: String): String {
            if (!value.contains('\\')) return value
            val out = StringBuilder(value.length)
            var i = 0
            while (i < value.length) {
                val ch = value[i]
                if (ch == '\\' && i + 1 < value.length) {
                    when (value[i + 1]) {
                        '\\' -> { out.append('\\'); i += 2 }
                        't' -> { out.append('\t'); i += 2 }
                        'n' -> { out.append('\n'); i += 2 }
                        'r' -> { out.append('\r'); i += 2 }
                        else -> { out.append(ch); i += 1 }
                    }
                } else {
                    out.append(ch)
                    i += 1
                }
            }
            return out.toString()
        }
    }
}
