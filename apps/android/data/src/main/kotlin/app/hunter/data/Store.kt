package app.hunter.data

import app.hunter.core.model.*
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Tablas de datos. `key` es el nombre que usan el motor, la web y los archivos de transferencia. */
class Table<T : Any> private constructor(val key: String, val serializer: KSerializer<T>) {
    companion object {
        val profile = Table("profile", Profile.serializer())
        val programs = Table("programs", Program.serializer())
        val sessions = Table("sessions", Session.serializer())
        val reports = Table("reports", Report.serializer())
        val xp = Table("xp", XpEvent.serializer())
        val checks = Table("checks", MissionCheck.serializer())
        val achievements = Table("achievements", Achievement.serializer())
        val notes = Table("notes", Note.serializer())
        val goals = Table("goals", PersonalGoal.serializer())
        val customExercises = Table("customExercises", Exercise.serializer())
        val settings = Table("settings", Settings.serializer())
        val gyms = Table("gyms", Gym.serializer())
        val customGear = Table("customGear", Gear.serializer())
        val all: List<Table<*>> = listOf(profile, programs, sessions, reports, xp, checks, achievements, notes, goals, customExercises, settings, gyms, customGear)
    }
}

/** Única puerta a los datos. Solo acepta registros que cumplen el modelo común y guarda el texto exacto del motor. */
class Store(private val db: HunterDatabase) {
    /** Cambios que se guardan juntos. */
    class Changes {
        internal val rows = mutableListOf<RecordRow>()
        internal val removed = mutableListOf<RecordKey>()
        fun put(table: Table<*>, record: JsonElement?) { if (record != null && record !is JsonNull) rows += row(table, record.jsonObject) }
        fun putAll(table: Table<*>, records: JsonElement?) { (records as? JsonArray)?.forEach { put(table, it) } }
        fun <T : Any> put(table: Table<T>, record: T) = put(table, Json.encodeToJsonElement(table.serializer, record))
        fun remove(table: Table<*>, id: String) { removed += RecordKey(table.key, id) }
    }

    suspend fun save(block: Changes.() -> Unit) { val c = Changes().apply(block); db.records().apply(c.rows, c.removed) }

    /** Todos los datos con la forma que espera el motor. */
    suspend fun data(): JsonObject {
        val rows = db.records().all().groupBy { it.kind }
        return JsonObject(Table.all.associate { t -> t.key to JsonArray(rows[t.key].orEmpty().map { Json.parseToJsonElement(it.json) }) })
    }

    suspend fun <T : Any> find(table: Table<T>, id: String): T? = db.records().find(table.key, id)?.let { Json.decodeFromString(table.serializer, it.json) }
    fun <T : Any> watch(table: Table<T>): Flow<List<T>> = db.records().watch(table.key).map { rows -> rows.map { Json.decodeFromString(table.serializer, it.json) } }

    private companion object {
        fun row(table: Table<*>, o: JsonObject): RecordRow {
            Json.decodeFromJsonElement(table.serializer, o) // Falla si le falta algo o le sobra: no se guarda.
            fun text(key: String) = o[key]?.jsonPrimitive?.contentOrNull
            return RecordRow(table.key, requireNotNull(text("id")), text("date") ?: text("startDate"), text("programId"), text("status"), o.toString())
        }
    }
}
