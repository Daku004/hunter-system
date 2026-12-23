package app.hunter.system.ui

import android.content.ClipData
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import app.hunter.system.Nav
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Composable fun TransferScreen(nav: Nav) {
    val model = LocalModel.current; val context = LocalContext.current; val t = load<TransferView>("transfer")?.value ?: return
    var ready by rememberSaveable { mutableStateOf("") }; var name by rememberSaveable { mutableStateOf(t.name) }; var undo by rememberSaveable { mutableStateOf(false) }
    val save = rememberLauncherForActivityResult(CreateDocument("application/octet-stream")) { uri -> if (uri != null) model.save(ready, uri) }
    // Sin rememberSaveable: Android escribiría la contraseña en disco.
    var protect by remember { mutableStateOf(false) }; var password by remember { mutableStateOf("") }; var repeat by remember { mutableStateOf("") }
    fun make(kind: String, peer: String? = null) = model.export(kind, peer, if (protect) password to repeat else null) { ready = it; save.launch(it) }
    fun share() {
        val file = model.file(ready)
        if (!file.exists()) { ready = ""; return model.say("Vuelve a crear el archivo.") }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.archivos", file)
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/octet-stream").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri(ready, uri) }, null))
    }
    Page("Pasar datos entre equipos", "Sin Internet ni cuentas: guardas un archivo en un equipo y lo abres en el otro.", nav::back) {
        Panel("Enviar") {
            if (t.open) Note(Notice("warn", "La sesión en curso no se incluye en las transferencias hasta que la termines."))
            Input("Nombre de este equipo", name, { name = it; model.act("renameDevice", buildJsonObject { put("name", it) }) }, hint = "El otro equipo lo verá al recibir tus datos.")
            Switched("Proteger los archivos con contraseña", "Se aplica a lo que guardes desde esta pantalla, también al respaldo.", protect) { protect = it; password = ""; repeat = "" }
            if (protect) {
                Secret("Contraseña", password, { password = it }, t.passwordHint); Secret("Repite la contraseña", repeat, { repeat = it })
                Note(Notice("warn", "Si la olvidas, nadie podrá abrir ese archivo. No se guarda en ningún sitio."))
            }
            t.peers.forEach { p -> Action("Solo lo nuevo para «${p.name}»", { make("incremental", p.id) }, Modifier.fillMaxWidth(), enabled = !model.sending) }
            Action("Guardar archivo con todo mi progreso", { make("transferencia") }, Modifier.fillMaxWidth(), Kind.Main, !model.sending)
            if (t.peers.isNotEmpty()) Dim("Lo nuevo se calcula desde el último archivo que recibiste de ese equipo. Si dudas, envía todo: no se duplica nada.", small = true)
            if (ready.isNotEmpty()) Column(Modifier.border(1.dp, Ink.edge).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Archivo preparado", fontWeight = FontWeight.Medium); Dim(ready)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action("Compartir", ::share, icon = "share", tall = false); Action("Guardar en…", { save.launch(ready) }, tall = false) }
            }
            Dim(if (protect) "El archivo irá cifrado con tu contraseña." else "El archivo no va cifrado e incluye tus limitaciones físicas y tu historial. Envíalo solo a equipos tuyos o protégelo con contraseña.", small = true)
        }
        Receive()
        Panel("Respaldo completo") { Dim("Una copia de todo, también de los ajustes de este teléfono, para guardarla o restaurarla más adelante." + if (protect) " Irá cifrada con tu contraseña." else ""); Action("Guardar respaldo", { make("respaldo") }, enabled = !model.sending) }
        Panel("Deshacer") {
            if (t.undo == null) Dim("Antes de cada importación se guarda una copia para poder volver atrás.")
            else { Dim("Hay una copia de cómo estaban tus datos el ${t.undo}, antes de la última importación. Al recuperarla se pierde lo registrado después."); Action("Volver a esa copia", { undo = true }) }
        }
        if (t.conflicts.isNotEmpty()) Panel("Conflictos resueltos") { Dim("Lo que descartaste al elegir se conserva aquí para consultarlo."); t.conflicts.forEach { c -> HorizontalDivider(); Text(c.title, fontWeight = FontWeight.Medium); Dim(c.date, small = true); Text("Se quedó: ${c.kept}"); Dim("Se descartó: ${c.discarded}") } }
    }
    if (undo) Confirm("Volver a la copia anterior", "Todo quedará como antes de la última importación. Lo que hayas registrado después se perderá.", "Volver atrás", { undo = false }, true) { undo = false; model.rest.stop(); model.undo() }
}

