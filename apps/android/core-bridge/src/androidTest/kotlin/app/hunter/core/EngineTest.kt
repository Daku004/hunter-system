package app.hunter.core

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class EngineTest {
    private val assets = InstrumentationRegistry.getInstrumentation().targetContext.assets

    @Test fun da_los_mismos_resultados_que_la_web() = runBlocking {
        val r = SelfCheck(assets).run()
        println("HUNTER_TIEMPOS $r")
        assertTrue(r.cases > 150)
        assertEquals(emptyList<String>(), r.different)
    }

    @Test fun los_avisos_del_motor_llegan_en_texto() {
        Engine(assets).use { engine ->
            val e = assertThrows(EngineException::class.java) { runBlocking { engine.call("no-existe") } }
            assertEquals("Operación desconocida: no-existe", e.message)
            // Tras un aviso, el motor sigue funcionando.
            assertTrue("exercises" in runBlocking { engine.call("info") }.toString())
        }
    }
}
