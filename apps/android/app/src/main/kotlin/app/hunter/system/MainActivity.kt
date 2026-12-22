package app.hunter.system

import android.app.Application
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import app.hunter.core.Engine
import app.hunter.core.SelfCheck
import app.hunter.data.HunterDatabase
import app.hunter.data.Store
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class HunterApp : Application() {
    val engine by lazy { Engine(assets) }
    val store by lazy { Store(HunterDatabase.open(this)) }
}

data class CheckState(val exercises: String? = null, val running: Boolean = false, val result: SelfCheck.Result? = null, val error: String? = null)

class CheckModel(app: Application) : AndroidViewModel(app) {
    private val hunter = app as HunterApp
    private val check = SelfCheck(app.assets)
    val canCheck = check.available
    val state = MutableStateFlow(CheckState())

    init {
        attempt { state.value = state.value.copy(exercises = hunter.engine.call("info").jsonObject.getValue("exercises").jsonPrimitive.content) }
    }

    fun run() {
        if (state.value.running) return
        state.value = state.value.copy(running = true, result = null, error = null)
        attempt { state.value = state.value.copy(running = false, result = check.run()) }
    }

    private fun attempt(block: suspend () -> Unit) = viewModelScope.launch {
        try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { state.value = state.value.copy(running = false, error = e.message ?: e.toString()) }
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        super.onCreate(savedInstanceState)
        setContent { HunterTheme { CheckScreen() } }
    }
}

/** Los mismos colores que la web. */
private val Colors = darkColorScheme(
    background = Color(0xFF070A14), surface = Color(0xFF070A14), surfaceContainer = Color(0xFF0D1426), outline = Color(0xFF263459), outlineVariant = Color(0xFF263459),
    onBackground = Color(0xFFEEF3FF), onSurface = Color(0xFFEEF3FF), onSurfaceVariant = Color(0xFFA3B1D3),
    primary = Color(0xFF38B6FF), onPrimary = Color(0xFF070A14), secondary = Color(0xFFA78BFF), error = Color(0xFFFF7B8A),
)

@Composable fun HunterTheme(content: @Composable () -> Unit) = MaterialTheme(colorScheme = Colors, content = content)

/** Pantalla provisional de la fase 3: comprueba el motor en el teléfono. La sustituirán las pantallas de entrenamiento. */
@Composable
fun CheckScreen(model: CheckModel = viewModel()) {
    val state by model.state.collectAsStateWithLifecycle()
    Surface(Modifier.fillMaxSize()) {
        Column(Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("HUNTER SYSTEM", style = MaterialTheme.typography.headlineMedium)
            Text("Versión de desarrollo. Las pantallas de entrenamiento llegarán en la próxima fase.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Panel("Motor de entrenamiento") {
                Text(state.exercises?.let { "Listo. $it ejercicios en el catálogo." } ?: if (state.error == null) "Preparando…" else "No disponible.")
            }
            if (model.canCheck) Panel("Comprobar este teléfono") {
                Text("Compara los planes que genera este teléfono con los de la web y mide cuánto tarda. Usa datos de prueba.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Button(model::run, Modifier.fillMaxWidth().heightIn(min = 56.dp), enabled = !state.running && state.exercises != null) { Text(if (state.running) "Comprobando…" else "Comprobar") }
                if (state.running) LinearProgressIndicator(Modifier.fillMaxWidth())
                state.result?.let { ResultView(it) }
            }
            state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }
}

@Composable
private fun ResultView(r: SelfCheck.Result) {
    if (r.different.isEmpty()) Text("Coinciden los ${r.cases} casos con la web.", style = MaterialTheme.typography.titleMedium)
    else Text("${r.different.size} casos no coinciden: ${r.different.take(5).joinToString()}", color = MaterialTheme.colorScheme.error)
    Line("Arranque del motor", r.startMs)
    Line("Los ${r.cases} casos", r.casesMs)
    r.transferMs.forEach { (sessions, ms) -> Line("Transferir $sessions sesiones, ida y vuelta", ms) }
    Text("${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}", color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Line(label: String, ms: Long) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    Text(label, Modifier.weight(1f)); Text(if (ms < 1000) "$ms ms" else "%.1f s".format(ms / 1000.0))
}

@Composable
private fun Panel(title: String, content: @Composable ColumnScope.() -> Unit) = OutlinedCard(Modifier.fillMaxWidth(), colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { Text(title, style = MaterialTheme.typography.titleMedium); content() }
}
