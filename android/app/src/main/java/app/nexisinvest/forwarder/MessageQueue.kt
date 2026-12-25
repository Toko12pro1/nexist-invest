package app.nexisinvest.forwarder

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Where the queue lives. The real implementation writes a file in the app's private storage
 * (see FileQueueStorage); unit tests swap in an in-memory one.
 */
interface QueueStorage {
    fun read(): String
    fun write(text: String)
}

/**
 * A FIFO queue of payment SMS that survives process death.
 *
 * Every mutation re-reads storage, changes the list and writes it back, all inside a [Mutex], so
 * the SMS receiver and the WorkManager worker can never interleave and lose a message. Order is
 * preserved: the worker stops at the first message that needs a retry rather than skipping it.
 */
class MessageQueue(private val storage: QueueStorage) {

    private val mutex = Mutex()

    /** Adds a message (ignoring an id already present) and returns the new queue length. */
    suspend fun enqueue(message: PendingMessage): Int = mutex.withLock {
        val current = load().toMutableList()
        if (current.none { it.id == message.id }) {
            current.add(message)
        }
        val trimmed = if (current.size > MAX_ITEMS) current.takeLast(MAX_ITEMS) else current
        save(trimmed)
        trimmed.size
    }

    suspend fun all(): List<PendingMessage> = mutex.withLock { load() }

    suspend fun size(): Int = mutex.withLock { load().size }

    suspend fun remove(id: String): Boolean = mutex.withLock {
        val current = load()
        val remaining = current.filter { it.id != id }
        if (remaining.size == current.size) {
            false
        } else {
            save(remaining)
            true
        }
    }

    /** Records one failed delivery attempt without changing the message's position. */
    suspend fun recordAttempt(id: String, error: String?) = mutex.withLock {
        val updated = load().map { message ->
            if (message.id == id) {
                message.copy(attempts = message.attempts + 1, lastError = error)
            } else {
                message
            }
        }
        save(updated)
    }

    suspend fun clear() = mutex.withLock { save(emptyList()) }

    private fun load(): List<PendingMessage> =
        storage.read().split('\n').mapNotNull { PendingMessage.decode(it) }

    private fun save(items: List<PendingMessage>) {
        storage.write(items.joinToString("\n") { it.encode() })
    }

    companion object {
        /**
         * A hard cap so a permanently unreachable server cannot fill the phone's storage.
         * At that point the oldest messages are dropped; 500 receipts is far more than a day
         * of real traffic, and the heartbeat reports the backlog long before this is reached.
         */
        const val MAX_ITEMS = 500
    }
}
