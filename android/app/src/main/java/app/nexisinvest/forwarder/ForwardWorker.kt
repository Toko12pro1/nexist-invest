package app.nexisinvest.forwarder

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Drains the queue, oldest message first.
 *
 * Retry policy:
 *   2xx                -> delivered, remove from the queue
 *   4xx (not 408/429)  -> the server will never accept it; drop it and record the failure
 *   408, 429, 5xx, I/O -> keep it and ask WorkManager to retry with exponential backoff
 *
 * On a retryable failure the worker stops immediately instead of moving on, so messages always
 * reach the server in the order they arrived. Because the server is idempotent, there is no
 * attempt limit: a message is retried until it is accepted or definitively rejected.
 */
class ForwardWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val context = applicationContext
        val settings = SecureSettings.get(context)
        val status = Forwarder.status(context)
        val queue = Forwarder.queue(context)

        val pending = queue.all()
        status.queuedCount = pending.size
        if (pending.isEmpty()) return@withContext Result.success()

        if (!settings.isConfigured) {
            status.lastError = context.getString(R.string.status_not_configured)
            // Keep the messages and try again later; saving settings also re-triggers this.
            return@withContext Result.retry()
        }

        val endpoint = Endpoints.sms(settings.serverUrl)
        val deviceId = settings.deviceId
        val secret = settings.sharedSecret
        val country = settings.country

        for (message in pending) {
            if (isStopped) return@withContext Result.retry()

            val result = Http.postSigned(endpoint, secret, message.jsonBody(deviceId, country))

            when (result.outcome) {
                Outcome.SUCCESS -> {
                    queue.remove(message.id)
                    status.lastForwarded = Timestamps.now() + " — " + message.sender +
                        " (HTTP " + result.code + ")"
                    status.lastError = null
                }

                Outcome.PERMANENT -> {
                    queue.remove(message.id)
                    status.lastError = Timestamps.now() + " — dropped, " + result.detail
                }

                Outcome.RETRY -> {
                    queue.recordAttempt(message.id, result.detail)
                    status.lastError = Timestamps.now() + " — " + result.detail
                    status.queuedCount = queue.size()
                    return@withContext Result.retry()
                }
            }
        }

        status.queuedCount = queue.size()
        Result.success()
    }

    companion object {
        const val UNIQUE_NAME = "nexis-forward-sms"

        fun enqueue(context: Context) {
            val request = OneTimeWorkRequestBuilder<ForwardWorker>()
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build()
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .addTag(UNIQUE_NAME)
                .build()

            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                UNIQUE_NAME,
                // APPEND_OR_REPLACE: an SMS arriving while a run is in progress still gets its
                // own run afterwards, so nothing is dropped by a race.
                ExistingWorkPolicy.APPEND_OR_REPLACE,
                request
            )
        }
    }
}
