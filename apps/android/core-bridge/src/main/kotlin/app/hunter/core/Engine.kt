package app.hunter.core

import android.content.res.AssetManager
import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.function
import java.io.Closeable
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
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
 * Calcula fuera del hilo principal y nunca guarda nada.
 */
class Engine(private val assets: AssetManager) : Closeable {
    // Hilo propio con pila amplia: QuickJS usa la del hilo que lo llama.
    private val worker = Executors.newSingleThreadExecutor { Thread(null, it, "hunter-engine", 8L shl 20) }.asCoroutineDispatcher()
    private val turn = Mutex()
    private var js: QuickJs? = null
    private var argument = ""

    suspend fun call(operation: String, input: JsonElement = JsonNull, at: Moment = Moment.current()): JsonElement {
        val out = Json.parseToJsonElement(run("HunterCore.call(${quote(operation)}, __input(), { now: ${at.now}, today: ${quote(at.today)} }, __uuid)", input.toString())).jsonObject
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

    internal suspend fun load(asset: String) { run("${read(asset)}\n;'ok'") }

    private suspend fun start(): QuickJs {
        val engine = QuickJs.create(worker)
        try {
            engine.maxStackSize = 4L shl 20
            engine.function("__uuid") { UUID.randomUUID().toString() }
            engine.function("__input") { argument }
            engine.evaluate<String>("${read("hunter-core.js")}\n;'ok'")
        } catch (e: Throwable) { engine.close(); throw e }
        return engine
    }

    private fun read(asset: String) = assets.open(asset).bufferedReader().use { it.readText() }
    private fun quote(s: String) = Json.encodeToString(s)

    /** Solo cuando no queda ningún cálculo en marcha. */
    override fun close() { worker.executor.execute { js?.close(); js = null }; worker.close() }
}
