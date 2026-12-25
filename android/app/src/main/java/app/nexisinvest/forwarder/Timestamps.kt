package app.nexisinvest.forwarder

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Short human-readable stamps for the status lines on the main screen. */
object Timestamps {

    private const val PATTERN = "dd/MM HH:mm:ss"

    // A new formatter per call: SimpleDateFormat is not thread safe and these are called from
    // both workers and the UI.
    fun now(): String = format(System.currentTimeMillis())

    fun format(epochMillis: Long): String =
        SimpleDateFormat(PATTERN, Locale.US).format(Date(epochMillis))
}
