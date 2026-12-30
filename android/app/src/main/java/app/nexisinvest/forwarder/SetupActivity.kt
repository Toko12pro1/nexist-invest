package app.nexisinvest.forwarder

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import app.nexisinvest.forwarder.databinding.ActivitySetupBinding
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanIntentResult
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

/**
 * First-run wizard, shown until the phone is paired and re-runnable from Advanced → Reconnect:
 *   1. allow the SMS permission (and notifications on Android 13+),
 *   2. connect to the site with the QR code or the 8-character code from the admin page,
 *   3. send one signed test message (`test: true`: the site records nothing) and say whether
 *      everything works.
 */
class SetupActivity : AppCompatActivity() {

    private lateinit var binding: ActivitySetupBinding

    private val ui = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var step = 1
    private var formatting = false
    private var pairing = false
    private var testing = false
    private var testDone = false

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        Forwarder.status(this).smsPermissionAsked = true
        if (SecureSettings.get(this).isConfigured) ForwarderService.start(this)
        renderPermissions()
    }

    private val cameraLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted: Boolean ->
        if (granted) launchScanner() else showPairError(getString(R.string.pair_error_camera))
    }

    private val scanLauncher = registerForActivityResult(ScanContract()) { result: ScanIntentResult? ->
        onScanned(result?.contents)
    }

    /** Keeps the code field as "XXXX XXXX", upper case, letters and digits only. */
    private val codeFormatter = object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit

        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit

        override fun afterTextChanged(s: Editable?) {
            if (formatting || s == null) return
            val current = s.toString()
            val formatted = PairingCode.format(current)
            if (formatted != current) {
                formatting = true
                s.replace(0, s.length, formatted)
                binding.codeInput.setSelection(formatted.length)
                formatting = false
            }
            binding.pairError.visibility = View.GONE
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySetupBinding.inflate(layoutInflater)
        setContentView(binding.root)

        Notifications.ensureChannel(this)

        // Step 1
        binding.grantButton.setOnClickListener { askPermissions() }
        binding.openSettingsButton.setOnClickListener {
            if (!SystemScreens.appDetails(this)) toast(getString(R.string.error_open_settings))
        }
        binding.step1Next.setOnClickListener { showStep(2) }

        // Step 2
        binding.scanButton.setOnClickListener { startScan() }
        binding.pairButton.setOnClickListener { pairTypedCode() }
        binding.codeInput.addTextChangedListener(codeFormatter)
        binding.codeInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                pairTypedCode()
                true
            } else {
                false
            }
        }
        binding.changeSiteButton.setOnClickListener {
            startActivity(Intent(this, AdvancedActivity::class.java))
        }
        binding.step2Back.setOnClickListener { showStep(1) }

        // Step 3
        binding.testRetryButton.setOnClickListener { runTest() }
        binding.finishButton.setOnClickListener { finishSetup() }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (step > 1 && !pairing && !testing) showStep(step - 1) else finish()
            }
        })

        val reconnect = intent.getBooleanExtra(EXTRA_RECONNECT, false)
        val firstStep = if (reconnect && Device.hasSmsPermission(this)) 2 else 1
        showStep(savedInstanceState?.getInt(STATE_STEP, firstStep) ?: firstStep)
    }

    override fun onResume() {
        super.onResume()
        // Back from the system settings or from Advanced.
        when (step) {
            1 -> renderPermissions()
            2 -> renderSite()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(STATE_STEP, step)
    }

    override fun onDestroy() {
        ui.cancel()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ steps

    private fun showStep(target: Int) {
        var next = target.coerceIn(1, 3)
        if (next == 3 && !SecureSettings.get(this).isConfigured) next = 2
        step = next

        binding.step1.visibility = if (next == 1) View.VISIBLE else View.GONE
        binding.step2.visibility = if (next == 2) View.VISIBLE else View.GONE
        binding.step3.visibility = if (next == 3) View.VISIBLE else View.GONE
        binding.stepIndicator.text = getString(R.string.setup_step, next)
        binding.stepProgress.progress = next
        binding.root.scrollTo(0, 0)

        when (next) {
            1 -> renderPermissions()
            2 -> renderSite()
            3 -> if (!testDone && !testing) runTest()
        }
    }

    private fun finishSetup() {
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }

    // ------------------------------------------------------------------ step 1: permissions

    private fun renderPermissions() {
        val granted = Device.hasSmsPermission(this)
        val blocked = !granted && Device.smsPermissionBlocked(this)
        val notificationsOk = Device.hasNotificationPermission(this)

        binding.permissionIcon.setImageResource(
            if (granted) R.drawable.ic_status_ok else R.drawable.ic_status_warning
        )
        binding.permissionIcon.imageTintList = ColorStateList.valueOf(
            color(if (granted) R.color.status_ok_fg else R.color.status_warn_fg)
        )
        binding.permissionStatus.setText(if (granted) R.string.step1_granted else R.string.step1_not_granted)
        binding.permissionStatus.setTextColor(
            color(if (granted) R.color.status_ok_fg else R.color.nx_text_primary)
        )

        binding.permissionBlockedText.visibility = if (blocked) View.VISIBLE else View.GONE
        binding.openSettingsButton.visibility = if (blocked) View.VISIBLE else View.GONE
        binding.notificationHint.visibility = if (granted && !notificationsOk) View.VISIBLE else View.GONE
        binding.grantButton.visibility =
            if (blocked || (granted && notificationsOk)) View.GONE else View.VISIBLE
        binding.step1Next.isEnabled = granted
    }

    private fun askPermissions() {
        val missing = Device.missingPermissions(this)
        if (missing.isEmpty()) {
            renderPermissions()
            return
        }
        if (Device.blockedPermissions(this).isNotEmpty()) {
            if (!SystemScreens.appDetails(this)) toast(getString(R.string.error_open_settings))
            return
        }
        permissionLauncher.launch(missing.toTypedArray())
    }

    // ------------------------------------------------------------------ step 2: pairing

    private fun renderSite() {
        val url = SecureSettings.get(this).serverUrl
        binding.siteText.text = getString(R.string.step2_site, Endpoints.hostOf(url) ?: url)
    }

    private fun startScan() {
        hidePairError()
        if (Device.hasCameraPermission(this)) {
            launchScanner()
        } else {
            // Asked only now, when the owner chose to scan.
            cameraLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun launchScanner() {
        val options = ScanOptions()
        options.setDesiredBarcodeFormats(ScanOptions.QR_CODE)
        options.setPrompt(getString(R.string.scan_prompt))
        options.setBeepEnabled(false)
        options.setBarcodeImageEnabled(false)
        options.setOrientationLocked(true)
        options.setCaptureActivity(PortraitCaptureActivity::class.java)
        try {
            scanLauncher.launch(options)
        } catch (e: Exception) {
            showPairError(getString(R.string.pair_error_camera))
        }
    }

    private fun onScanned(contents: String?) {
        if (contents == null) return // Cancelled.
        val qr = Pairing.parseQr(contents)
        if (qr == null) {
            showPairError(getString(R.string.pair_error_bad_qr))
            return
        }
        binding.codeInput.setText(qr.code)

        val current = SecureSettings.get(this).serverUrl
        if (Endpoints.sameHost(qr.serverUrl, current)) {
            pair(qr.code, qr.serverUrl)
            return
        }
        // A QR code pointing somewhere new: payment SMS would go there, so ask first.
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.confirm_site_title)
            .setMessage(getString(R.string.confirm_site_message, Endpoints.hostOf(qr.serverUrl) ?: qr.serverUrl))
            .setPositiveButton(R.string.action_continue) { _, _ -> pair(qr.code, qr.serverUrl) }
            .setNegativeButton(R.string.action_cancel, null)
            .show()
    }

    private fun pairTypedCode() {
        pair(binding.codeInput.text?.toString().orEmpty(), SecureSettings.get(this).serverUrl)
    }

    private fun pair(rawCode: String, base: String) {
        if (pairing) return
        val code = PairingCode.normalize(rawCode)
        if (!PairingCode.isComplete(code)) {
            showPairError(getString(R.string.pair_error_incomplete))
            return
        }
        if (!Endpoints.isHttpsUrl(base)) {
            showPairError(getString(R.string.pair_error_bad_address))
            return
        }

        hideKeyboard()
        hidePairError()
        setPairing(true)

        val appContext = applicationContext
        ui.launch {
            val outcome = withContext(Dispatchers.IO) {
                val deviceId = SecureSettings.get(appContext).deviceId
                val result = Http.postJson(
                    Endpoints.pair(base),
                    Pairing.requestBody(code, deviceId, BuildConfig.VERSION_NAME)
                )
                Pairing.parseResponse(result, base)
            }
            setPairing(false)
            when (outcome) {
                is PairResult.Paired -> {
                    applyPairing(outcome)
                    showStep(3)
                }
                is PairResult.Failed -> showPairError(UiText.pairError(this@SetupActivity, outcome.error))
            }
        }
    }

    private fun applyPairing(paired: PairResult.Paired) {
        val settings = SecureSettings.get(this)
        settings.serverUrl = paired.serverUrl
        settings.sharedSecret = paired.secret
        if (!settings.hasCountry) {
            Device.simCountry(this)?.let { settings.country = it }
        }

        val status = Forwarder.status(this)
        status.pairedAtMs = System.currentTimeMillis()
        status.authProblem = null
        paired.operators?.let { status.saveOperators(it) }
        paired.heartbeatMinutes?.let { status.heartbeatMinutes = it }

        // The code is single use; don't leave it on screen.
        binding.codeInput.setText("")
        testDone = false

        ForwarderService.start(this)
        HeartbeatWorker.ensureScheduled(this)
        HeartbeatWorker.runNow(this)
        // Anything held back under the old secret goes out now.
        ForwardWorker.retryNow(this)
    }

    private fun setPairing(busy: Boolean) {
        pairing = busy
        binding.pairButton.isEnabled = !busy
        binding.scanButton.isEnabled = !busy
        binding.codeInput.isEnabled = !busy
        binding.pairButton.setText(if (busy) R.string.step2_connecting else R.string.step2_connect)
        binding.pairProgress.visibility = if (busy) View.VISIBLE else View.GONE
    }

    private fun showPairError(text: String) {
        binding.pairError.text = text
        binding.pairError.visibility = View.VISIBLE
    }

    private fun hidePairError() {
        binding.pairError.visibility = View.GONE
    }

    private fun hideKeyboard() {
        val manager = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        manager?.hideSoftInputFromWindow(binding.codeInput.windowToken, 0)
    }

    // ------------------------------------------------------------------ step 3: test

    private fun runTest() {
        if (testing) return
        val settings = SecureSettings.get(this)
        if (!settings.isConfigured) {
            showStep(2)
            return
        }
        testing = true

        binding.testProgress.visibility = View.VISIBLE
        binding.testIcon.visibility = View.GONE
        binding.testTitle.setText(R.string.step3_sending)
        binding.testTitle.setTextColor(color(R.color.nx_text_primary))
        binding.testMessage.visibility = View.GONE
        binding.testRetryButton.visibility = View.GONE

        val serverUrl = settings.serverUrl
        val secret = settings.sharedSecret
        val deviceId = settings.deviceId
        val country = settings.country
        val appContext = applicationContext

        ui.launch {
            val result = withContext(Dispatchers.IO) {
                // The built-in sample, marked as a test: the site checks it and records nothing.
                val message = PendingMessage(
                    id = "test-" + UUID.randomUUID(),
                    sender = Samples.MTN_SENDER,
                    body = Samples.MTN_MOMO,
                    receivedAtMs = System.currentTimeMillis()
                )
                Http.postSigned(Endpoints.sms(serverUrl), secret, message.jsonBody(deviceId, country, test = true))
            }
            testing = false
            testDone = true

            val status = Forwarder.status(appContext)
            val check = ServerReplies.linkCheck(result)
            binding.testProgress.visibility = View.GONE
            binding.testIcon.visibility = View.VISIBLE

            if (check == LinkCheck.OK) {
                status.authProblem = null
                binding.testIcon.setImageResource(R.drawable.ic_status_ok)
                binding.testIcon.imageTintList = ColorStateList.valueOf(color(R.color.status_ok_fg))
                binding.testTitle.setText(R.string.link_ok)
                binding.testTitle.setTextColor(color(R.color.status_ok_fg))
                val reply = ServerReplies.forwardReply(result.body)
                if (reply.testResult == "merchant_numbers_not_configured") {
                    binding.testMessage.setText(R.string.step3_merchant_hint)
                    binding.testMessage.visibility = View.VISIBLE
                }
            } else {
                ServerReplies.authProblemOf(result)?.let { status.authProblem = it }
                binding.testIcon.setImageResource(R.drawable.ic_status_problem)
                binding.testIcon.imageTintList = ColorStateList.valueOf(color(R.color.status_bad_fg))
                binding.testTitle.setText(R.string.status_title_problem)
                binding.testTitle.setTextColor(color(R.color.status_bad_fg))
                binding.testMessage.text = UiText.linkCheck(this@SetupActivity, check, result)
                binding.testMessage.visibility = View.VISIBLE
                binding.testRetryButton.visibility = View.VISIBLE
            }
        }
    }

    // ------------------------------------------------------------------ helpers

    private fun color(resource: Int): Int = ContextCompat.getColor(this, resource)

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show()
    }

    companion object {
        private const val EXTRA_RECONNECT = "reconnect"
        private const val STATE_STEP = "step"

        fun intent(context: Context, reconnect: Boolean): Intent =
            Intent(context, SetupActivity::class.java).putExtra(EXTRA_RECONNECT, reconnect)
    }
}
