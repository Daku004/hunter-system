package app.hunter.data

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** Comprime y descomprime archivos .hunter. Qué contienen y si son válidos lo decide el motor. */
object Package {
    const val MAX_FILES = 3000
    const val MAX_BYTES = 200_000_000L
    private const val DAMAGED = "El archivo está dañado o incompleto. No se ha cambiado nada."
    private const val BIG = "El archivo es demasiado grande."
    class FileException(message: String) : Exception(message)

    fun pack(files: Map<String, ByteArray>): ByteArray = ByteArrayOutputStream().also { out ->
        ZipOutputStream(out).use { zip ->
            for ((name, bytes) in files) {
                // Las fotos ya vienen comprimidas.
                zip.setLevel(if (name.startsWith("media/")) 0 else 6)
                zip.putNextEntry(ZipEntry(name)); zip.write(bytes); zip.closeEntry()
            }
        }
    }.toByteArray()

    /** Texto de un respaldo .json, o null si es un .hunter. */
    fun json(bytes: ByteArray): String? = when {
        bytes.size > MAX_BYTES -> throw FileException(BIG)
        bytes.size > 1 && bytes[0] == 'P'.code.toByte() && bytes[1] == 'K'.code.toByte() -> null
        bytes.isNotEmpty() && bytes[0] == '{'.code.toByte() -> bytes.toString(Charsets.UTF_8)
        else -> throw FileException("El archivo no es de HUNTER SYSTEM.")
    }

    /** Cuenta lo que sale de verdad, no lo que el archivo declara. */
    fun unpack(bytes: ByteArray, limit: Long = MAX_BYTES): Map<String, ByteArray> {
        val out = LinkedHashMap<String, ByteArray>()
        var total = 0L
        val buffer = ByteArray(64 * 1024)
        try {
            ZipInputStream(ByteArrayInputStream(bytes)).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    if (out.size >= MAX_FILES) throw FileException(BIG)
                    if (entry.isDirectory || entry.name in out) throw FileException(DAMAGED)
                    val data = ByteArrayOutputStream()
                    while (true) {
                        val n = zip.read(buffer)
                        if (n < 0) break
                        total += n
                        if (total > limit) throw FileException(BIG)
                        data.write(buffer, 0, n)
                    }
                    out[entry.name] = data.toByteArray()
                }
            }
        } catch (e: FileException) { throw e } catch (e: Exception) { throw FileException(DAMAGED) }
        if (out.isEmpty()) throw FileException(DAMAGED)
        return out
    }
}
