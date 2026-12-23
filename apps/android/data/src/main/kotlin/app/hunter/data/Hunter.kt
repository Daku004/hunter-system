package app.hunter.data

import app.hunter.core.Engine
import app.hunter.core.Moment
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Une motor y base de datos. Las acciones se hacen de una en una y en orden; ninguna se da por hecha sin guardarla. */
class Hunter(private val engine: Engine, private val store: Store) {
    data class Outcome(val result: JsonObject, val notices: List<String>)

    private val turn = Mutex()
    private var ready = false
    private val _revision = MutableStateFlow(0)
    /** Cambia con cada dato guardado: las pantallas vuelven a pedir lo que muestran. */
    val revision = _revision.asStateFlow()

    suspend fun view(name: String, input: JsonElement = Engine.NOTHING, at: Moment = Moment.current()): JsonElement = turn.withLock { open(); engine.view(name, input, at) }

    suspend fun act(name: String, input: JsonElement = Engine.NOTHING, at: Moment = Moment.current()): Outcome = turn.withLock { withContext(NonCancellable) { open(); perform(name, input, at) } }

    /** Vuelve a la copia previa a la última importación. */
    suspend fun undo() = turn.withLock { withContext(NonCancellable) { open(); perform("undo", buildJsonObject { put("copy", store.find(Store.SAFETY, "ultima") ?: JsonNull) }, Moment.current()) } }

    /** Crea el archivo de transferencia y lo devuelve comprimido, con su nombre. Con `password`, también cifrado. */
    suspend fun export(input: JsonObject): Pair<String, ByteArray> = turn.withLock {
        withContext(NonCancellable) {
            open(); engine.files = mutableMapOf()
            try { val out = perform("export", input, Moment.current()); out.result.getValue("file").jsonPrimitive.content to Package.pack(engine.files).let { zip -> val key = input["password"] as? JsonPrimitive; if (key == null) zip else withContext(Dispatchers.Default) { Lock.lock(zip, key.content) } } } finally { engine.files = mutableMapOf() }
        }
    }

    /** Lee y valida un archivo. No cambia ningún dato. */
    suspend fun openFile(file: ByteArray, password: String? = null) = turn.withLock {
        withContext(NonCancellable) {
            open()
            val bytes = if (!Lock.isLocked(file)) file else { password ?: throw Lock.NeedsPassword(); withContext(Dispatchers.Default) { Lock.unlock(file, password) } }
            val json = Package.json(bytes)
            engine.files = if (json == null) Package.unpack(bytes).toMutableMap() else mutableMapOf()
            try { perform("open", if (json == null) Engine.NOTHING else buildJsonObject { put("json", JsonPrimitive(json)) }, Moment.current()) } finally { engine.files = mutableMapOf() }
        }
    }

    private suspend fun open() { if (!ready) { engine.load(store.all()); ready = true } }

    private suspend fun perform(name: String, input: JsonElement, at: Moment): Outcome {
        val out = engine.act(name, input, at)
        val changes = out.getValue("changes").jsonObject
        // Si no se puede guardar, el motor vuelve a lo que hay de verdad en la base de datos.
        if (changes.isNotEmpty()) try { store.apply(changes) } catch (e: Exception) { ready = false; throw e }
        if (changes.isNotEmpty()) _revision.value++
        return Outcome(out["result"] as? JsonObject ?: Engine.NOTHING, out.getValue("notices").jsonArray.map { it.jsonPrimitive.content })
    }
}
