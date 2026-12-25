package app.nexisinvest.forwarder

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File

/**
 * Process-wide singletons.
 *
 * The queue in particular MUST be a single instance: its mutex is what stops the SMS receiver
 * and the forwarding worker from writing the queue file at the same time.
 */
object Forwarder {

    private const val QUEUE_FILE_NAME = "pending_sms.log"

    /** For the short enqueue work the SMS receiver does inside goAsync(). */
    val ioScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile
    private var queueInstance: MessageQueue? = null

    @Volatile
    private var statusInstance: StatusStore? = null

    fun queue(context: Context): MessageQueue {
        val cached = queueInstance
        if (cached != null) return cached
        return synchronized(this) {
            queueInstance ?: MessageQueue(
                FileQueueStorage(File(context.applicationContext.filesDir, QUEUE_FILE_NAME))
            ).also { queueInstance = it }
        }
    }

    fun status(context: Context): StatusStore {
        val cached = statusInstance
        if (cached != null) return cached
        return synchronized(this) {
            statusInstance ?: StatusStore(context.applicationContext).also { statusInstance = it }
        }
    }
}
