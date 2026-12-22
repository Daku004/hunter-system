package app.hunter.core

import android.content.res.AssetManager
import android.system.Os
import java.security.MessageDigest
import kotlin.time.measureTimedValue
import kotlinx.serialization.json.Json

/**
 * Comprueba en el propio teléfono que el motor da los resultados de referencia de la web y mide cuánto tarda.
 * Usa datos de prueba y no toca los del usuario. Solo existe en la versión de desarrollo.
 */
class SelfCheck(private val assets: AssetManager) {
    data class Result(val cases: Int, val different: List<String>, val startMs: Long, val casesMs: Long, val transferMs: Map<Int, Long>)

    val available get() = assets.list("")?.contains("hunter-check.js") == true

    suspend fun run(cycles: List<Int> = listOf(1, 13)): Result {
        val zone = Os.getenv("TZ")
        Os.setenv("TZ", "UTC", true) // Los casos de referencia se generaron en UTC.
        try {
            Engine(assets).use { engine ->
                val start = measureTimedValue { engine.call("info") }
                engine.load("hunter-check.js")
                val cases = measureTimedValue { Json.decodeFromString<Map<String, String>>(engine.run("JSON.stringify(HunterCheck.runCases())")) }
                val golden = Json.decodeFromString<Map<String, String>>(assets.open("engine.json").bufferedReader().use { it.readText() })
                val got = cases.value.mapValues { hash(it.value) }
                val transfer = cycles.associate { n -> n * 12 to measureTimedValue { engine.run("HunterCheck.runTransfer($n)") }.duration.inWholeMilliseconds }
                return Result(golden.size, (golden.keys + got.keys).filter { golden[it] != got[it] }, start.duration.inWholeMilliseconds, cases.duration.inWholeMilliseconds, transfer)
            }
        } finally { if (zone == null) Os.unsetenv("TZ") else Os.setenv("TZ", zone, true) }
    }

    private fun hash(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(24)
}
