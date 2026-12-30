package app.nexisinvest.forwarder

/**
 * One Mobile Money operator as the site describes it (pairing answer and every heartbeat):
 * {"code":"orange_money","name":"Orange Money","operator":"orange","country_iso":"CM",
 *  "merchant_masked":"656 •• •• 29","active":true}
 */
data class OperatorInfo(
    val code: String,
    val name: String,
    /** "mtn", "orange", … (lower case); empty when the site did not say. */
    val operator: String,
    /** ISO code of the country, or null when the method is not tied to one. */
    val countryIso: String?,
    /** The merchant number with the middle hidden; empty when none is set yet. */
    val merchantMasked: String,
    val active: Boolean
)

enum class OperatorState {
    /** A merchant number is set and deposits are on. */
    ACTIVE,

    /** A merchant number is set but deposits are switched off in the admin. */
    PAUSED,

    /** No merchant number yet (or the site does not list this operator at all). */
    NOT_CONFIGURED
}

/** One line of the "Opérateurs" list on the home screen. */
data class OperatorRow(val name: String, val state: OperatorState, val merchantMasked: String)

/** Parsing, storing and filtering the operator list. Pure, so it is unit tested. */
object Operators {

    /**
     * Operators the app expects per country even before the site lists them, so the owner sees
     * "MTN MoMo — not configured yet" instead of nothing. Only Cameroon is listed: it is the
     * only country the server has SMS formats for today (src/lib/sms/parsers/index.ts).
     */
    private val EXPECTED: Map<String, List<Pair<String, String>>> = mapOf(
        "CM" to listOf(
            SenderAllowlist.OPERATOR_MTN to "MTN MoMo",
            SenderAllowlist.OPERATOR_ORANGE to "Orange Money"
        )
    )

    /** Reads the "operators" array; null when [value] is not an array. Bad entries are skipped. */
    fun fromJson(value: Any?): List<OperatorInfo>? {
        val list = value as? List<*> ?: return null
        val out = ArrayList<OperatorInfo>()
        for (item in list) {
            val obj = JsonParse.asObject(item) ?: continue
            val code = obj.jsonString("code")?.trim().orEmpty()
            if (code.isEmpty()) continue
            val operator = obj.jsonString("operator")?.trim()?.lowercase()
                ?.takeIf { it.isNotEmpty() }
                ?: operatorKeyOf(code)
            val country = obj.jsonString("country_iso")?.trim()?.uppercase()
                ?.takeIf { it.isNotEmpty() }
            out.add(
                OperatorInfo(
                    code = code,
                    name = obj.jsonString("name")?.trim()?.takeIf { it.isNotEmpty() } ?: code,
                    operator = operator,
                    countryIso = country,
                    merchantMasked = obj.jsonString("merchant_masked")?.trim().orEmpty(),
                    active = obj.jsonBoolean("active") == true
                )
            )
        }
        return out
    }

    /** The list as JSON, for plain preferences; [decode] reads it back. */
    fun toJson(operators: List<OperatorInfo>): String = Json.arr(
        operators.map { info ->
            Json.obj(
                "code" to Json.str(info.code),
                "name" to Json.str(info.name),
                "operator" to Json.str(info.operator),
                "country_iso" to info.countryIso?.let { Json.str(it) },
                "merchant_masked" to Json.str(info.merchantMasked),
                "active" to Json.bool(info.active)
            )
        }
    )

    /** Null when nothing was ever stored (the site has not sent a list yet). */
    fun decode(stored: String?): List<OperatorInfo>? {
        if (stored.isNullOrBlank()) return null
        return fromJson(JsonParse.parseOrNull(stored))
    }

    /** "mtn_momo" -> "mtn", "orange_money_ci" -> "orange". */
    fun operatorKeyOf(code: String): String = code.trim().lowercase().substringBefore('_')

    fun stateOf(info: OperatorInfo): OperatorState = when {
        info.merchantMasked.isBlank() -> OperatorState.NOT_CONFIGURED
        info.active -> OperatorState.ACTIVE
        else -> OperatorState.PAUSED
    }

    /**
     * The lines to show for a phone whose SIM is in [country]: the site's operators for that
     * country (or for no particular country), then any expected operator the site does not list,
     * as "not configured yet".
     */
    fun rowsFor(country: String, operators: List<OperatorInfo>): List<OperatorRow> {
        val iso = Countries.normalize(country)
        val here = operators.filter { it.countryIso == null || it.countryIso == iso }
        val rows = ArrayList<OperatorRow>()
        for (info in here) {
            rows.add(OperatorRow(info.name, stateOf(info), info.merchantMasked))
        }
        for ((operatorKey, name) in EXPECTED[iso].orEmpty()) {
            val listed = here.any { it.operator == operatorKey || operatorKeyOf(it.code) == operatorKey }
            if (!listed) rows.add(OperatorRow(name, OperatorState.NOT_CONFIGURED, ""))
        }
        return rows
    }

    /** Display name of an operator key for this country, from the site's list when it has one. */
    fun displayName(operatorKey: String?, country: String, operators: List<OperatorInfo>?): String? {
        if (operatorKey.isNullOrEmpty()) return null
        val iso = Countries.normalize(country)
        val listed = operators.orEmpty().firstOrNull {
            (it.countryIso == null || it.countryIso == iso) &&
                (it.operator == operatorKey || operatorKeyOf(it.code) == operatorKey)
        }
        if (listed != null) return listed.name
        return when (operatorKey) {
            SenderAllowlist.OPERATOR_MTN -> "MTN MoMo"
            SenderAllowlist.OPERATOR_ORANGE -> "Orange Money"
            else -> null
        }
    }
}