/** Abrir un archivo, ver qué cambia, resolver conflictos y combinar. También sirve en un teléfono sin datos. */
@Composable fun Receive(first: Boolean = false, onDone: () -> Unit = {}) {
    val model = LocalModel.current; val r = model.received
    val pick = rememberLauncherForActivityResult(OpenDocument()) { uri -> if (uri != null) model.open(uri) }
    var same by rememberSaveable(r.opened) { mutableStateOf(false) }; var replace by rememberSaveable(r.opened) { mutableStateOf(false) }
    LaunchedEffect(r.done) { if (first && r.done != null) onDone() }
    Panel(if (first) "Ya uso HUNTER SYSTEM en otro equipo" else "Recibir") {
        Dim(if (first) "Abre aquí el archivo que guardaste en él y sigue donde lo dejaste." else "Abre un archivo .hunter o un respaldo .json. Verás qué cambia antes de guardar nada.")
        Action(if (r.opened > 0) "Abrir otro archivo" else "Abrir archivo", { pick.launch(arrayOf("*/*")) }, Modifier.fillMaxWidth(), if (first || r.opened > 0) Kind.Normal else Kind.Main, !r.busy)
        if (r.busy && r.opened == 0 && !r.locked) Dim("Comprobando el archivo…")
        r.error?.let { Note(Notice("bad", it)) }
        if (r.locked) {
            var key by remember { mutableStateOf("") }
            Text("El archivo está protegido.")
            Secret("Contraseña del archivo", key, { key = it }) { if (key.isNotEmpty() && !r.busy) model.unlock(key) }
            Action(if (r.busy) "Abriendo…" else "Abrir con contraseña", { model.unlock(key) }, Modifier.fillMaxWidth(), Kind.Main, key.isNotEmpty() && !r.busy)
            Action("Cancelar", model::closeFile, Modifier.fillMaxWidth(), Kind.Ghost, !r.busy)
        }
        r.done?.let { Text("Datos guardados", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, fontWeight = FontWeight.Medium); Bullets(it) }
        val p = if (r.opened > 0) load<Preview>("preview", r.input, r.opened)?.value else null
        if (p != null) {
            HorizontalDivider()
            p.file?.let { Text(it.title, fontWeight = FontWeight.Medium); Dim(it.detail) }
            p.blocked?.let { Note(Notice("warn", it)) }
            if (p.file != null && p.blocked == null) {
                if (p.gap) Note(Notice("warn", "Falta un archivo anterior de ese equipo. Puedes añadir lo recibido, pero pídele después un archivo con todo."))
                Heading("Qué cambia en este teléfono"); if (p.lines.isEmpty()) Dim("Nada: ya tienes todo lo que contiene.") else Bullets(p.lines)
                p.notices.forEach { Note(Notice("info", it)) }
                if (p.questions.isNotEmpty()) Heading(if (p.questions.size == 1) "Un dato cambió en los dos equipos" else "${p.questions.size} datos cambiaron en los dos equipos")
                p.questions.forEach { q -> Group(q.title, q.detail) { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { q.options.forEach { o -> TallChoice(o.label, o.text, r.answers[q.id] == o.value) { model.answer(q.id, o.value) } } } } }
                p.stranger?.let { Row(Modifier.fillMaxWidth().border(1.dp, Ink.edge).toggleable(same, role = Role.Checkbox) { same = it }.padding(12.dp), Arrangement.spacedBy(12.dp)) { Checkbox(same, null); Column { Text("Los dos historiales son míos"); Dim(it, small = true) } } }
                if (p.lines.isNotEmpty() || p.questions.isNotEmpty() || p.stranger != null) Action(if (p.fresh) "Traer mis datos" else "Combinar con mis datos", { model.finishFile("merge") }, Modifier.fillMaxWidth(), Kind.Main, !r.busy && p.pending == 0 && (p.stranger == null || same))
                if (p.pending > 0) Dim("Elige una opción en cada dato para continuar.", small = true)
            }
            p.restore?.let { b -> HorizontalDivider(); Dim(b.text); Action(if (b.replaces) "Sustituir mis datos por el respaldo" else "Restaurar respaldo", { if (b.replaces) replace = true else model.finishFile("restore") }, Modifier.fillMaxWidth(), enabled = !r.busy) }
            Action("Cancelar", model::closeFile, Modifier.fillMaxWidth(), Kind.Ghost, !r.busy)
            if (replace) Confirm("Sustituir mis datos", "Se reemplaza todo lo que hay ahora por el contenido del respaldo. Se guarda una copia de lo actual para poder deshacerlo.", "Sustituir", { replace = false }, true) { replace = false; model.rest.stop(); model.finishFile("restore") }
        }
    }
}
