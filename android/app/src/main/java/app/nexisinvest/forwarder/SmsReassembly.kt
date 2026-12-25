package app.nexisinvest.forwarder

/**
 * Multipart SMS reassembly.
 *
 * Mobile Money receipts are far longer than 160 characters, so the network splits them into
 * several PDUs. `Telephony.Sms.Intents.getMessagesFromIntent` hands them back in order; all we
 * must do is concatenate the bodies without reordering, trimming or inserting separators —
 * doing any of those would corrupt the text the server parses.
 *
 * Kept free of Android imports so it can be unit tested on the JVM.
 */
object SmsReassembly {

    /** Joins message parts in the order received, skipping parts the platform returned as null. */
    fun assemble(parts: List<String?>): String =
        parts.asSequence().filterNotNull().joinToString(separator = "")

    /** All parts of one message share a sender; take the first non-blank one. */
    fun firstSender(senders: List<String?>): String? =
        senders.firstOrNull { !it.isNullOrBlank() }?.trim()
}
