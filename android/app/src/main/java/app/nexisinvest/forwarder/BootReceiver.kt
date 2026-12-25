package app.nexisinvest.forwarder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Brings the forwarder back after a reboot or an app update. */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val isStartup = action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        if (!isStartup) return

        val appContext = context.applicationContext
        if (!SecureSettings.get(appContext).isConfigured) {
            // Nothing to forward to yet; don't put up a notification for no reason.
            return
        }

        ForwarderService.start(appContext)
        HeartbeatWorker.ensureScheduled(appContext)
        ForwardWorker.enqueue(appContext)
    }
}
