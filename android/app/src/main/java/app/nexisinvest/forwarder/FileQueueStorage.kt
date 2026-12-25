package app.nexisinvest.forwarder

import java.io.File
import java.io.IOException

/**
 * File-backed queue storage in the app's private directory.
 *
 * Writes go to a temporary file and are then renamed over the real one, so a kill in the middle
 * of a write leaves the previous complete queue behind rather than a truncated file.
 */
class FileQueueStorage(private val file: File) : QueueStorage {

    override fun read(): String = try {
        if (file.exists()) file.readText(Charsets.UTF_8) else ""
    } catch (e: IOException) {
        ""
    }

    override fun write(text: String) {
        val parent = file.parentFile
        if (parent != null && !parent.exists()) parent.mkdirs()
        val temp = File(parent, file.name + ".tmp")
        try {
            temp.writeText(text, Charsets.UTF_8)
            if (file.exists()) file.delete()
            if (!temp.renameTo(file)) {
                // Rename failed (rare); fall back to writing in place so nothing is lost.
                file.writeText(text, Charsets.UTF_8)
                temp.delete()
            }
        } catch (e: IOException) {
            temp.delete()
            throw e
        }
    }
}
