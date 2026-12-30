package app.nexisinvest.forwarder

import android.content.Context

/**
 * One signed "still alive" ping, shared by [HeartbeatWorker] (every 15 minutes) and the home
 * screen's "Vérifier la connexion" button.
 *
 * The answer refreshes the operator list, so when the owner adds an MTN number in the admin the
 * phone shows MTN as active by itself at the next heartbeat.
 */
object Heartbeat {

    /** Sends the heartbeat and records the outcome. Null when the phone is not paired. */
    suspend fun send(context: Context): HttpResult? {
        val appContext = context.applicationContext
        val settings = SecureSettings.get(appContext)
        val status = Forwarder.status(appContext)

        if (!settings.isConfigured) {
            status.lastHeartbeat = appContext.getString(R.string.status_not_configured)
            return null
        }

        val queuedCount = Forwarder.queue(appContext).size()
        status.queuedCount = queuedCount

        val body = Payloads.heartbeat(
            deviceId = settings.deviceId,
            appVersion = BuildConfig.VERSION_NAME,
            battery = Device.batteryPercent(appContext),
            queuedCount = queuedCount,
            country = settings.country
        )

        val result = Http.postSigned(
            Endpoints.heartbeat(settings.serverUrl),
            settings.sharedSecret,
            body
        )

        status.lastHeartbeat = Timestamps.now() + " — " + result.detail
        status.recordHeartbeat(System.currentTimeMillis(), result.outcome == Outcome.SUCCESS)

        if (result.outcome == Outcome.SUCCESS) {
            status.authProblem = null
            val reply = ServerReplies.heartbeatReply(result.body)
            reply.operators?.let { status.saveOperators(it) }
            reply.heartbeatMinutes?.let { status.heartbeatMinutes = it }
        } else {
            ServerReplies.authProblemOf(result)?.let { status.authProblem = it }
        }

        if (queuedCount > 0) ForwardWorker.enqueue(appContext)
        return result
    }
}
