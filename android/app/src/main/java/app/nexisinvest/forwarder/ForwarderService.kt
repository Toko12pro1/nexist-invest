package app.nexisinvest.forwarder

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * A do-nothing foreground service whose only job is to make EMUI leave the process alone.
 *
 * It holds the "Nexis payment forwarder is running" notification; the actual forwarding is done
 * by WorkManager, which survives even if this service is killed anyway.
 */
class ForwarderService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Notifications.ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = Notifications.buildServiceNotification(
            this,
            getString(R.string.notification_text)
        )

        try {
            // ServiceCompat handles the API 29+ three-argument startForeground for us.
            // The dataSync type is declared in the manifest and backed by the
            // FOREGROUND_SERVICE_DATA_SYNC permission that API 34 requires.
            ServiceCompat.startForeground(
                this,
                Notifications.SERVICE_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } catch (e: Exception) {
            // API 31+ can refuse a background start; API 33+ can refuse without the
            // notification permission. Forwarding still works through WorkManager.
            Log.w(TAG, "startForeground refused: " + e.javaClass.simpleName)
            Forwarder.status(this).serviceRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        Forwarder.status(this).serviceRunning = true

        // Self-heal on every start: make sure the heartbeat is scheduled and the queue is drained.
        HeartbeatWorker.ensureScheduled(this)
        ForwardWorker.enqueue(this)

        return START_STICKY
    }

    override fun onDestroy() {
        Forwarder.status(this).serviceRunning = false
        super.onDestroy()
    }

    companion object {
        private const val TAG = "ForwarderService"

        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(
                    context.applicationContext,
                    Intent(context.applicationContext, ForwarderService::class.java)
                )
            } catch (e: Exception) {
                Log.w(TAG, "Could not start service: " + e.javaClass.simpleName)
            }
        }
    }
}
