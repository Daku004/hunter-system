package app.hunter.system.ui

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.runtime.saveable.rememberSaveable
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
        Panel { Rows(listOf(
            listOf("arsenal", "Arsenal del cazador", "Tus gimnasios y el equipo que tienes en cada uno."), listOf("exercises", "Ejercicios", "Catálogo, técnica y ejercicios propios."), listOf("missions", "Misiones y rango", "Objetivos, logros y lo que falta para subir."),
            listOf("notes", "Notas", "Sensaciones y apuntes."), listOf("profile", "Perfil", "Objetivos, días, límites y preferencias."), listOf("transfer", "Pasar datos y respaldo", "Envía tu progreso a la web o guarda una copia."), listOf("settings", "Ajustes", "Recordatorios, descanso y pantalla."),
        ) + if (check) listOf(listOf("check", "Comprobar este teléfono", "Compara el motor con el de la web.")) else emptyList()) { (route, title, detail) -> Line(title, detail) { nav.open(route) } } }
        Dim("El PDF del plan se crea en la web. Todo lo demás funciona aquí sin ella.", small = true)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun SettingsScreen(nav: Nav) {
    val model = LocalModel.current; val context = LocalContext.current; val s = load<Preferences>("settings")?.value ?: return
    @Composable fun Toggle(label: String, hint: String, key: String, on: Boolean, then: (Boolean) -> Unit = {}) = Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(on, role = Role.Switch) { model.act("settings", buildJsonObject { put(key, it) }); then(it) }, Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text(label); Dim(hint, small = true) }; Switch(on, null) }
    var panel by rememberSaveable { mutableStateOf("") }; val ask = rememberLauncherForActivityResult(RequestPermission()) { model.resumed++ }
    if (panel == "wipe") Confirm("Borrar todos mis datos", "Se borran tu perfil, tu plan, el historial y el Arsenal de este teléfono. Queda una copia para recuperarlos desde la pantalla de inicio, hasta que importes o borres otra vez.", "Borrar todo", { panel = "" }, true) { panel = ""; model.rest.stop(); model.act("wipe", done = "Datos borrados") }
    if (panel == "time") { val t = rememberTimePickerState(s.reminderTime.substringBefore(':').toInt(), s.reminderTime.substringAfter(':').toInt(), true)
        AlertDialog({ panel = "" }, { Action("Guardar", { panel = ""; model.act("settings", args("reminderTime" to "%02d:%02d".format(java.util.Locale.ROOT, t.hour, t.minute))) }, kind = Kind.Main, tall = false) }, dismissButton = { Action("Cancelar", { panel = "" }, kind = Kind.Ghost, tall = false) }, title = { Text("Hora del recordatorio") }, text = { TimeInput(t) }, containerColor = Ink.panel) }
    Page("Ajustes", back = nav::back) {
        Panel("Al terminar el descanso") {
            Toggle("Sonido", "Respeta el modo silencio del teléfono.", "restSound", s.restSound); Toggle("Vibración", "También con la pantalla apagada.", "restVibrate", s.restVibrate)
            model.resumed // Al volver de los ajustes de Android se comprueba otra vez.
            if (!context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) { Dim("Las notificaciones están desactivadas: fuera de la aplicación el descanso solo vibrará, sin sonido ni cuenta atrás."); Action("Activar notificaciones", { context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)) }, tall = false) }
        }
        Panel("Días de entrenamiento") {
            Toggle("Recordatorio", "Un aviso los días con sesión pendiente.", "reminders", s.reminders) { if (it && Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) ask.launch(Manifest.permission.POST_NOTIFICATIONS) }
            if (s.reminders) { Action("A las ${s.reminderTime}", { panel = "time" }, icon = "clock", tall = false, description = "Cambiar la hora, ahora a las ${s.reminderTime}") }
        }
        Panel("Pantalla") { Toggle("Reducir animaciones", "Muestra las dos posturas de cada ejercicio, quietas.", "reduceMotion", s.reduceMotion) }
        Panel("Respaldo") { Dim(s.backup); Action("Ir a respaldo", { nav.open("transfer") }, tall = false) }
        Panel("Importante") { Dim("Hunter System da recomendaciones orientativas a partir de lo que registras. No hace diagnósticos ni sustituye a un entrenador o a un profesional sanitario. Si sientes dolor, mareo o presión en el pecho, para y busca atención médica.") }
        Panel("Empezar de cero") { Dim("Borra todo lo de este teléfono. Lo que tengas en otros equipos o en archivos no cambia."); Action("Borrar todos mis datos", { panel = "wipe" }, kind = Kind.Danger, tall = false) }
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
            Took("Arranque del motor", r.startMs); Took("Los ${r.cases} casos", r.casesMs); r.transferMs.forEach { (sessions, ms) -> Took("Transferir $sessions sesiones, ida y vuelta", ms) }
            Dim("${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}")
        } }
        state.error?.let { Note(Notice("bad", it)) }
    }
}
@Composable private fun Took(label: String, ms: Long) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) { Text(label, Modifier.weight(1f)); Text(if (ms < 1000) "$ms ms" else "%.1f s".format(ms / 1000.0)) }
