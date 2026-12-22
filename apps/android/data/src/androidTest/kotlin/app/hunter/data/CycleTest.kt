package app.hunter.data

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.hunter.core.Engine
import app.hunter.core.Moment
import app.hunter.core.model.*
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.*
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Alta, plan, sesión y evaluación con el motor común y Room, en una base aparte. */
@RunWith(AndroidJUnit4::class)
class CycleTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var db: HunterDatabase
    private lateinit var store: Store
    private lateinit var engine: Engine
    private val day0 = Moment(1767603600000, "2026-01-05")

    @Before fun open() { context.deleteDatabase(NAME); reopen(); engine = Engine(context.assets) }
    @After fun close() { db.close(); engine.close(); context.deleteDatabase(NAME) }
    private fun reopen() { db = HunterDatabase.open(context, NAME); store = Store(db) }

    private suspend fun call(op: String, at: Moment = day0, more: JsonObjectBuilder.() -> Unit = {}) = engine.call(op, buildJsonObject { put("data", store.data()); more() }, at).jsonObject

    private suspend fun setup() {
        val input = Json.parseToJsonElement("""{"gymName":"Prueba","gear":["mancuernas","banco-ajustable","chest-press"],"profile":{"alias":"Prueba","age":30,"unit":"kg","experience":"principiante","trainingMonths":3,"structuredBefore":false,"goals":["hipertrofia"],"priorityMuscles":[],"trainingDays":[0,2,4],"sessionMinutes":60,"equipment":["mancuernas","banco","maquinas"],"limitations":{},"limitationNotes":"","avoidTags":[],"avoidExercises":[],"preferExercises":[]}}""")
        val made = engine.call("setup", input, day0).jsonObject
        store.save { put(Table.profile, made["profile"]); put(Table.gyms, made["gym"]); put(Table.settings, made["settings"]); put(Table.programs, made["proposal"]) }
    }

    @Test fun un_ciclo_completo_se_guarda_y_se_evalua() = runBlocking {
        setup()
        val proposal = store.watch(Table.programs).first().single()
        assertEquals(ProgramStatus.PROPUESTO, proposal.status)
        val approved = call("approve") { put("programId", proposal.id); put("startDate", "2026-01-05") }
        store.save { putAll(Table.programs, approved["programs"]) }
        val program = store.find(Table.programs, proposal.id)!!
        assertEquals(ProgramStatus.ACTIVO, program.status)

        for (slot in program.schedule) {
            val at = Moment(day0.now + java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.parse("2026-01-05"), java.time.LocalDate.parse(slot.date)) * 86_400_000, slot.date)
            val begun = call("begin", at) { put("programId", program.id); put("slotId", slot.id) }
            store.save { put(Table.sessions, begun["session"]) }
            // Edita la sesión con las clases generadas, como hará la pantalla de entrenamiento.
            val session = Json.decodeFromJsonElement(Session.serializer(), begun.getValue("session"))
            val done = session.copy(entries = session.entries.map { e -> e.copy(sets = e.sets.map { it.copy(weightKg = it.weightKg ?: 20.0, reps = e.target.repMax, rir = 2.0, done = true) }) })
            store.save { put(Table.sessions, done) }
            val end = call("finish", at.copy(now = at.now + 3_000_000)) { put("sessionId", session.id); put("notes", "") }
            store.save { put(Table.sessions, end["session"]); put(Table.programs, end["program"]) }
        }
        db.close(); reopen() // Lo guardado sobrevive a cerrar la aplicación.
        val sessions = store.watch(Table.sessions).first()
        assertEquals(program.schedule.size, sessions.size)
        assertTrue(sessions.all { it.status == SessionStatus.COMPLETADA })

        val after = Moment(day0.now + 35L * 86_400_000, "2026-02-09")
        val result = call("evaluate", after) { put("programId", program.id) }
        store.save { put(Table.reports, result["report"]); put(Table.programs, result["next"]) }
        val report = store.watch(Table.reports).first().single()
        assertEquals(program.schedule.size.toDouble(), report.completed, 0.0)
        assertTrue(report.analyses.isNotEmpty())
        val rewards = call("rewards", after)
        store.save { putAll(Table.xp, rewards["events"]); putAll(Table.achievements, rewards["achievements"]) }
        assertTrue(store.watch(Table.xp).first().sumOf { it.amount } > 0)
        assertGeneratedClassesKeepEverything()
    }

    @Test fun un_registro_incompleto_no_se_guarda() = runBlocking {
        setup()
        val before = store.data()
        assertThrows(SerializationException::class.java) { runBlocking { store.save { remove(Table.profile, "me"); put(Table.notes, buildJsonObject { put("id", "n"); put("text", "sin fecha") }) } } }
        assertEquals(before, store.data())
    }

    /** Leer con las clases Kotlin y volver a escribir no pierde ningún dato. */
    private suspend fun assertGeneratedClassesKeepEverything() {
        val data = store.data()
        for (k in listOf("profile", "programs", "sessions", "reports", "xp", "achievements", "settings", "gyms")) assertFalse(k, data.getValue(k).jsonArray.isEmpty())
        for (t in Table.all) for (r in data.getValue(t.key).jsonArray) assertEquals(t.key, plain(r), plain(again(t, r)))
    }

    private fun <T : Any> again(t: Table<T>, r: JsonElement) = Json.encodeToJsonElement(t.serializer, Json.decodeFromJsonElement(t.serializer, r))
    /** 12 y 12.0 son el mismo número. */
    private fun plain(e: JsonElement): JsonElement = when (e) {
        is JsonObject -> JsonObject(e.mapValues { plain(it.value) })
        is JsonArray -> JsonArray(e.map(::plain))
        is JsonPrimitive -> if (e.isString) e else e.doubleOrNull?.let(::JsonPrimitive) ?: e
    }
    private companion object { const val NAME = "prueba.db" }
}
