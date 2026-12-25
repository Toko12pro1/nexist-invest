package app.nexisinvest.forwarder

import android.content.Context
import android.content.SharedPreferences

/**
 * What the main screen shows. Plain (unencrypted) preferences on purpose: none of it is secret,
 * and it is written from background workers that must not touch the keystore on every POST.
 *
 * It never contains an SMS body, and only ever the sender of a message that was on the allowlist.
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

    var lastForwarded: String?
        get() = prefs.getString(KEY_LAST_FORWARDED, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_FORWARDED, value).apply()
        }

    var lastHeartbeat: String?
        get() = prefs.getString(KEY_LAST_HEARTBEAT, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_HEARTBEAT, value).apply()
        }

    var lastError: String?
        get() = prefs.getString(KEY_LAST_ERROR, null)
        set(value) {
            prefs.edit().putString(KEY_LAST_ERROR, value).apply()
        }

    private companion object {
        const val KEY_SERVICE_RUNNING = "service_running"
        const val KEY_QUEUED = "queued_count"
        const val KEY_LAST_FORWARDED = "last_forwarded"
        const val KEY_LAST_HEARTBEAT = "last_heartbeat"
        const val KEY_LAST_ERROR = "last_error"
    }
}
