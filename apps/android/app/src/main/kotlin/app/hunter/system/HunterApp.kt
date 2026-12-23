package app.hunter.system

import android.app.Application
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import app.hunter.core.Engine
import app.hunter.core.EngineException
import app.hunter.data.Hunter
import app.hunter.data.Lock
import app.hunter.data.HunterDatabase
import app.hunter.data.Package
import app.hunter.data.Store
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

class HunterApp : Application() {
    val hunter by lazy { Hunter(Engine(assets, Build.MODEL, packageManager.getPackageInfo(packageName, 0).versionName ?: "0"), Store(HunterDatabase.open(this))) }
    val rest by lazy { Rest(this) }
    val reminder by lazy { Reminder(this) }
    /** Con cada dato guardado se vuelve a calcular el próximo recordatorio. */
    val reminding by lazy { scope.launch { hunter.revision.collectLatest { delay(300); reminder.sync() } } }
    /** Dura tanto como el proceso: un toque se guarda aunque se salga de la pantalla justo después. */
    val scope = MainScope()
    /** La aplicación está a la vista: el fin del descanso no necesita notificación. */
    @Volatile var visible = false
}
val Context.app get() = applicationContext as HunterApp

/** Texto para el usuario. Lo que no está previsto queda en el registro del sistema. */
fun readable(e: Exception): String = when (e) {
    is EngineException, is Package.FileException -> e.message.orEmpty()
    else -> { Log.e("Hunter", "Error no previsto", e); "Algo ha fallado y no se ha guardado el último cambio. Inténtalo otra vez." }
}

