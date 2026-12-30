package app.nexisinvest.forwarder

/** The colour of the big status card on the home screen. */
enum class HealthLevel { OK, WARNING, PROBLEM }

/** What is wrong, most serious first. Each one has its own sentence on screen. */
enum class HealthIssue {
    NONE,
    NOT_PAIRED,
    SMS_PERMISSION,
    SECRET_REJECTED,
    CLOCK_WRONG,
    PAYMENTS_STUCK_OFFLINE,
    PAYMENTS_STUCK,
    CHECKIN_STALE,
    OFFLINE,
    PAYMENTS_SENDING,
    CHECKIN_FAILED,
    BATTERY_OPTIMISED,
    NOTIFICATIONS_OFF
}

/** The one button the status card offers. */
enum class HealthFix {
    NONE,
    CONNECT,
    GRANT_PERMISSIONS,
    DATE_SETTINGS,
    RETRY_NOW,
    CHECK_CONNECTION,
    BATTERY_SETTINGS
}

/** Why the site refused a signed message (HTTP 401). */
object AuthProblem {
    /** Wrong or replaced secret: the phone has to be connected again. */
    const val SIGNATURE = "signature"

    /** The phone's clock is more than 5 minutes off. */
    const val CLOCK = "clock"
}

/** Everything the rules look at, gathered by the home screen. */
data class HealthInputs(
    val paired: Boolean,
    val smsPermission: Boolean,
    val notificationPermission: Boolean,
    val ignoringBatteryOptimisation: Boolean,
    val online: Boolean,
    val queued: Int,
    /** When the oldest waiting SMS arrived; null when nothing is waiting. */
    val oldestQueuedAtMs: Long?,
    /** [AuthProblem.SIGNATURE], [AuthProblem.CLOCK] or null. */
    val authProblem: String?,
    /** Last heartbeat the site accepted; null if none. */
    val lastHeartbeatOkAtMs: Long?,
    /** True when the most recent heartbeat attempt failed. */
    val lastHeartbeatFailed: Boolean,
    /** When this phone was paired; null for installs paired by hand before 2.0. */
    val pairedAtMs: Long?,
    val heartbeatMinutes: Int,
    val nowMs: Long
)

data class Health(
    val level: HealthLevel,
    val issue: HealthIssue,
    val fix: HealthFix,
    /** Messages waiting on the phone. */
    val queued: Int = 0,
    /** For "since …" sentences: how long the problem has lasted, if known. */
    val sinceMs: Long? = null
)

/**
 * Turns the phone's state into ONE status for the owner: the most serious problem wins, then
 * the most serious warning, otherwise "everything works". Pure, so every rule is unit tested.
 */
object HealthRules {

    /** A payment waiting longer than this is a problem, not just "on its way". */
    const val STUCK_AFTER_MS = 10L * 60L * 1000L

    /** Never call the check-in stale sooner than this, whatever the interval. */
    const val MIN_STALE_MS = 60L * 60L * 1000L

    /** No accepted heartbeat for this long means the site has lost sight of the phone. */
    fun staleAfterMs(heartbeatMinutes: Int): Long {
        val minutes = if (heartbeatMinutes < 15) 15 else heartbeatMinutes
        return maxOf(MIN_STALE_MS, 4L * minutes * 60L * 1000L)
    }

    fun evaluate(input: HealthInputs): Health {
        val now = input.nowMs

        if (!input.paired) {
            return Health(HealthLevel.PROBLEM, HealthIssue.NOT_PAIRED, HealthFix.CONNECT)
        }
        if (!input.smsPermission) {
            return Health(HealthLevel.PROBLEM, HealthIssue.SMS_PERMISSION, HealthFix.GRANT_PERMISSIONS)
        }
        if (input.authProblem == AuthProblem.CLOCK) {
            return Health(HealthLevel.PROBLEM, HealthIssue.CLOCK_WRONG, HealthFix.DATE_SETTINGS, input.queued)
        }
        if (input.authProblem == AuthProblem.SIGNATURE) {
            return Health(HealthLevel.PROBLEM, HealthIssue.SECRET_REJECTED, HealthFix.CONNECT, input.queued)
        }

        val oldest = input.oldestQueuedAtMs
        if (input.queued > 0 && oldest != null && now - oldest >= STUCK_AFTER_MS) {
            val issue = if (input.online) HealthIssue.PAYMENTS_STUCK else HealthIssue.PAYMENTS_STUCK_OFFLINE
            return Health(HealthLevel.PROBLEM, issue, HealthFix.RETRY_NOW, input.queued, now - oldest)
        }

        // The check-in clock starts at the later of the last accepted heartbeat and pairing,
        // so a phone paired a minute ago is not "stale" before its first heartbeat.
        val reference = maxOf(input.lastHeartbeatOkAtMs ?: 0L, input.pairedAtMs ?: 0L)
        if (reference > 0L && now - reference >= staleAfterMs(input.heartbeatMinutes)) {
            return Health(
                HealthLevel.PROBLEM,
                HealthIssue.CHECKIN_STALE,
                HealthFix.CHECK_CONNECTION,
                input.queued,
                now - reference
            )
        }

        if (!input.online) {
            return Health(HealthLevel.WARNING, HealthIssue.OFFLINE, HealthFix.RETRY_NOW, input.queued)
        }
        if (input.queued > 0) {
            return Health(HealthLevel.WARNING, HealthIssue.PAYMENTS_SENDING, HealthFix.RETRY_NOW, input.queued)
        }
        if (input.lastHeartbeatFailed) {
            return Health(HealthLevel.WARNING, HealthIssue.CHECKIN_FAILED, HealthFix.CHECK_CONNECTION)
        }
        if (!input.ignoringBatteryOptimisation) {
            return Health(HealthLevel.WARNING, HealthIssue.BATTERY_OPTIMISED, HealthFix.BATTERY_SETTINGS)
        }
        if (!input.notificationPermission) {
            return Health(HealthLevel.WARNING, HealthIssue.NOTIFICATIONS_OFF, HealthFix.GRANT_PERMISSIONS)
        }
        return Health(HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE)
    }
}
