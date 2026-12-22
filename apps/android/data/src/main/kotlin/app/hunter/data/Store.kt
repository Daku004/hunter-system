package app.hunter.data

import app.hunter.core.model.*
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Única puerta a la base de datos. Guarda el texto exacto que indica el motor y rechaza lo que no cumple el modelo común. */
class Store(private val db: HunterDatabase) {
    /** Aplica `{ clear, remove, put }` tal como lo devuelve una acción. */
    suspend fun apply(changes: JsonObject) = db.records().apply(
        changes["clear"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(),
        changes["remove"]?.jsonObject?.flatMap { (kind, ids) -> ids.jsonArray.map { RecordKey(kind, it.jsonPrimitive.content) } }.orEmpty(),
        changes["put"]?.jsonObject?.flatMap { (kind, list) -> list.jsonArray.flatMap { rows(kind, it.jsonObject) } }.orEmpty(),
    )

    /** Todos los datos con la forma que espera el motor, salvo la copia de seguridad previa. */
    suspend fun all(): JsonObject = JsonObject(
        db.records().all(listOf(SAFETY)).groupBy { it.kind }.mapValues { (_, rows) -> JsonArray(rows.groupBy { it.id }.values.map(::join)) },
    )

    suspend fun find(kind: String, id: String): JsonElement? = db.records().find(kind, id).takeIf { it.isNotEmpty() }?.let(::join)

    companion object {
        const val SAFETY = "safety"
        private const val PART = 400_000
        /** Tablas que viajan entre equipos. Las demás son propias de este teléfono y solo las usa el motor. */
        val SHARED: Map<String, KSerializer<*>> = mapOf(
            "profile" to Profile.serializer(), "programs" to Program.serializer(), "sessions" to Session.serializer(), "reports" to Report.serializer(), "xp" to XpEvent.serializer(),
            "checks" to MissionCheck.serializer(), "achievements" to Achievement.serializer(), "notes" to Note.serializer(), "goals" to PersonalGoal.serializer(),
            "customExercises" to Exercise.serializer(), "settings" to Settings.serializer(), "gyms" to Gym.serializer(), "customGear" to Gear.serializer(),
        )

        private fun join(rows: List<RecordRow>) = Json.parseToJsonElement(rows.sortedBy { it.part }.joinToString("") { it.json })
        /** Nunca corta un emoji por la mitad: guardado por separado se perdería. */
        private fun cut(s: String): List<String> {
            val out = mutableListOf<String>()
            var from = 0
            while (from < s.length) {
                var to = minOf(from + PART, s.length)
                if (to < s.length && s[to - 1].isHighSurrogate()) to--
                out += s.substring(from, to); from = to
            }
            return out
        }
        private fun rows(kind: String, o: JsonObject): List<RecordRow> {
            SHARED[kind]?.let { Json.decodeFromJsonElement(it, o) } // Falla si falta o sobra algo: no se guarda.
            fun text(key: String) = (o[key] as? JsonPrimitive)?.contentOrNull
            val id = requireNotNull(text("id"))
            return cut(o.toString()).mapIndexed { i, part -> RecordRow(kind, id, i, text("date") ?: text("startDate"), text("programId"), text("status"), part) }
        }
    }
}