/** Lo que comparten las pantallas y debe sobrevivir a girar el teléfono. */
class HunterModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HunterApp
    val hunter get() = app.hunter
    val rest get() = app.rest
    init { app.reminding }
    val messages = Channel<String>(Channel.BUFFERED)
    /** Avisos de la última sesión terminada: se enseñan en su resumen, no durante el entrenamiento. */
    var earned by mutableStateOf(emptyList<String>())
    /** Informe recién hecho al que pertenecen esos avisos. */
    var earnedBy = ""
    /** Cambia al volver a la aplicación: puede haber pasado la medianoche. */
    var resumed by mutableIntStateOf(0)

    fun say(text: String) { messages.trySend(text) }

    fun act(name: String, input: JsonObject = Engine.NOTHING, done: String? = null, quiet: Boolean = false, failed: () -> Unit = {}, then: (Hunter.Outcome) -> Unit = {}) = attempt(failed) {
        val out = hunter.act(name, input)
        done?.let(::say)
        if (!quiet && out.notices.isNotEmpty()) say(out.notices.joinToString(" · "))
        then(out)
    }
    private fun attempt(failed: () -> Unit = {}, block: suspend () -> Unit) = app.scope.launch {
        try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { say(readable(e)); failed() }
    }

    // ── Transferencia
    data class Received(val opened: Int = 0, val busy: Boolean = false, val error: String? = null, val done: List<String>? = null, val locked: Boolean = false, val answers: Map<String, String> = emptyMap()) {
        val input get() = buildJsonObject { putJsonObject("answers") { answers.forEach { (k, v) -> put(k, v) } } }
    }
    var received by mutableStateOf(Received())
    var sending by mutableStateOf(false)
    private var openings = 0
    /** Archivo protegido a la espera de su contraseña. */
    private var waiting: ByteArray? = null
    private val folder get() = File(app.cacheDir, "transferencia")
    /** Archivo ya creado, pendiente de guardar o compartir. */
    fun file(name: String) = File(folder, name)

    /** Reduce la foto elegida y la entrega como texto. */
    fun photo(from: Uri, then: (String) -> Unit) = attempt {
        val data = withContext(Dispatchers.IO) { try {
            val read = { app.contentResolver.openInputStream(from)!! }; val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }; read().use { BitmapFactory.decodeStream(it, null, size) }
            val big = maxOf(size.outWidth, size.outHeight); val full = read().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = (big / 1280).coerceAtLeast(1) }) }!!
            val turn = read().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }.let { when (it) { 3 -> 180f; 6 -> 90f; 8 -> 270f; else -> 0f } }; val k = minOf(1f, 640f / maxOf(full.width, full.height))
            val small = Bitmap.createBitmap(full, 0, 0, full.width, full.height, Matrix().apply { postScale(k, k); postRotate(turn) }, true)
            val white = Bitmap.createBitmap(small.width, small.height, Bitmap.Config.ARGB_8888).also { Canvas(it).apply { drawColor(-1); drawBitmap(small, 0f, 0f, null) } }
            "data:image/jpeg;base64," + Base64.encodeToString(java.io.ByteArrayOutputStream().also { white.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray(), Base64.NO_WRAP)
        } catch (e: Exception) { Log.e("Hunter", "Leer foto", e); null } }
        if (data == null) say("No se pudo leer la imagen.") else then(data)
    }

    fun export(kind: String, peerId: String? = null, secret: Pair<String, String>? = null, then: (String) -> Unit) {
        if (sending) return
        sending = true
        attempt({ sending = false }) {
            val (name, bytes) = hunter.export(buildJsonObject { put("kind", kind); peerId?.let { put("peerId", it) }; secret?.let { put("password", it.first); put("repeat", it.second) } })
            withContext(Dispatchers.IO) { folder.deleteRecursively(); folder.mkdirs(); file(name).writeBytes(bytes) }
            sending = false; then(name)
        }
    }
    fun save(name: String, to: Uri) = attempt {
        val ok = withContext(Dispatchers.IO) {
            try { app.contentResolver.openOutputStream(to, "wt")!!.use { out -> file(name).inputStream().use { it.copyTo(out) } }; true } catch (e: Exception) { Log.e("Hunter", "Guardar archivo", e); false }
        }
        if (!ok) return@attempt say("No se pudo guardar el archivo en ese lugar.")
        if ("respaldo" in name) hunter.act("backupSaved")
        say("Archivo guardado")
    }
    fun open(from: Uri) {
        received = Received(busy = true)
        app.scope.launch {
            received = try {
                val bytes = withContext(Dispatchers.IO) {
                    // Se corta al pasar del límite: así un archivo enorme no agota la memoria.
                    app.contentResolver.openInputStream(from)!!.use { input ->
                        val out = java.io.ByteArrayOutputStream(); val part = ByteArray(64 * 1024)
                        while (true) { val n = input.read(part); if (n < 0) break; out.write(part, 0, n); if (out.size() > Package.MAX_BYTES) break }
                        out.toByteArray()
                    }
                }
                waiting = bytes; hunter.openFile(bytes); waiting = null
                Received(opened = ++openings)
            } catch (_: Lock.NeedsPassword) { Received(locked = true)
            } catch (e: CancellationException) { throw e } catch (e: Exception) { Received(error = if (e is EngineException || e is Package.FileException) e.message else "No se pudo leer el archivo.") }
        }
    }
    fun unlock(password: String) {
        val bytes = waiting ?: return closeFile()
        received = Received(busy = true, locked = true)
        app.scope.launch { received = try { hunter.openFile(bytes, password); waiting = null; Received(opened = ++openings) } catch (e: CancellationException) { throw e } catch (e: Exception) { Received(locked = true, error = readable(e)) } }
    }
    fun answer(id: String, value: String) { received = received.copy(answers = received.answers + (id to value)) }
    fun closeFile() { waiting = null; received = Received(); act("close") }
    /** `merge` combina; `restore` sustituye todo por el respaldo abierto. */
    fun finishFile(action: String) {
        if (received.busy) return
        val now = received
        received = now.copy(busy = true, error = null)
        act(action, now.input, quiet = true, failed = { received = now }) { out ->
            received = Received(done = (out.result["lines"] as? kotlinx.serialization.json.JsonArray).orEmpty().map { it.jsonPrimitive.content })
        }
    }
    fun undo() = attempt { hunter.undo(); received = Received(); say("Datos anteriores recuperados") }
}
