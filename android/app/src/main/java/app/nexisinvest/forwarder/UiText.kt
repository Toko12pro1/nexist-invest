package app.nexisinvest.forwarder

import android.content.Context

/** Turns the pure results ([Elapsed], [LinkCheck], [PairError]) into the owner's language. */
object UiText {

    /** "il y a 5 min", "à l’instant", … */
    fun ago(context: Context, thenMs: Long, nowMs: Long): String {
        val elapsed = Formatting.elapsed(nowMs - thenMs)
        val value = elapsed.value.toInt()
        return when (elapsed.unit) {
            ElapsedUnit.JUST_NOW -> context.getString(R.string.time_just_now)
            ElapsedUnit.MINUTES -> context.getString(R.string.time_minutes_ago, value)
            ElapsedUnit.HOURS -> context.getString(R.string.time_hours_ago, value)
            ElapsedUnit.DAYS -> context.resources.getQuantityString(R.plurals.time_days_ago, value, value)
        }
    }

    /** "12 min", "3 h", "2 jours" — for "depuis …". */
    fun duration(context: Context, durationMs: Long): String {
        val elapsed = Formatting.elapsed(durationMs)
        val value = elapsed.value.toInt()
        return when (elapsed.unit) {
            ElapsedUnit.JUST_NOW -> context.getString(R.string.duration_moment)
            ElapsedUnit.MINUTES -> context.getString(R.string.duration_minutes, value)
            ElapsedUnit.HOURS -> context.getString(R.string.duration_hours, value)
            ElapsedUnit.DAYS -> context.resources.getQuantityString(R.plurals.duration_days, value, value)
        }
    }

    fun linkCheck(context: Context, check: LinkCheck, result: HttpResult): String = when (check) {
        LinkCheck.OK -> context.getString(R.string.link_ok)
        LinkCheck.NO_INTERNET -> context.getString(R.string.link_no_internet)
        LinkCheck.SECRET_REJECTED -> context.getString(R.string.link_secret_rejected)
        LinkCheck.CLOCK_WRONG -> context.getString(R.string.link_clock_wrong)
        LinkCheck.BAD_ADDRESS -> context.getString(R.string.link_bad_address)
        LinkCheck.SERVER_ERROR -> context.getString(
            R.string.link_server_error,
            if (result.code > 0) "HTTP " + result.code else result.detail.take(60)
        )
    }

    fun pairError(context: Context, error: PairError): String = context.getString(
        when (error) {
            PairError.INVALID_CODE -> R.string.pair_error_invalid
            PairError.EXPIRED -> R.string.pair_error_expired
            PairError.USED -> R.string.pair_error_used
            PairError.RATE_LIMITED -> R.string.pair_error_rate_limited
            PairError.NOT_CONFIGURED -> R.string.pair_error_not_configured
            PairError.NO_INTERNET -> R.string.pair_error_no_internet
            PairError.BAD_ADDRESS -> R.string.pair_error_bad_address
            PairError.UNEXPECTED -> R.string.pair_error_unexpected
        }
    )
}
