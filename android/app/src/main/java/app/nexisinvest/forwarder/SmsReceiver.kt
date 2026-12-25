package app.nexisinvest.forwarder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.util.Log
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * Receives every incoming SMS, keeps the ones from the Mobile Money senders and queues them.
 *
 * Deliberately minimal: allowlist, reassemble, queue, hand off. The server does all parsing of
 * amounts, phone numbers and transaction ids, so if MTN or Orange change their wording the fix
 * is a server deploy, not a new APK.
 *
 * Messages from any other sender are dropped here and never written to disk, logged or sent.
 */
class SmsReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val parts = try {
            Telephony.Sms.Intents.getMessagesFromIntent(intent)
        } catch (e: Exception) {
            Log.w(TAG, "Could not read SMS PDUs: " + e.javaClass.simpleName)
            null
        }
        if (parts == null || parts.isEmpty()) return

        // All parts of a concatenated SMS share one sender.
        val sender = SmsReassembly.firstSender(
            parts.map { it?.displayOriginatingAddress ?: it?.originatingAddress }
        ) ?: return

        val settings = SecureSettings.get(context)
        if (!SenderAllowlist.isAllowed(sender, settings.senderAllowlist)) {
            // Not a payment SMS. Nothing about it is kept.
            return
        }

        // Long receipts arrive as several PDUs; concatenate the bodies in the order given.
        val body = SmsReassembly.assemble(
            parts.map { it?.displayMessageBody ?: it?.messageBody }
        )
        if (body.isBlank()) return

        val receivedAtMs = parts.firstOrNull()
            ?.timestampMillis
            ?.takeIf { it > 0L }
            ?: System.currentTimeMillis()

        val message = PendingMessage(
            id = UUID.randomUUID().toString(),
            sender = sender,
            body = body,
            receivedAtMs = receivedAtMs,
            simSlot = simSlotOf(intent)
        )

        val appContext = context.applicationContext
        // goAsync keeps the broadcast alive while the queue file is written.
        val pendingResult = goAsync()
        Forwarder.ioScope.launch {
            try {
                val queued = Forwarder.queue(appContext).enqueue(message)
                Forwarder.status(appContext).queuedCount = queued
                ForwardWorker.enqueue(appContext)
                ForwarderService.start(appContext)
            } catch (e: Exception) {
                Log.w(TAG, "Could not queue payment SMS: " + e.javaClass.simpleName)
            } finally {
                try {
                    pendingResult.finish()
                } catch (e: Exception) {
                    // Already finished.
                }
            }
        }
    }

    /**
     * Dual-SIM slot, if the ROM bothers to tell us. Purely informational for the server, so
     * anything out of range is reported as "unknown" rather than guessed.
     */
    private fun simSlotOf(intent: Intent): Int? {
        for (key in SIM_SLOT_EXTRAS) {
            val value = intent.getIntExtra(key, -1)
            if (value in 0..3) return value
        }
        return null
    }

    private companion object {
        const val TAG = "SmsReceiver"
        val SIM_SLOT_EXTRAS = arrayOf("slot", "simId", "simSlot", "slot_id", "slotId")
    }
}
