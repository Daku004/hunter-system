package app.hunter.data

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.hunter.core.Engine
import app.hunter.core.EngineException
import app.hunter.core.Moment
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.*
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Alta, sesiones y transferencia con el motor, Room y el ZIP de verdad, en bases aparte. */
@RunWith(AndroidJUnit4::class)
class CycleTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext

    /** Un teléfono con su base de datos y su motor. */
    private inner class Phone(val name: String) {
        lateinit var db: HunterDatabase
        lateinit var store: Store
        lateinit var engine: Engine
        lateinit var hunter: Hunter
        var at = day("2026-01-05")
        init { context.deleteDatabase(name); start() }
        fun start() { db = HunterDatabase.open(context, name); store = Store(db); engine = Engine(context.assets, name); hunter = Hunter(engine, store) }
        fun stop() { db.close(); engine.close() }
        /** Android cierra la aplicación y se vuelve a abrir. */
        fun restart() { stop(); start() }
        suspend fun view(n: String, i: JsonObjectBuilder.() -> Unit = {}) = hunter.view(n, buildJsonObject(i), at)
        suspend fun act(n: String, i: JsonObjectBuilder.() -> Unit = {}) = hunter.act(n, buildJsonObject(i), at)
        suspend fun sessions() = store.all()["sessions"]?.jsonArray.orEmpty()

        suspend fun signUp() {
            hunter.act("setup", Json.parseToJsonElement("""{"gymName":"Prueba","gear":["mancuernas","banco-ajustable","chest-press"],"profile":{"alias":"Prueba","age":30,"unit":"kg","experience":"principiante","trainingMonths":3,"structuredBefore":false,"goals":["hipertrofia"],"priorityMuscles":[],"trainingDays":[0,2,4],"sessionMinutes":60,"equipment":[],"limitations":{},"limitationNotes":"","avoidTags":[],"avoidExercises":[],"preferExercises":[]}}"""), at)
            val p = view("proposal").jsonObject
            act("approve") { put("programId", p.getValue("id")); put("startDate", p.getValue("start")) }
        }
        suspend fun begin(): String { val next = view("home").jsonObject.getValue("next").jsonObject; return hunter.act("begin", next, at).result.text("sessionId") }
        /** Completa la sesión que toca, serie a serie. */
        suspend fun train(): String {
            val id = begin()
            fun JsonObjectBuilder.on(e: JsonObject) { put("sessionId", id); put("entryId", e.getValue("id")); put("set", e.getValue("current")) }
            suspend fun entries() = view("session") { put("sessionId", id) }.jsonObject.getValue("entries").jsonArray.map { it.jsonObject }
            for (i in entries().indices) while (true) {
                val e = entries()[i]
                if (e.getValue("allDone").jsonPrimitive.boolean) break
                if (e["weight"] is JsonObject) act("set") { on(e); put("weight", 20) }
                act("complete") { on(e) }
            }
            act("finish") { put("sessionId", id); put("notes", "") }
            return id
        }
    }

    private val phones = mutableListOf<Phone>()
    private fun phone(name: String) = Phone(name).also { phones += it }
    @Before fun clean() { listOf("a.db", "b.db").forEach(context::deleteDatabase) }
    @After fun close() { phones.forEach { it.stop(); context.deleteDatabase(it.name) } }

    @Test fun la_sesion_sobrevive_a_cerrar_la_aplicacion() = runBlocking {
        val p = phone("a.db"); p.signUp()
        val id = p.begin()
        val before = p.view("session") { put("sessionId", id) }
        val e = before.jsonObject.getValue("entries").jsonArray[0].jsonObject
        p.act("set") { put("sessionId", id); put("entryId", e.getValue("id")); put("set", 0); put("weight", 22.5); put("reps", 9) }
        p.act("complete") { put("sessionId", id); put("entryId", e.getValue("id")); put("set", 0) }
        val saved = p.view("session") { put("sessionId", id) }
        p.restart()
        assertEquals(id, p.view("boot").jsonObject.text("sessionId"))
        assertEquals(saved, p.view("session") { put("sessionId", id) })
        assertTrue("22,5 kg × 9" in saved.toString())
        generatedClassesKeepEverything(p)
    }

    @Test fun lo_entrenado_viaja_en_un_archivo_y_se_puede_deshacer() = runBlocking {
        val a = phone("a.db"); a.signUp(); a.train()
        a.at = day("2026-01-07"); a.train()
        val (name, bytes) = a.hunter.export(buildJsonObject { put("kind", "transferencia") })
        assertTrue(name.endsWith(".hunter"))
        val b = phone("b.db")
        b.hunter.openFile(bytes)
        assertEquals("true", b.view("preview") { putJsonObject("answers") {} }.jsonObject.text("fresh"))
        b.act("merge") { putJsonObject("answers") {} }
        b.restart()
        assertEquals(a.sessions().map { it.jsonObject.text("id") }.sorted(), b.sessions().map { it.jsonObject.text("id") }.sorted())
        // De vuelta, solo lo nuevo.
        b.at = day("2026-01-09"); val third = b.train()
        val peer = b.view("transfer").jsonObject.getValue("peers").jsonArray[0].jsonObject.text("id")
        a.hunter.openFile(b.hunter.export(buildJsonObject { put("kind", "incremental"); put("peerId", peer) }).second)
        a.act("merge") { putJsonObject("answers") {} }
        assertTrue(a.sessions().any { it.jsonObject.text("id") == third })
        a.hunter.undo(); a.restart()
        assertEquals(2, a.sessions().size)
        assertNull(a.store.find(Store.SAFETY, "ultima"))
    }

    @Test fun un_ciclo_entero_se_evalua_y_empieza_otro_sin_la_web() = runBlocking {
        val p = phone("a.db"); p.signUp()
        val plan = p.view("plan").jsonObject.text("id")
        val dates = p.store.all().getValue("programs").jsonArray.map { it.jsonObject }.first { it.text("id") == plan }.getValue("schedule").jsonArray.map { it.jsonObject.text("date") }.sorted()
        dates.forEach { p.at = day(it); p.train() }
        assertEquals("finished", p.view("home").jsonObject.getValue("next").jsonObject.text("kind"))
        val report = p.act("evaluate") { put("programId", plan) }.result.text("reportId")
        p.restart()
        assertTrue(p.view("report") { put("reportId", report) }.jsonObject.getValue("analyses").jsonArray.isNotEmpty())
        val next = p.view("proposal").jsonObject
        p.act("approve") { put("programId", next.getValue("id")); put("startDate", next.getValue("start")) }
        assertNotEquals(plan, p.view("plan").jsonObject.text("id"))
        assertEquals(dates.size, p.sessions().size)
        // Lo que viaja a la web incluye el informe y los dos planes.
        val b = phone("b.db"); b.at = p.at
        b.hunter.openFile(p.hunter.export(buildJsonObject { put("kind", "transferencia") }).second); b.act("merge") { putJsonObject("answers") {} }
        for (t in listOf("programs", "sessions", "reports")) assertEquals(t, p.store.all().getValue(t).jsonArray.toSet().map(::plain).toSet(), b.store.all().getValue(t).jsonArray.map(::plain).toSet())
        generatedClassesKeepEverything(p)
    }

    @Test fun un_archivo_danado_no_cambia_nada() = runBlocking {
        val p = phone("a.db"); p.signUp()
        val bytes = p.hunter.export(buildJsonObject { put("kind", "respaldo") }).second
        val before = p.store.all()
        for (bad in listOf(bytes.copyOf(bytes.size / 2), ByteArray(0), "hola".toByteArray(), "{\"app\":1}".toByteArray(), Package.pack(Package.unpack(bytes) - "data/sync.json"), Package.pack(mapOf("../x" to ByteArray(3))))) {
            try { p.hunter.openFile(bad); fail("Se aceptó un archivo dañado") } catch (e: Exception) { assertTrue("$e", e is EngineException || e is Package.FileException) }
        }
        assertThrows(Package.FileException::class.java) { Package.unpack(Package.pack(mapOf("data/x.json" to ByteArray(5000))), limit = 1000) }
        assertEquals(before, p.store.all())
    }

    @Test fun un_archivo_con_contrasena_solo_se_abre_con_ella() = runBlocking {
        val p = phone("a.db"); p.signUp(); p.train()
        fun ask(kind: String, password: String, repeat: String = password) = buildJsonObject { put("kind", kind); put("password", password); put("repeat", repeat) }
        for ((a, b) in listOf("corta" to "corta", "una clave larga" to "otra clave larga")) try { p.hunter.export(ask("transferencia", a, b)); fail("Se aceptó «$a»") } catch (_: EngineException) { }
        val key = "Contraseña ñandú 🔒"; val (_, file) = p.hunter.export(ask("transferencia", key))
        assertTrue(Lock.isLocked(file)); assertFalse(String(file, Charsets.ISO_8859_1).contains("manifest.json"))
        val q = phone("b.db"); val before = q.store.all()
        try { q.hunter.openFile(file); fail("Se abrió sin contraseña") } catch (_: Lock.NeedsPassword) { }
        for ((bytes, k) in listOf(file to "otra", file to "", file.copyOf(file.size - 1) to key, file.copyOf(30) to key, file.clone().also { it[8] = 0x7f } to key, file.clone().also { it[20] = (it[20] + 1).toByte() } to key))
            try { q.hunter.openFile(bytes, k); fail("Se abrió un archivo que no debía") } catch (_: Package.FileException) { }
        assertEquals(before, q.store.all())
        // La ñ escrita con dos caracteres es la misma contraseña.
        q.hunter.openFile(file, java.text.Normalizer.normalize(key, java.text.Normalizer.Form.NFD)); q.act("merge") { putJsonObject("answers") {} }
        assertEquals(1, q.sessions().size)
    }

    @Test fun abre_lo_que_cifra_la_web() {
        val v = Json.parseToJsonElement(InstrumentationRegistry.getInstrumentation().context.assets.open("lock.json").bufferedReader().use { it.readText() }).jsonObject
        val bytes = java.util.Base64.getDecoder().decode(v.text("file"))
        assertEquals(v.text("text"), String(Lock.unlock(bytes, v.text("password")), Charsets.UTF_8))
    }

    @Test fun los_registros_grandes_y_los_invalidos() = runBlocking {
        val p = phone("a.db"); p.signUp()
        val long = "💪á".repeat(1_500_000)
        p.store.apply(buildJsonObject { putJsonObject("put") { putJsonArray("prueba") { addJsonObject { put("id", "x"); put("text", long) } } } })
        assertEquals(long, p.store.all().getValue("prueba").jsonArray[0].jsonObject.text("text"))
        p.store.apply(buildJsonObject { putJsonArray("clear") { add("prueba") } })
        val before = p.store.all()
        assertThrows(SerializationException::class.java) { runBlocking { p.store.apply(buildJsonObject { putJsonArray("clear") { add("profile") }; putJsonObject("put") { putJsonArray("notes") { addJsonObject { put("id", "n") } } } }) } }
        assertEquals(before, p.store.all())
    }

    @Test fun cada_toque_responde_a_tiempo_con_un_ano_de_historial() = runBlocking {
        val p = phone("a.db"); p.signUp(); p.train()
        val base = p.store.all()
        val one = base.getValue("sessions").jsonArray[0].jsonObject
        val year = JsonArray(List(156) { n -> JsonObject(one + mapOf("id" to JsonPrimitive("s-$n"), "scheduledId" to JsonPrimitive("v-$n"), "date" to JsonPrimitive(LocalDate.parse("2025-01-01").plusDays(2L * n).toString()))) })
        p.store.apply(buildJsonObject { putJsonObject("put") { put("sessions", year) } })
        p.restart(); p.at = day("2026-01-07")
        val load = measureTimeMillis { p.view("boot") }
        val id = p.begin()
        val entry = p.view("session") { put("sessionId", id) }.jsonObject.getValue("entries").jsonArray[0].jsonObject.getValue("id")
        val taps = List(10) { n -> measureTimeMillis { p.act("set") { put("sessionId", id); put("entryId", entry); put("set", 0); put("reps", n + 1) }; p.view("session") { put("sessionId", id) } } }.sorted()
        val home = measureTimeMillis { p.view("home") }
        println("HUNTER_TIEMPOS abrir=$load toque=${taps[5]} peor=${taps.last()} inicio=$home")
        assertTrue("Cada toque tarda ${taps[5]} ms", taps[5] < 400)
    }

    /** Leer con las clases Kotlin y volver a escribir no pierde ningún dato. */
    private suspend fun generatedClassesKeepEverything(p: Phone) {
        val all = p.store.all()
        for ((kind, serializer) in Store.SHARED) for (r in all[kind]?.jsonArray.orEmpty()) assertEquals(kind, plain(r), plain(again(serializer, r)))
    }
    private fun <T> again(s: KSerializer<T>, r: JsonElement) = Json.encodeToJsonElement(s, Json.decodeFromJsonElement(s, r))
    /** 12 y 12.0 son el mismo número. */
    private fun plain(e: JsonElement): JsonElement = when (e) {
        is JsonObject -> JsonObject(e.mapValues { plain(it.value) })
        is JsonArray -> JsonArray(e.map(::plain))
        is JsonPrimitive -> if (e.isString) e else e.doubleOrNull?.let(::JsonPrimitive) ?: e
    }
    private companion object {
        fun day(iso: String) = Moment(LocalDate.parse(iso).atTime(9, 0).toInstant(ZoneOffset.UTC).toEpochMilli(), iso)
        fun JsonObject.text(k: String) = getValue(k).jsonPrimitive.content
    }
}
