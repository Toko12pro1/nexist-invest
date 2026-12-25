package app.nexisinvest.forwarder

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MessageQueueTest {

    /** Stands in for the file on disk. Keeping the text lets a test simulate process death. */
    private class InMemoryStorage(private var content: String = "") : QueueStorage {
        override fun read(): String = content
        override fun write(text: String) {
            content = text
        }

        fun snapshot(): String = content
    }

    private fun message(
        id: String,
        body: String = "receipt $id",
        receivedAtMs: Long = 1_700_000_000_000L,
        simSlot: Int? = null
    ) = PendingMessage(
        id = id,
        sender = Samples.MTN_SENDER,
        body = body,
        receivedAtMs = receivedAtMs,
        simSlot = simSlot
    )

    @Test
    fun `messages come back in the order they were enqueued`() = runBlocking {
        val queue = MessageQueue(InMemoryStorage())
        queue.enqueue(message("a"))
        queue.enqueue(message("b"))
        queue.enqueue(message("c"))

        assertEquals(listOf("a", "b", "c"), queue.all().map { it.id })
    }

    @Test
    fun `the queue survives process death`() = runBlocking {
        val storage = InMemoryStorage()
        val before = MessageQueue(storage)
        val original = message(
            id = "orange-1",
            body = Samples.ORANGE_MONEY,
            receivedAtMs = 1_766_268_266_123L,
            simSlot = 1
        )
        before.enqueue(original)
        before.enqueue(message("mtn-1", Samples.MTN_MOMO))

        // Nothing in memory is reused: a brand new queue reads the same bytes back.
        val after = MessageQueue(InMemoryStorage(storage.snapshot()))
        val restored = after.all()

        assertEquals(2, restored.size)
        assertEquals(original, restored[0])
        assertEquals(Samples.MTN_MOMO, restored[1].body)
        assertEquals("mtn-1", restored[1].id)
    }

    @Test
    fun `bodies with tabs newlines backslashes and quotes round trip`() = runBlocking {
        val nasty = "line one\nline\ttwo\\three \"quoted\" Cassés\r\nend"
        val storage = InMemoryStorage()
        MessageQueue(storage).enqueue(message("nasty", nasty))

        // One record is always exactly one line, whatever the SMS contained.
        assertFalse(storage.snapshot().contains('\n'))
        assertEquals(nasty, MessageQueue(InMemoryStorage(storage.snapshot())).all()[0].body)
    }

    @Test
    fun `enqueue ignores an id that is already queued`() = runBlocking {
        val queue = MessageQueue(InMemoryStorage())
        assertEquals(1, queue.enqueue(message("a")))
        assertEquals(1, queue.enqueue(message("a")))
        assertEquals(2, queue.enqueue(message("b")))
    }

    @Test
    fun `remove takes out only the named message`() = runBlocking {
        val queue = MessageQueue(InMemoryStorage())
        queue.enqueue(message("a"))
        queue.enqueue(message("b"))
        queue.enqueue(message("c"))

        assertTrue(queue.remove("b"))
        assertEquals(listOf("a", "c"), queue.all().map { it.id })
        assertFalse(queue.remove("b"))
        assertEquals(2, queue.size())
    }

    @Test
    fun `recordAttempt counts failures and keeps the position`() = runBlocking {
        val storage = InMemoryStorage()
        val queue = MessageQueue(storage)
        queue.enqueue(message("a"))
        queue.enqueue(message("b"))

        queue.recordAttempt("a", "HTTP 503: upstream down")
        queue.recordAttempt("a", "HTTP 503: upstream down")

        val reloaded = MessageQueue(InMemoryStorage(storage.snapshot())).all()
        assertEquals(listOf("a", "b"), reloaded.map { it.id })
        assertEquals(2, reloaded[0].attempts)
        assertEquals("HTTP 503: upstream down", reloaded[0].lastError)
        assertEquals(0, reloaded[1].attempts)
        assertNull(reloaded[1].lastError)
    }

    @Test
    fun `a retryable failure holds the head of the queue so delivery stays in order`() =
        runBlocking {
            val queue = MessageQueue(InMemoryStorage())
            queue.enqueue(message("first"))
            queue.enqueue(message("second"))
            queue.enqueue(message("third"))

            val delivered = mutableListOf<String>()
            // The server rejects everything on the first two passes, exactly as ForwardWorker
            // sees it: stop at the first retryable failure, do not skip ahead.
            var pass = 0
            while (queue.size() > 0 && pass < 10) {
                pass++
                val serverIsUp = pass > 2
                for (pending in queue.all()) {
                    if (!serverIsUp) {
                        queue.recordAttempt(pending.id, "HTTP 502")
                        break
                    }
                    delivered.add(pending.id)
                    queue.remove(pending.id)
                }
            }

            assertEquals(listOf("first", "second", "third"), delivered)
            assertEquals(0, queue.size())
        }

    @Test
    fun `the queue is capped and keeps the newest messages`() = runBlocking {
        val queue = MessageQueue(InMemoryStorage())
        val total = MessageQueue.MAX_ITEMS + 5
        for (i in 0 until total) {
            queue.enqueue(message("m$i"))
        }

        val all = queue.all()
        assertEquals(MessageQueue.MAX_ITEMS, all.size)
        assertEquals("m5", all.first().id)
        assertEquals("m" + (total - 1), all.last().id)
    }

    @Test
    fun `corrupt and blank lines are skipped instead of crashing`() = runBlocking {
        val good = message("good").encode()
        val storage = InMemoryStorage("\nnot a record\n9\tfuture\tversion\n$good\n")
        assertEquals(listOf("good"), MessageQueue(storage).all().map { it.id })
    }

    @Test
    fun `clear empties the queue`() = runBlocking {
        val queue = MessageQueue(InMemoryStorage())
        queue.enqueue(message("a"))
        queue.clear()
        assertEquals(0, queue.size())
    }
}
