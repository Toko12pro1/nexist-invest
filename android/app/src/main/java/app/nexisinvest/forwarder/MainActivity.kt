package app.nexisinvest.forwarder

import android.content.Intent
import android.content.res.ColorStateList
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import app.nexisinvest.forwarder.databinding.ActivityMainBinding
import app.nexisinvest.forwarder.databinding.ItemOperatorBinding
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Home: the only screen most days. One status card (green / amber / red) with one sentence and
 * one fix button, today's activity, and the operators the site has set up for this country.
 *
 * Until the phone is paired it hands over to [SetupActivity].
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding

    private val ui = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** Re-reads the status every so often while the screen is visible ("il y a 5 min" moves on). */
    private val ticker = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            refresh()
            ticker.postDelayed(this, TICK_MS)
        }
    }

    private var currentFix = HealthFix.NONE
    private var checking = false

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        Forwarder.status(this).smsPermissionAsked = true
        ForwarderService.start(this)
        refresh()
    }

    private data class Palette(val background: Int, val foreground: Int, val icon: Int, val title: Int)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (!SecureSettings.get(this).isConfigured) {
            // First run (or a reset): the wizard comes first.
            startActivity(SetupActivity.intent(this, reconnect = false))
            finish()
            return
        }

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        Notifications.ensureChannel(this)

        binding.statusFixButton.setOnClickListener { runFix(currentFix) }
        binding.advancedButton.setOnClickListener {
            startActivity(Intent(this, AdvancedActivity::class.java))
        }

        ForwarderService.start(this)
        HeartbeatWorker.ensureScheduled(this)
    }

    override fun onResume() {
        super.onResume()
        refresh()
        ticker.removeCallbacks(tick)
        ticker.postDelayed(tick, TICK_MS)
        checkInIfOld()
    }

    override fun onPause() {
        ticker.removeCallbacks(tick)
        super.onPause()
    }

    override fun onDestroy() {
        ticker.removeCallbacks(tick)
        ui.cancel()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ status

    private fun refresh() {
        ui.launch {
            // The authoritative count lives in the queue file, not the status cache.
            val pending = withContext(Dispatchers.IO) {
                Forwarder.queue(applicationContext).all()
            }
            render(pending)
        }
    }

    private fun render(pending: List<PendingMessage>) {
        val settings = SecureSettings.get(this)
        val status = Forwarder.status(this)
        status.queuedCount = pending.size
        val now = System.currentTimeMillis()

        val health = HealthRules.evaluate(
            HealthInputs(
                paired = settings.isConfigured,
                smsPermission = Device.hasSmsPermission(this),
                notificationPermission = Device.hasNotificationPermission(this),
                ignoringBatteryOptimisation = Device.isIgnoringBatteryOptimizations(this),
                online = Device.isOnline(this),
                queued = pending.size,
                oldestQueuedAtMs = pending.minOfOrNull { it.receivedAtMs },
                authProblem = status.authProblem,
                lastHeartbeatOkAtMs = status.lastHeartbeatOkAtMs.takeIf { it > 0L },
                lastHeartbeatFailed = status.lastHeartbeatAtMs > 0L && !status.lastHeartbeatOk,
                pairedAtMs = status.pairedAtMs.takeIf { it > 0L },
                heartbeatMinutes = status.heartbeatMinutes,
                nowMs = now
            )
        )

        val operators = status.operators()
        renderHealth(health)
        renderActivity(status, pending.size, now, settings.country, operators)
        renderOperators(settings.country, operators)
    }

    private fun renderHealth(health: Health) {
        val palette = when (health.level) {
            HealthLevel.OK -> Palette(
                R.color.status_ok_bg, R.color.status_ok_fg, R.drawable.ic_status_ok, R.string.status_title_ok
            )
            HealthLevel.WARNING -> Palette(
                R.color.status_warn_bg, R.color.status_warn_fg, R.drawable.ic_status_warning, R.string.status_title_warning
            )
            HealthLevel.PROBLEM -> Palette(
                R.color.status_bad_bg, R.color.status_bad_fg, R.drawable.ic_status_problem, R.string.status_title_problem
            )
        }
        val foreground = ContextCompat.getColor(this, palette.foreground)

        binding.statusCard.setCardBackgroundColor(ContextCompat.getColor(this, palette.background))
        binding.statusIcon.setImageResource(palette.icon)
        binding.statusIcon.imageTintList = ColorStateList.valueOf(foreground)
        binding.statusTitle.setText(palette.title)
        binding.statusTitle.setTextColor(foreground)
        binding.statusMessage.text = issueText(health)

        val huaweiHint = health.issue == HealthIssue.BATTERY_OPTIMISED && Device.isHuawei
        binding.statusHint.visibility = if (huaweiHint) View.VISIBLE else View.GONE
        if (huaweiHint) binding.statusHint.setText(R.string.issue_battery_huawei)

        currentFix = health.fix
        val label = fixLabel(health)
        if (label == null) {
            binding.statusFixButton.visibility = View.GONE
        } else {
            binding.statusFixButton.visibility = View.VISIBLE
            binding.statusFixButton.text = if (checking) getString(R.string.checking) else label
            binding.statusFixButton.isEnabled = !checking
            binding.statusFixButton.backgroundTintList = ColorStateList.valueOf(foreground)
            binding.statusFixButton.setTextColor(ContextCompat.getColor(this, R.color.status_on_fg))
        }
    }

    private fun issueText(health: Health): String {
        val since = health.sinceMs?.let { UiText.duration(this, it) }.orEmpty()
        val queued = health.queued
        return when (health.issue) {
            HealthIssue.NONE -> getString(R.string.issue_none)
            HealthIssue.NOT_PAIRED -> getString(R.string.issue_not_paired)
            HealthIssue.SMS_PERMISSION -> getString(R.string.issue_sms_permission)
            HealthIssue.SECRET_REJECTED -> getString(R.string.issue_secret_rejected)
            HealthIssue.CLOCK_WRONG -> getString(R.string.issue_clock_wrong)
            HealthIssue.PAYMENTS_STUCK_OFFLINE ->
                resources.getQuantityString(R.plurals.issue_payments_stuck_offline, queued, queued, since)
            HealthIssue.PAYMENTS_STUCK ->
                resources.getQuantityString(R.plurals.issue_payments_stuck, queued, queued, since)
            HealthIssue.CHECKIN_STALE -> getString(R.string.issue_checkin_stale, since)
            HealthIssue.OFFLINE -> getString(R.string.issue_offline)
            HealthIssue.PAYMENTS_SENDING ->
                resources.getQuantityString(R.plurals.issue_payments_sending, queued, queued)
            HealthIssue.CHECKIN_FAILED -> getString(R.string.issue_checkin_failed)
            HealthIssue.BATTERY_OPTIMISED -> getString(R.string.issue_battery)
            HealthIssue.NOTIFICATIONS_OFF -> getString(R.string.issue_notifications)
        }
    }

    private fun fixLabel(health: Health): String? = when (health.fix) {
        HealthFix.NONE -> null
        HealthFix.CONNECT -> getString(
            if (health.issue == HealthIssue.SECRET_REJECTED) R.string.fix_reconnect else R.string.fix_connect
        )
        HealthFix.GRANT_PERMISSIONS -> getString(R.string.fix_grant)
        HealthFix.DATE_SETTINGS -> getString(R.string.fix_date)
        HealthFix.RETRY_NOW -> getString(R.string.fix_retry)
        HealthFix.CHECK_CONNECTION -> getString(R.string.fix_check)
        HealthFix.BATTERY_SETTINGS -> getString(R.string.fix_battery)
    }

    private fun renderActivity(
        status: StatusStore,
        queued: Int,
        now: Long,
        country: String,
        operators: List<OperatorInfo>?
    ) {
        val today = status.paymentsToday(now)
        binding.todayText.text = resources.getQuantityString(R.plurals.today_payments, today, today)

        val lastAt = status.lastPaymentAtMs
        if (lastAt <= 0L) {
            binding.lastPaymentText.setText(R.string.last_payment_none)
        } else {
            val ago = UiText.ago(this, lastAt, now)
            val name = Operators.displayName(status.lastPaymentOperator, country, operators)
            val cents = status.lastPaymentAmountCents
            val amount = if (cents > 0L) Formatting.francs(Formatting.centsToFrancs(cents)) else null
            val detail = listOfNotNull(name, amount).joinToString(" ")
            binding.lastPaymentText.text = if (detail.isEmpty()) {
                getString(R.string.last_payment, ago)
            } else {
                getString(R.string.last_payment_detail, ago, detail)
            }
        }

        if (queued > 0) {
            binding.queueText.visibility = View.VISIBLE
            binding.queueText.text = getString(R.string.queue_waiting, queued)
        } else {
            binding.queueText.visibility = View.GONE
        }

        val heartbeatAt = status.lastHeartbeatAtMs
        binding.checkinText.text = when {
            heartbeatAt <= 0L -> getString(R.string.checkin_never)
            status.lastHeartbeatOk -> getString(R.string.checkin_ok, UiText.ago(this, heartbeatAt, now))
            else -> getString(R.string.checkin_failed, UiText.ago(this, heartbeatAt, now))
        }

        val battery = Device.batteryPercent(this)
        if (battery >= 0) {
            binding.batteryText.visibility = View.VISIBLE
            binding.batteryText.text = getString(R.string.battery_level, battery)
        } else {
            binding.batteryText.visibility = View.GONE
        }
    }

    private fun renderOperators(country: String, operators: List<OperatorInfo>?) {
        binding.operatorsTitle.text = getString(R.string.section_operators, Countries.localName(country))
        binding.operatorsList.removeAllViews()

        if (operators == null) {
            // The site has not sent its list yet (older site, or no heartbeat since pairing).
            binding.operatorsHint.visibility = View.VISIBLE
            binding.operatorsHint.setText(R.string.operators_unknown)
            return
        }

        val rows = Operators.rowsFor(country, operators)
        if (rows.isEmpty()) {
            binding.operatorsHint.visibility = View.VISIBLE
            binding.operatorsHint.setText(R.string.operators_none)
        } else {
            binding.operatorsHint.visibility = View.GONE
        }

        for (row in rows) {
            val item = ItemOperatorBinding.inflate(layoutInflater, binding.operatorsList, false)
            item.operatorName.text = row.name
            item.operatorDetail.text = when (row.state) {
                OperatorState.ACTIVE -> getString(R.string.operator_active, row.merchantMasked)
                OperatorState.PAUSED -> getString(R.string.operator_paused)
                OperatorState.NOT_CONFIGURED -> getString(R.string.operator_not_configured, row.name)
            }
            val dotColor = when (row.state) {
                OperatorState.ACTIVE -> R.color.status_ok_fg
                OperatorState.PAUSED -> R.color.status_warn_fg
                OperatorState.NOT_CONFIGURED -> R.color.nx_muted
            }
            item.operatorDot.backgroundTintList =
                ColorStateList.valueOf(ContextCompat.getColor(this, dotColor))
            binding.operatorsList.addView(item.root)
        }
    }

    // ------------------------------------------------------------------ fixes

    private fun runFix(fix: HealthFix) {
        when (fix) {
            HealthFix.NONE -> Unit
            HealthFix.CONNECT -> startActivity(SetupActivity.intent(this, reconnect = true))
            HealthFix.GRANT_PERMISSIONS -> askPermissions()
            HealthFix.DATE_SETTINGS -> {
                if (!SystemScreens.dateSettings(this)) toast(getString(R.string.error_open_settings))
            }
            HealthFix.RETRY_NOW -> {
                ForwardWorker.retryNow(this)
                toast(getString(R.string.retry_started))
                checkIn(showResult = false)
            }
            HealthFix.CHECK_CONNECTION -> checkIn(showResult = true)
            HealthFix.BATTERY_SETTINGS -> {
                if (!SystemScreens.batteryOptimisation(this)) toast(getString(R.string.error_open_settings))
            }
        }
    }

    private fun askPermissions() {
        val missing = Device.missingPermissions(this)
        if (missing.isEmpty()) {
            ForwarderService.start(this)
            refresh()
            return
        }
        if (Device.blockedPermissions(this).isNotEmpty()) {
            // Android no longer shows the dialog: only the app's settings screen can grant it.
            if (!SystemScreens.appDetails(this)) toast(getString(R.string.error_open_settings))
            return
        }
        permissionLauncher.launch(missing.toTypedArray())
    }

    /** A fresh check-in when the screen opens and the last one is older than 15 minutes. */
    private fun checkInIfOld() {
        if (!SecureSettings.get(this).isConfigured) return
        val last = Forwarder.status(this).lastHeartbeatAtMs
        if (System.currentTimeMillis() - last >= AUTO_CHECK_AFTER_MS) checkIn(showResult = false)
    }

    private fun checkIn(showResult: Boolean) {
        if (checking) return
        checking = true
        if (showResult) {
            binding.statusFixButton.isEnabled = false
            binding.statusFixButton.text = getString(R.string.checking)
        }
        ui.launch {
            val result = withContext(Dispatchers.IO) { Heartbeat.send(applicationContext) }
            checking = false
            if (showResult) {
                val message = if (result == null) {
                    getString(R.string.error_not_configured)
                } else {
                    val check = ServerReplies.linkCheck(result)
                    if (check == LinkCheck.OK) {
                        getString(R.string.check_ok)
                    } else {
                        UiText.linkCheck(this@MainActivity, check, result)
                    }
                }
                toast(message)
            }
            refresh()
        }
    }

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show()
    }

    private companion object {
        const val TICK_MS = 30_000L
        const val AUTO_CHECK_AFTER_MS = 15L * 60L * 1000L
    }
}
