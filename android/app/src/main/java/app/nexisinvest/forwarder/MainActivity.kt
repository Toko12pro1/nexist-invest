package app.nexisinvest.forwarder

import android.Manifest
import android.app.ActivityManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import app.nexisinvest.forwarder.databinding.ActivityMainBinding
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

/**
 * The only screen: settings, permissions, a test button and a status readout.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding

    private val ui = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        ForwarderService.start(this)
        refreshStatus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        Notifications.ensureChannel(this)

        val settings = SecureSettings.get(this)
        binding.deviceIdValue.text = settings.deviceId
        binding.serverUrlInput.setText(settings.serverUrl)
        binding.sharedSecretInput.setText(settings.sharedSecret)
        binding.allowlistInput.setText(SenderAllowlist.format(settings.senderAllowlist))
        setUpCountrySpinner(settings.country)
        binding.testSenderInput.setText(Samples.MTN_SENDER)
        binding.testBodyInput.setText(Samples.MTN_MOMO)

        binding.saveButton.setOnClickListener { saveSettings() }
        binding.copyDeviceIdButton.setOnClickListener { copyDeviceId() }
        binding.permissionsButton.setOnClickListener { requestRequiredPermissions() }
        binding.batterySettingsButton.setOnClickListener { openBatterySettings() }
        binding.refreshButton.setOnClickListener { refreshStatus() }
        binding.testButton.setOnClickListener { sendTest() }
        binding.pasteMtnButton.setOnClickListener {
            binding.testSenderInput.setText(Samples.MTN_SENDER)
            binding.testBodyInput.setText(Samples.MTN_MOMO)
        }
        binding.pasteOrangeButton.setOnClickListener {
            binding.testSenderInput.setText(Samples.ORANGE_SENDER)
            binding.testBodyInput.setText(Samples.ORANGE_MONEY)
        }

        if (settings.isConfigured) ForwarderService.start(this)
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    override fun onDestroy() {
        ui.cancel()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ settings

    private fun saveSettings() {
        val settings = SecureSettings.get(this)

        val url = Endpoints.normalizeBase(binding.serverUrlInput.text?.toString().orEmpty())
        if (url.isNotEmpty() && !url.startsWith("https://", ignoreCase = true)) {
            toast(getString(R.string.error_https_required))
            return
        }

        settings.serverUrl = url
        settings.sharedSecret = binding.sharedSecretInput.text?.toString().orEmpty()
        settings.senderAllowlistRaw = binding.allowlistInput.text?.toString().orEmpty()
        settings.country = Countries.isoAt(binding.countrySpinner.selectedItemPosition)

        // Echo back what was actually stored, so the owner can see it was cleaned up.
        binding.serverUrlInput.setText(settings.serverUrl)
        binding.allowlistInput.setText(SenderAllowlist.format(settings.senderAllowlist))
        binding.countrySpinner.setSelection(Countries.indexOf(settings.country))

        toast(getString(R.string.saved))

        if (settings.isConfigured) {
            ForwarderService.start(this)
            HeartbeatWorker.ensureScheduled(this)
            ForwardWorker.enqueue(this)
        }
        refreshStatus()
    }

    private fun setUpCountrySpinner(selectedIso: String) {
        val adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_item,
            Countries.CFA.map { it.label }
        )
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        binding.countrySpinner.adapter = adapter
        binding.countrySpinner.setSelection(Countries.indexOf(selectedIso))
    }

    private fun copyDeviceId() {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        clipboard.setPrimaryClip(
            ClipData.newPlainText("Nexis device id", SecureSettings.get(this).deviceId)
        )
        toast(getString(R.string.device_id_copied))
    }

    // ------------------------------------------------------------------ permissions

    private fun requiredPermissions(): List<String> {
        val permissions = mutableListOf(
            Manifest.permission.RECEIVE_SMS,
            Manifest.permission.READ_SMS
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return permissions
    }

    private fun missingPermissions(): List<String> = requiredPermissions().filter {
        ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
    }

    private fun requestRequiredPermissions() {
        val missing = missingPermissions()
        if (missing.isEmpty()) {
            toast(getString(R.string.permissions_all_granted))
            ForwarderService.start(this)
            refreshStatus()
            return
        }
        // If Android has stopped showing the dialog (two refusals), the owner can still grant
        // them from the app details screen reachable via "Open battery / app launch settings".
        permissionLauncher.launch(missing.toTypedArray())
    }

    // ------------------------------------------------------------------ Huawei battery settings

    /**
     * EMUI hides the setting that actually matters ("App launch" -> manage manually) behind
     * Huawei's own system manager, so try its activities first and fall back to stock Android.
     */
    private fun openBatterySettings() {
        val candidates = listOf(
            Intent().setComponent(
                ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
                )
            ),
            Intent().setComponent(
                ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"
                )
            ),
            Intent("huawei.intent.action.HSM_PROTECTED_APPS"),
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            appDetailsIntent()
        )

        for (intent in candidates) {
            try {
                startActivity(intent)
                return
            } catch (e: Exception) {
                // Not present on this ROM; try the next one.
            }
        }
        toast(getString(R.string.error_open_settings))
    }

    private fun appDetailsIntent(): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            .setData(Uri.fromParts("package", packageName, null))

    // ------------------------------------------------------------------ test send

    private fun sendTest() {
        val settings = SecureSettings.get(this)
        if (!settings.isConfigured) {
            toast(getString(R.string.error_not_configured))
            return
        }

        val body = binding.testBodyInput.text?.toString()?.trim().orEmpty()
        if (body.isEmpty()) {
            toast(getString(R.string.error_empty_test))
            return
        }
        val sender = binding.testSenderInput.text?.toString()?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: Samples.MTN_SENDER

        val message = PendingMessage(
            id = "test-" + UUID.randomUUID(),
            sender = sender,
            body = body,
            receivedAtMs = System.currentTimeMillis()
        )

        binding.testButton.isEnabled = false
        binding.statusTestResult.text = getString(R.string.test_sending)

        ui.launch {
            // Sent straight through, not via the queue, so the owner sees the real HTTP answer.
            // Marked as a test: the server answers what it would do but records nothing, so a
            // sample can never become a payment that somebody could claim.
            val result = withContext(Dispatchers.IO) {
                Http.postSigned(
                    Endpoints.sms(settings.serverUrl),
                    settings.sharedSecret,
                    message.jsonBody(settings.deviceId, settings.country, test = true)
                )
            }
            binding.statusTestResult.text =
                getString(R.string.test_result, result.outcome.name, result.detail)
            binding.testButton.isEnabled = true
            refreshStatus()
        }
    }

    // ------------------------------------------------------------------ status

    private fun refreshStatus() {
        val settings = SecureSettings.get(this)
        val status = Forwarder.status(this)
        val none = getString(R.string.none)

        binding.statusService.text =
            getString(R.string.status_service, yesNo(isServiceRunning(status)))
        binding.statusPermissions.text =
            getString(R.string.status_permissions, yesNo(missingPermissions().isEmpty()))
        binding.statusLastForwarded.text =
            getString(R.string.status_last_forwarded, status.lastForwarded ?: none)
        binding.statusHeartbeat.text =
            getString(R.string.status_heartbeat, status.lastHeartbeat ?: none)
        binding.statusLastError.text =
            getString(R.string.status_last_error, status.lastError ?: none)
        binding.statusSecureStorage.text = getString(
            R.string.status_secure_storage,
            if (settings.encrypted) {
                getString(R.string.secure_storage_ok)
            } else {
                getString(R.string.secure_storage_fallback)
            }
        )
        binding.statusQueued.text = getString(R.string.status_queued, status.queuedCount)

        // The authoritative count lives in the queue file, not the status cache.
        ui.launch {
            val queued = withContext(Dispatchers.IO) {
                Forwarder.queue(this@MainActivity).size()
            }
            status.queuedCount = queued
            binding.statusQueued.text = getString(R.string.status_queued, queued)
        }
    }

    @Suppress("DEPRECATION")
    private fun isServiceRunning(status: StatusStore): Boolean {
        // Since API 26 getRunningServices only reports the caller's own services,
        // which is exactly what is needed here.
        val manager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            ?: return status.serviceRunning
        return try {
            manager.getRunningServices(Int.MAX_VALUE).any {
                it.service.className == ForwarderService::class.java.name
            }
        } catch (e: Exception) {
            status.serviceRunning
        }
    }

    private fun yesNo(value: Boolean): String =
        if (value) getString(R.string.yes) else getString(R.string.no)

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show()
    }
}
