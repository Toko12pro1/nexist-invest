package app.nexisinvest.forwarder

/**
 * The heartbeat body, kept out of [HeartbeatWorker] so the exact bytes are unit tested.
 * The SMS body is [PendingMessage.jsonBody].
 */
object Payloads {

    fun heartbeat(
        deviceId: String,
        appVersion: String,
        battery: Int,
        queuedCount: Int,
        country: String
    ): String = Json.obj(
        "deviceId" to Json.str(deviceId),
        "appVersion" to Json.str(appVersion),
        "battery" to battery.toString(),
        "queuedCount" to queuedCount.toString(),
        "country" to Json.str(country)
    )
}
