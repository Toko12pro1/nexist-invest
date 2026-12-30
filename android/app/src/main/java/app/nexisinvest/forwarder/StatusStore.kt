package app.nexisinvest.forwarder

import android.content.Context
import android.content.SharedPreferences
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * What the screens show. Plain (unencrypted) preferences on purpose: none of it is secret,
 * and it is written from background workers that must not touch the keystore on every POST.
 *
 * It never contains an SMS body, and only ever the sender of a message that was on the allowlist.
 * The operator list holds masked merchant numbers only, exactly as the site sends them.
 */
class StatusStore(context: Context) {

    private val prefs: SharedPreferences = context.applicationContext
        .getSharedPreferences("nexis_forwarder_status", Context.MODE_PRIVATE)

    var serviceRunning: Boolean
        get() = prefs.getBoolean(KEY_SERVICE_RUNNING, false)
        set(value) {
            prefs.edit().putBoolean(KEY_SERVICE_RUNNING, value).apply()
        }

    var queuedCount: Int
        get() = prefs.getInt(KEY_QUEUED, 0)
        set(value) {
            prefs.edit().putInt(KEY_QUEUED, value).apply()
        }

    /** Diagnostic line for Advanced. */
    var lastForwarded: String?
        get() = prefs.getString(KEY_LAST_FORWARDED, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_FORWARDED, value).apply()
        }

    /** Diagnostic line for Advanced. */
    var lastHeartbeat: String?
        get() = prefs.getString(KEY_LAST_HEARTBEAT, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_HEARTBEAT, value).apply()
        }

    /** Diagnostic line for Advanced. */
    var lastError: String?
        get() = prefs.getString(KEY_LAST_ERROR, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_ERROR, value).apply()
        }

    // ------------------------------------------------------------------ pairing

    /** When the phone was last paired with a code; 0 for installs set up by hand. */
    var pairedAtMs: Long
        get() = prefs.getLong(KEY_PAIRED_AT, 0L)
        set(value) {
            prefs.edit().putLong(KEY_PAIRED_AT, value).apply()
        }

    /** [AuthProblem.SIGNATURE] / [AuthProblem.CLOCK] after a 401, null once the site accepts again. */
    var authProblem: String?
        get() = prefs.getString(KEY_AUTH_PROBLEM, null)
        set(value) {
            prefs.edit().putString(KEY_AUTH_PROBLEM, value).apply()
        }

    /** True once the SMS permission dialog has been shown, to tell "never asked" from "refused for good". */
    var smsPermissionAsked: Boolean
        get() = prefs.getBoolean(KEY_SMS_ASKED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_SMS_ASKED, value).apply()
        }

    // ------------------------------------------------------------------ heartbeat

    var heartbeatMinutes: Int
        get() = prefs.getInt(KEY_HEARTBEAT_MINUTES, DEFAULT_HEARTBEAT_MINUTES)
        set(value) {
            prefs.edit().putInt(KEY_HEARTBEAT_MINUTES, value).apply()
        }

    val lastHeartbeatAtMs: Long
        get() = prefs.getLong(KEY_HEARTBEAT_AT, 0L)

    val lastHeartbeatOk: Boolean
        get() = prefs.getBoolean(KEY_HEARTBEAT_OK, false)

    val lastHeartbeatOkAtMs: Long
        get() = prefs.getLong(KEY_HEARTBEAT_OK_AT, 0L)

    fun recordHeartbeat(nowMs: Long, ok: Boolean) {
        val editor = prefs.edit()
            .putLong(KEY_HEARTBEAT_AT, nowMs)
            .putBoolean(KEY_HEARTBEAT_OK, ok)
        if (ok) editor.putLong(KEY_HEARTBEAT_OK_AT, nowMs)
        editor.apply()
    }

    // ------------------------------------------------------------------ operators

    /** The site's operator list, or null when the site has never sent one. */
    fun operators(): List<OperatorInfo>? = Operators.decode(prefs.getString(KEY_OPERATORS, null))

    fun saveOperators(operators: List<OperatorInfo>) {
        prefs.edit().putString(KEY_OPERATORS, Operators.toJson(operators)).apply()
    }

    // ------------------------------------------------------------------ payments

    val lastPaymentAtMs: Long
        get() = prefs.getLong(KEY_PAYMENT_AT, 0L)

    /** [SenderAllowlist.OPERATOR_MTN], [SenderAllowlist.OPERATOR_ORANGE] or null. */
    val lastPaymentOperator: String?
        get() = prefs.getString(KEY_PAYMENT_OPERATOR, null)

    /** Francs x 100, or -1 when unknown. */
    val lastPaymentAmountCents: Long
        get() = prefs.getLong(KEY_PAYMENT_AMOUNT, -1L)

    /** Counts one payment the site accepted and remembers it as the last one. */
    @Synchronized
    fun recordPayment(nowMs: Long, operator: String?, amountCents: Long?) {
        val today = dayKey(nowMs)
        val count = if (prefs.getString(KEY_DAY, null) == today) prefs.getInt(KEY_DAY_COUNT, 0) else 0
        prefs.edit()
            .putString(KEY_DAY, today)
            .putInt(KEY_DAY_COUNT, count + 1)
            .putLong(KEY_PAYMENT_AT, nowMs)
            .putString(KEY_PAYMENT_OPERATOR, operator)
            .putLong(KEY_PAYMENT_AMOUNT, amountCents ?: -1L)
            .apply()
    }

    /** Payments forwarded since local midnight. */
    fun paymentsToday(nowMs: Long): Int =
        if (prefs.getString(KEY_DAY, null) == dayKey(nowMs)) prefs.getInt(KEY_DAY_COUNT, 0) else 0

    private fun dayKey(epochMillis: Long): String =
        SimpleDateFormat("yyyyMMdd", Locale.US).format(Date(epochMillis))

    companion object {
        const val DEFAULT_HEARTBEAT_MINUTES = 15

        private const val KEY_SERVICE_RUNNING = "service_running"
        private const val KEY_QUEUED = "queued_count"
        private const val KEY_LAST_FORWARDED = "last_forwarded"
        private const val KEY_LAST_HEARTBEAT = "last_heartbeat"
        private const val KEY_LAST_ERROR = "last_error"
        private const val KEY_PAIRED_AT = "paired_at"
        private const val KEY_AUTH_PROBLEM = "auth_problem"
        private const val KEY_SMS_ASKED = "sms_permission_asked"
        private const val KEY_HEARTBEAT_MINUTES = "heartbeat_minutes"
        private const val KEY_HEARTBEAT_AT = "heartbeat_at"
        private const val KEY_HEARTBEAT_OK = "heartbeat_ok"
        private const val KEY_HEARTBEAT_OK_AT = "heartbeat_ok_at"
        private const val KEY_OPERATORS = "operators_json"
        private const val KEY_PAYMENT_AT = "payment_at"
        private const val KEY_PAYMENT_OPERATOR = "payment_operator"
        private const val KEY_PAYMENT_AMOUNT = "payment_amount_cents"
        private const val KEY_DAY = "payments_day"
        private const val KEY_DAY_COUNT = "payments_day_count"
    }
}
