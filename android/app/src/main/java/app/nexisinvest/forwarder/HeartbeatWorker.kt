package app.nexisinvest.forwarder

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Tells the server every 15 minutes (the platform minimum for periodic work) that the phone is
 * alive, so the owner finds out that EMUI killed the app from the server rather than from a
 * customer complaining. The answer also refreshes the operator list (see [Heartbeat]).
 *
 * It also re-triggers forwarding whenever the queue is not empty, which recovers from a lost
 * one-time work request after a force stop.
 */
class HeartbeatWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val result = Heartbeat.send(applicationContext) ?: return@withContext Result.success()

        // Don't retry a heartbeat for long — the next scheduled run is only 15 minutes away.
        if (result.outcome == Outcome.RETRY && runAttemptCount < 2) {
            Result.retry()
        } else {
            Result.success()
        }
    }

    companion object {
        const val UNIQUE_NAME = "nexis-heartbeat"
        private const val NOW_NAME = "nexis-heartbeat-now"
        private const val INTERVAL_MINUTES = 15L

        private fun networkConstraint(): Constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        fun ensureScheduled(context: Context) {
            val request = PeriodicWorkRequestBuilder<HeartbeatWorker>(
                INTERVAL_MINUTES,
                TimeUnit.MINUTES
            )
                .setConstraints(networkConstraint())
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

        /** One extra heartbeat as soon as there is a network (right after pairing). */
        fun runNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<HeartbeatWorker>()
                .setConstraints(networkConstraint())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .addTag(NOW_NAME)
                .build()

            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                NOW_NAME,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
