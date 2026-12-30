package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Test

/** The status card's rules: one status, most serious first. */
class HealthTest {

    private val now = 1_800_000_000_000L
    private val minute = 60_000L

    /** A phone where everything is fine; each test breaks one thing. */
    private fun healthy() = HealthInputs(
        paired = true,
        smsPermission = true,
        notificationPermission = true,
        ignoringBatteryOptimisation = true,
        online = true,
        queued = 0,
        oldestQueuedAtMs = null,
        authProblem = null,
        lastHeartbeatOkAtMs = now - 5 * minute,
        lastHeartbeatFailed = false,
        pairedAtMs = now - 24 * 60 * minute,
        heartbeatMinutes = 15,
        nowMs = now
    )

    private fun check(input: HealthInputs, level: HealthLevel, issue: HealthIssue, fix: HealthFix): Health {
        val health = HealthRules.evaluate(input)
        assertEquals("level", level, health.level)
        assertEquals("issue", issue, health.issue)
        assertEquals("fix", fix, health.fix)
        return health
    }

    @Test
    fun `everything fine is green with no button`() {
        check(healthy(), HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE)
    }

    @Test
    fun `not paired comes before everything`() {
        check(
            healthy().copy(paired = false, smsPermission = false, online = false),
            HealthLevel.PROBLEM, HealthIssue.NOT_PAIRED, HealthFix.CONNECT
        )
    }

    @Test
    fun `missing SMS permission is a problem with Allow`() {
        check(
            healthy().copy(smsPermission = false, ignoringBatteryOptimisation = false),
            HealthLevel.PROBLEM, HealthIssue.SMS_PERMISSION, HealthFix.GRANT_PERMISSIONS
        )
    }

    @Test
    fun `a rejected secret asks to reconnect`() {
        check(
            healthy().copy(authProblem = AuthProblem.SIGNATURE, queued = 2, oldestQueuedAtMs = now - 60 * minute),
            HealthLevel.PROBLEM, HealthIssue.SECRET_REJECTED, HealthFix.CONNECT
        )
    }

    @Test
    fun `a wrong clock asks to set the time`() {
        check(
            healthy().copy(authProblem = AuthProblem.CLOCK),
            HealthLevel.PROBLEM, HealthIssue.CLOCK_WRONG, HealthFix.DATE_SETTINGS
        )
    }

    @Test
    fun `payments waiting more than ten minutes are a problem`() {
        val health = check(
            healthy().copy(queued = 3, oldestQueuedAtMs = now - 12 * minute),
            HealthLevel.PROBLEM, HealthIssue.PAYMENTS_STUCK, HealthFix.RETRY_NOW
        )
        assertEquals(3, health.queued)
        assertEquals(12 * minute, health.sinceMs)
    }

    @Test
    fun `stuck payments without internet say so`() {
        check(
            healthy().copy(queued = 1, oldestQueuedAtMs = now - 30 * minute, online = false),
            HealthLevel.PROBLEM, HealthIssue.PAYMENTS_STUCK_OFFLINE, HealthFix.RETRY_NOW
        )
    }

    @Test
    fun `payments waiting a few minutes are only a warning`() {
        check(
            healthy().copy(queued = 1, oldestQueuedAtMs = now - 2 * minute),
            HealthLevel.WARNING, HealthIssue.PAYMENTS_SENDING, HealthFix.RETRY_NOW
        )
    }

    @Test
    fun `no check in for over an hour is a problem`() {
        val health = check(
            healthy().copy(lastHeartbeatOkAtMs = now - 61 * minute),
            HealthLevel.PROBLEM, HealthIssue.CHECKIN_STALE, HealthFix.CHECK_CONNECTION
        )
        assertEquals(61 * minute, health.sinceMs)
    }

    @Test
    fun `a longer heartbeat interval moves the stale limit`() {
        // 30-minute heartbeats: stale after 4 x 30 = 120 minutes, not 60.
        check(
            healthy().copy(lastHeartbeatOkAtMs = now - 90 * minute, heartbeatMinutes = 30),
            HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE
        )
        check(
            healthy().copy(lastHeartbeatOkAtMs = now - 121 * minute, heartbeatMinutes = 30),
            HealthLevel.PROBLEM, HealthIssue.CHECKIN_STALE, HealthFix.CHECK_CONNECTION
        )
    }

    @Test
    fun `a phone paired a minute ago is not stale before its first heartbeat`() {
        check(
            healthy().copy(lastHeartbeatOkAtMs = null, pairedAtMs = now - minute),
            HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE
        )
        // ...but one paired two hours ago that never checked in is.
        check(
            healthy().copy(lastHeartbeatOkAtMs = null, pairedAtMs = now - 120 * minute),
            HealthLevel.PROBLEM, HealthIssue.CHECKIN_STALE, HealthFix.CHECK_CONNECTION
        )
    }

    @Test
    fun `an old heartbeat does not count against a fresh pairing`() {
        check(
            healthy().copy(lastHeartbeatOkAtMs = now - 600 * minute, pairedAtMs = now - 2 * minute),
            HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE
        )
    }

    @Test
    fun `nothing known about check ins is not a false alarm`() {
        check(
            healthy().copy(lastHeartbeatOkAtMs = null, pairedAtMs = null),
            HealthLevel.OK, HealthIssue.NONE, HealthFix.NONE
        )
    }

    @Test
    fun `offline with nothing waiting is a warning`() {
        check(
            healthy().copy(online = false),
            HealthLevel.WARNING, HealthIssue.OFFLINE, HealthFix.RETRY_NOW
        )
    }

    @Test
    fun `a failed last check in is a warning`() {
        check(
            healthy().copy(lastHeartbeatFailed = true),
            HealthLevel.WARNING, HealthIssue.CHECKIN_FAILED, HealthFix.CHECK_CONNECTION
        )
    }

    @Test
    fun `battery optimisation is a warning with its own button`() {
        check(
            healthy().copy(ignoringBatteryOptimisation = false),
            HealthLevel.WARNING, HealthIssue.BATTERY_OPTIMISED, HealthFix.BATTERY_SETTINGS
        )
    }

    @Test
    fun `notifications off is the mildest warning`() {
        check(
            healthy().copy(notificationPermission = false),
            HealthLevel.WARNING, HealthIssue.NOTIFICATIONS_OFF, HealthFix.GRANT_PERMISSIONS
        )
        check(
            healthy().copy(notificationPermission = false, ignoringBatteryOptimisation = false),
            HealthLevel.WARNING, HealthIssue.BATTERY_OPTIMISED, HealthFix.BATTERY_SETTINGS
        )
    }

    @Test
    fun `problems always beat warnings`() {
        check(
            healthy().copy(
                online = false,
                ignoringBatteryOptimisation = false,
                lastHeartbeatOkAtMs = now - 300 * minute
            ),
            HealthLevel.PROBLEM, HealthIssue.CHECKIN_STALE, HealthFix.CHECK_CONNECTION
        )
    }

    @Test
    fun `the stale limit is never under an hour`() {
        assertEquals(60 * minute, HealthRules.staleAfterMs(5))
        assertEquals(60 * minute, HealthRules.staleAfterMs(15))
        assertEquals(240 * minute, HealthRules.staleAfterMs(60))
    }
}
