package app.nexisinvest.forwarder

import android.content.Context
import android.os.BatteryManager
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Tells the server every 15 minutes (the platform minimum for periodic work) that the phone is
 * alive, so the owner finds out that EMUI killed the app from the server rather than from a
 * customer complaining.
 *
 * It also re-triggers forwarding whenever the queue is not empty, which recovers from a lost
 * one-time work request after a force stop.
 */
class HeartbeatWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val context = applicationContext
        val settings = SecureSettings.get(context)
        val status = Forwarder.status(context)

        if (!settings.isConfigured) {
            status.lastHeartbeat = context.getString(R.string.status_not_configured)
            return@withContext Result.success()
        }

        val queuedCount = Forwarder.queue(context).size()
        status.queuedCount = queuedCount

        val body = Json.obj(
            "deviceId" to Json.str(settings.deviceId),
            "appVersion" to Json.str(BuildConfig.VERSION_NAME),
            "battery" to batteryPercent(context).toString(),
            "queuedCount" to queuedCount.toString()
        )

        val result = Http.postSigned(
            Endpoints.heartbeat(settings.serverUrl),
            settings.sharedSecret,
            body
        )
        status.lastHeartbeat = Timestamps.now() + " — " + result.detail

        if (queuedCount > 0) ForwardWorker.enqueue(context)

        // Don't retry a heartbeat for long — the next scheduled run is only 15 minutes away.
        if (result.outcome == Outcome.RETRY && runAttemptCount < 2) {
            Result.retry()
        } else {
            Result.success()
        }
    }

    /** Battery level 0..100, or -1 when the platform will not say. */
    private fun batteryPercent(context: Context): Int = try {
        val manager = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val level = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        if (level in 0..100) level else -1
    } catch (e: Exception) {
        -1
    }

    companion object {
        const val UNIQUE_NAME = "nexis-heartbeat"
        private const val INTERVAL_MINUTES = 15L

        fun ensureScheduled(context: Context) {
            val request = PeriodicWorkRequestBuilder<HeartbeatWorker>(
                INTERVAL_MINUTES,
                TimeUnit.MINUTES
            )
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build()
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
                .addTag(UNIQUE_NAME)
                .build()

            WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                UNIQUE_NAME,
                // UPDATE keeps the existing schedule instead of restarting the 15-minute clock
                // every time the app is opened.
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        }
    }
}
