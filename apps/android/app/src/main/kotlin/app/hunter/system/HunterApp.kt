package app.hunter.system

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import app.hunter.core.Engine
import app.hunter.core.EngineException
import app.hunter.data.Hunter
import app.hunter.data.HunterDatabase
import app.hunter.data.Package
import app.hunter.data.Store
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.channels.Channel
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
    val messages = Channel<String>(Channel.BUFFERED)
    /** Avisos de la última sesión terminada: se enseñan en su resumen, no durante el entrenamiento. */
    var earned by mutableStateOf(emptyList<String>())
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
    data class Received(val opened: Int = 0, val busy: Boolean = false, val error: String? = null, val done: List<String>? = null, val answers: Map<String, String> = emptyMap()) {
        val input get() = buildJsonObject { putJsonObject("answers") { answers.forEach { (k, v) -> put(k, v) } } }
    }
    var received by mutableStateOf(Received())
    var sending by mutableStateOf(false)
    private var openings = 0
    private val folder get() = File(app.cacheDir, "transferencia")
    /** Archivo ya creado, pendiente de guardar o compartir. */
    fun file(name: String) = File(folder, name)

    fun export(kind: String, peerId: String? = null, then: (String) -> Unit) {
        if (sending) return
        sending = true
        attempt({ sending = false }) {
            val (name, bytes) = hunter.export(buildJsonObject { put("kind", kind); peerId?.let { put("peerId", it) } })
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
                hunter.openFile(bytes)
                Received(opened = ++openings)
            } catch (e: CancellationException) { throw e } catch (e: Exception) { Received(error = if (e is EngineException || e is Package.FileException) e.message else "No se pudo leer el archivo.") }
        }
    }
    fun answer(id: String, value: String) { received = received.copy(answers = received.answers + (id to value)) }
    fun closeFile() { received = Received(); act("close") }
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
