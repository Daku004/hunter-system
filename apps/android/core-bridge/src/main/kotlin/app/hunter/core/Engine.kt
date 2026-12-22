package app.hunter.core

import android.content.res.AssetManager
import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.function
import java.io.Closeable
import java.security.MessageDigest
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Aviso previsto del motor, escrito para mostrarse tal cual. */
class EngineException(message: String) : Exception(message)

/** Hora y día que recibe el motor. */
data class Moment(val now: Long, val today: String) {
    companion object { fun current() = Moment(System.currentTimeMillis(), LocalDate.now().toString()) }
}

/**
 * Motor común de HUNTER SYSTEM, el mismo que usa la web, ejecutado en QuickJS.
 * Tiene en memoria los datos abiertos con `load`, pero nunca los guarda: `act` devuelve qué hay que escribir.
 */
@OptIn(ExperimentalUnsignedTypes::class)
class Engine(private val assets: AssetManager, private val device: String = "Android", private val version: String = "dev") : Closeable {
    // Hilo propio con pila amplia: QuickJS usa la del hilo que lo llama.
    private val worker = Executors.newSingleThreadExecutor { Thread(null, it, "hunter-engine", 8L shl 20) }.asCoroutineDispatcher()
    private val turn = Mutex()
    private var js: QuickJs? = null
    private var argument = ""

    /** Archivos que el motor lee al abrir una transferencia o deja al crearla. */
    @Volatile var files: MutableMap<String, ByteArray> = mutableMapOf()

    suspend fun info(): JsonObject = call("info", "", NOTHING, Moment.current()).jsonObject
    suspend fun load(data: JsonObject) { call("load", "", data, Moment.current()) }
    suspend fun view(name: String, input: JsonElement = NOTHING, at: Moment = Moment.current()): JsonElement = call("view", name, input, at)
    suspend fun act(name: String, input: JsonElement = NOTHING, at: Moment = Moment.current()): JsonObject = call("act", name, input, at).jsonObject

    private suspend fun call(op: String, name: String, input: JsonElement, at: Moment): JsonElement {
        val out = Json.parseToJsonElement(run("HunterCore.call(${quote(op)}, ${quote(name)}, __input(), { now: ${at.now}, today: ${quote(at.today)} }, __os)", input.toString())).jsonObject
        out["error"]?.let { throw EngineException(it.jsonPrimitive.content) }
        return out.getValue("ok")
    }

    /** Ejecuta código propio de la aplicación que devuelve texto. `input` llega como dato, nunca como código. */
    internal suspend fun run(code: String, input: String = ""): String = turn.withLock {
        withContext(worker) {
            val engine = js ?: start().also { js = it }
            argument = input
            try { engine.evaluate<String>(code) } finally { argument = "" }
        }
    }

    internal suspend fun script(asset: String) { run("${read(asset)}\n;'ok'") }

    private suspend fun start(): QuickJs {
        val engine = QuickJs.create(worker)
        try {
            engine.maxStackSize = 4L shl 20
            engine.function("__uuid") { UUID.randomUUID().toString() }
            engine.function("__input") { argument }
            engine.function("__names") { files.keys.toList() }
            engine.function("__get") { a -> files.getValue(a[0] as String).asUByteArray() }
            engine.function("__put") { a -> files[a[0] as String] = (a[1] as UByteArray).toByteArray() }
            engine.function("__sha") { a -> sha256((a[0] as UByteArray).toByteArray()) }
            engine.evaluate<String>(
                "${read("hunter-core.js")}\n;globalThis.__os = { uuid: __uuid, name: 'android', device: ${quote(device)}, version: ${quote(version)}, sha256: b => __sha(b), files: { names: () => __names(), get: p => __get(p), put: (p, b) => { __put(p, b) } } }; 'ok'",
            )
        } catch (e: Throwable) { engine.close(); throw e }
        return engine
    }

    private fun read(asset: String) = assets.open(asset).bufferedReader().use { it.readText() }
    private fun quote(s: String) = Json.encodeToString(s)

    /** Solo cuando no queda ningún cálculo en marcha. */
    override fun close() { worker.executor.execute { js?.close(); js = null }; worker.close() }

    companion object {
        val NOTHING = JsonObject(emptyMap())
        internal fun sha256(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
    }
}
