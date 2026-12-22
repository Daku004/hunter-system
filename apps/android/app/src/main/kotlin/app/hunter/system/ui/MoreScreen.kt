package app.hunter.system.ui

import android.app.Application
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import app.hunter.core.SelfCheck
import app.hunter.system.Nav
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Composable fun MoreScreen(nav: Nav) {
    val check = viewModel<CheckModel>().canCheck
    Page("Más") {
        Panel("Pasar datos entre equipos") { Dim("Envía tu progreso a la web o trae lo que hiciste en ella."); Action("Pasar datos", { nav.open("transfer") }, Modifier.fillMaxWidth(), Kind.Main) }
        Panel("Ajustes") { Dim("Avisos al terminar el descanso y animaciones."); Action("Abrir ajustes", { nav.open("settings") }, Modifier.fillMaxWidth()) }
        if (check) Panel("Comprobar este teléfono") { Dim("Compara el motor con el de la web."); Action("Abrir comprobación", { nav.open("check") }, Modifier.fillMaxWidth()) }
        Dim("El historial, el progreso, el Arsenal y la evaluación mensual están en la web. Todo lo que entrenes aquí se le puede pasar.", small = true)
    }
}

@Composable fun SettingsScreen(nav: Nav) {
    val model = LocalModel.current; val context = LocalContext.current; val s = load<Preferences>("settings")?.value ?: return
    @Composable fun Toggle(label: String, hint: String, key: String, on: Boolean) = Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(on, role = Role.Switch) { model.act("settings", buildJsonObject { put(key, it) }) }, Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text(label); Dim(hint, small = true) }; Switch(on, null) }
    Page("Ajustes", back = nav::back) {
        Panel("Al terminar el descanso") {
            Toggle("Sonido", "Respeta el modo silencio del teléfono.", "restSound", s.restSound); Toggle("Vibración", "También con la pantalla apagada.", "restVibrate", s.restVibrate)
            model.resumed // Al volver de los ajustes de Android se comprueba otra vez.
            if (!context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) { Dim("Las notificaciones están desactivadas: fuera de la aplicación el descanso solo vibrará, sin sonido ni cuenta atrás."); Action("Activar notificaciones", { context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)) }, tall = false) }
        }
        Panel("Pantalla") { Toggle("Reducir animaciones", "Muestra las dos posturas de cada ejercicio, quietas.", "reduceMotion", s.reduceMotion) }
    }
}

data class CheckState(val running: Boolean = false, val result: SelfCheck.Result? = null, val error: String? = null)
class CheckModel(app: Application) : AndroidViewModel(app) {
    private val check = SelfCheck(app.assets)
    val canCheck = check.available
    val state = MutableStateFlow(CheckState())
    fun run() {
        if (state.value.running) return
        state.value = CheckState(running = true)
        viewModelScope.launch { state.value = try { CheckState(result = check.run()) } catch (e: CancellationException) { throw e } catch (e: Exception) { CheckState(error = e.message ?: e.toString()) } }
    }
}

/** Solo en la versión de desarrollo: compara el motor con los casos de la web y mide el teléfono. */
@Composable fun CheckScreen(nav: Nav, model: CheckModel = viewModel()) {
    val state by model.state.collectAsStateWithLifecycle()
    Page("Comprobar este teléfono", "Compara los planes que genera este teléfono con los de la web y mide cuánto tarda. Usa datos de prueba, no los tuyos.", nav::back) {
        Action(if (state.running) "Comprobando…" else "Comprobar", model::run, Modifier.fillMaxWidth(), Kind.Main, !state.running)
        if (state.running) LinearProgressIndicator(Modifier.fillMaxWidth())
        state.result?.let { r -> Panel {
            if (r.different.isEmpty()) Text("Coinciden los ${r.cases} casos con la web.", style = MaterialTheme.typography.titleMedium) else Text("${r.different.size} casos no coinciden: ${r.different.take(5).joinToString()}", color = Ink.bad)
            Line("Arranque del motor", r.startMs); Line("Los ${r.cases} casos", r.casesMs); r.transferMs.forEach { (sessions, ms) -> Line("Transferir $sessions sesiones, ida y vuelta", ms) }
            Dim("${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}")
        } }
        state.error?.let { Note(Notice("bad", it)) }
    }
}
@Composable private fun Line(label: String, ms: Long) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) { Text(label, Modifier.weight(1f)); Text(if (ms < 1000) "$ms ms" else "%.1f s".format(ms / 1000.0)) }
