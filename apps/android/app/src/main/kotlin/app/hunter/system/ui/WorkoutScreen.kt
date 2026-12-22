package app.hunter.system.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.hunter.system.Nav
import app.hunter.system.app
import java.text.Normalizer
import kotlin.math.round
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*

/** Un ejercicio por pantalla. Cada cambio se guarda al momento: si Android cierra la aplicación, se sigue donde estaba. */
@OptIn(ExperimentalLayoutApi::class)
@Composable fun WorkoutScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val out = load<SessionView>("session", remember(id) { buildJsonObject { put("sessionId", id) } }, id) ?: return
    val s = out.value
    var ended by remember { mutableStateOf(false) }
    if (s == null) { LaunchedEffect(Unit) { if (!ended) nav.reset() }; return }
    val view = LocalView.current
    DisposableEffect(view) { view.keepScreenOn = true; onDispose { view.keepScreenOn = false } }
    val prefs = load<Preferences>("settings")?.value
    var ei by rememberSaveable(id) { mutableIntStateOf(s.entries.indexOfFirst { !it.allDone }.coerceAtLeast(0)) }
    var si by rememberSaveable(id) { mutableIntStateOf(-1) }
    var panel by rememberSaveable(id) { mutableStateOf("") }
    val index = ei.coerceIn(0, s.entries.lastIndex); val e = s.entries[index]; val cur = (if (si < 0) e.current else si).coerceIn(0, e.sets.lastIndex); val set = e.sets[cur]
    fun act(name: String, done: String? = null, then: (JsonObject) -> Unit = {}, input: JsonObjectBuilder.() -> Unit = {}) = model.act(name, buildJsonObject { put("sessionId", id); put("entryId", e.id); input() }, done) { then(it.result) }
    fun set(input: JsonObjectBuilder.() -> Unit) = act("set") { put("set", cur); input() }
    fun go(i: Int) { ei = i; si = -1 }
    val scroll = rememberScrollState()
    LaunchedEffect(e.id) { scroll.scrollTo(0) }
    val askNotices = askNotices(); val typing = WindowInsets.isImeVisible; var above by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().imePadding()) {
        Column(Modifier.statusBarsPadding().padding(horizontal = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Action("", nav::back, kind = Kind.Ghost, icon = "left", description = "Salir sin terminar; se guarda")
                Column(Modifier.weight(1f).clickable(onClickLabel = "Ver ejercicios de hoy") { panel = "list" }.padding(vertical = 4.dp)) { OneLine(s.name, style = MaterialTheme.typography.titleSmall); Dim("${s.phase} · ${s.done} de ${s.total} series", small = true) }
                Action("Terminar", { panel = "finish" }, tall = false)
            }
            Spacer(Modifier.height(6.dp)); Meter(s.done, s.total, "Series completadas", Ink.good)
        }
        Column(Modifier.weight(1f).onFocusChanged { above = it.hasFocus }.verticalScroll(scroll).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.clickable(onClickLabel = "Ver técnica") { panel = "info" }) { Figure(e.exerciseId, e.name, Modifier.fillMaxWidth().height(140.dp)); Dim("Ver técnica", Modifier.align(Alignment.BottomEnd).background(Ink.void).border(1.dp, Ink.edge).padding(horizontal = 8.dp, vertical = 2.dp), small = true) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) { Heading(e.name, MaterialTheme.typography.titleLarge); Dim(e.sub); if (e.replaced.isNotEmpty()) Dim(e.replaced, small = true) }
                Action("Sustituir", { panel = "swap" }, kind = if (e.swap) Kind.Main else Kind.Normal, icon = "swap")
            }
            HorizontalDivider()
            FlowRow(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) { e.facts.forEach { (label, value) -> Row { Dim("$label: "); Text(value, fontWeight = FontWeight.Medium) } } }
            HorizontalDivider()
            e.notes.forEach { Note(it) }
            e.tip?.let { t -> Note(Notice("info", t.text)) { Action(t.action, { act("useTip", "Carga actualizada") }, tall = false) } }
            e.sets.forEachIndexed { i, x ->
                val on = i == cur
                Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).background(if (on) Ink.picked else Ink.panel).border(1.dp, if (on) Ink.arc else Ink.edge).selectable(on) { si = i }.padding(horizontal = 12.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                    Box(Modifier.size(24.dp).border(1.dp, if (x.done) Ink.good else Ink.edge), Alignment.Center) { if (x.done) Icon("check", 18.dp, Ink.good) }
                    Dim("Serie ${i + 1}", Modifier.weight(1f)); if (x.done) Text(x.text, style = MaterialTheme.typography.titleMedium) else Dim("pendiente"); if (x.extra.isNotEmpty()) Dim(x.extra, small = true)
                }
            }
            Row { Action("Serie", { act("addSet"); si = e.sets.size }, kind = Kind.Ghost, icon = "plus", tall = false, description = "Añadir serie"); if (e.sets.size > 1) Action("Serie", { act("removeSet"); si = -1 }, kind = Kind.Ghost, icon = "minus", tall = false, enabled = e.canRemove, description = "Quitar la última serie") }
            HorizontalDivider()
            key(e.id) {
                Folding("Molestias, esfuerzo y notas" + if (e.text.isNotEmpty() || e.discomfort != "ninguna") " (con datos)" else "") {
                    Group("¿Molestias en este ejercicio?") { Chips(listOf(Option("ninguna", "Ninguna"), Option("leve", "Leve"), Option("dolor", "Dolor")), listOf(e.discomfort)) { v -> act("entry") { put("discomfort", v) } } }
                    Group("RPE de la serie ${cur + 1}", "Esfuerzo de 1 a 10, alternativa al RIR.") { Chips((5..10).map { Option("$it", "$it") }, listOfNotNull(set.rpe?.toInt()?.toString())) { v -> set { put("rpe", if (set.rpe?.toInt() == v.toInt()) null else v.toInt()) } } }
                    var text by rememberSaveable { mutableStateOf(e.text) }
                    Input("Notas del ejercicio", text, { text = it; act("entry") { put("notes", it) } }, max = 1000, lines = 2)
                }
            }
        }
        // Zona del pulgar: lo que se toca en cada serie. Con el teclado abierto cede sitio a lo que se escribe.
        if (!typing || !above) Column(Modifier.background(Ink.panel).navigationBarsPadding().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!typing) RestBar()
            key(e.id, cur) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    e.weight?.let { f -> Stepper(f, set.weight, false, Modifier.weight(1f)) { v -> set { put("weight", v) } } }
                    Stepper(e.reps, set.reps, !e.minutes, Modifier.weight(1f)) { v -> set { put("reps", if (e.minutes) v?.let { round(it * 60) } else v) } }
                }
            }
            if (e.effort && !typing) Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { Dim("RIR", Modifier.width(34.dp)); (0..4).forEach { n -> Chip(if (n == 4) "4+" else "$n", set.rir == n, { set { put("rir", if (set.rir == n) null else n) } }, Modifier.weight(1f).semantics { contentDescription = "$n repeticiones en reserva" }, center = true) } }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Action("", { go(index - 1) }, icon = "left", enabled = index > 0, description = "Ejercicio anterior")
                val last = index == s.entries.lastIndex
                when {
                    !set.done -> Action("Completar serie ${cur + 1}", {
                        act("complete", then = { r -> si = -1; val sec = r.getValue("rest").jsonPrimitive.int; if (sec > 0) { askNotices(); model.rest.start(sec, prefs?.restSound ?: true, prefs?.restVibrate ?: true) } }) { put("set", cur) }
                    }, Modifier.weight(1f), if (e.discomfort == "dolor") Kind.Normal else Kind.Main)
                    !e.allDone -> Action("Ir a la serie pendiente", { si = -1 }, Modifier.weight(1f))
                    last -> Action("Terminar sesión", { panel = "finish" }, Modifier.weight(1f), Kind.Main)
                    else -> Action("Siguiente ejercicio", { go(index + 1) }, Modifier.weight(1f), Kind.Main)
                }
                if (set.done) Action("Deshacer", { set { put("done", false) } })
                Action("", { go(index + 1) }, icon = "right", enabled = !last, description = "Ejercicio siguiente")
            }
        }
    }
    when (panel) {
        "info" -> Technique(e.exerciseId) { panel = "" }
        "swap" -> SwapSheet(id, e.id, s.entries.map { it.exerciseId }, { panel = "" }) { x -> act("swap", "Sustituido por ${x.name}", { r -> go(r.getValue("index").jsonPrimitive.int); panel = "" }) { put("exerciseId", x.id) } }
        "add" -> Sheet("Añadir ejercicio", { panel = "" }, scroll = false) { Catalog(s.entries.map { it.exerciseId }) { x -> act("addExercise", then = { r -> go(r.getValue("index").jsonPrimitive.int); panel = "" }) { put("exerciseId", x.id) } } }
        "list" -> Sheet("Ejercicios de hoy", { panel = "" }) {
            s.entries.forEachIndexed { i, x -> Row(Modifier.fillMaxWidth().border(1.dp, if (i == index) Ink.arc else Ink.panel).clickable { go(i); panel = "" }.padding(6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Figure(x.exerciseId, x.name, Modifier.size(52.dp), true); Text(x.name, Modifier.weight(1f)); Text("${x.done} / ${x.sets.size}", color = if (x.allDone) Ink.good else Ink.dim) } }
            Action("Añadir ejercicio", { panel = "add" }, Modifier.fillMaxWidth(), icon = "plus"); Action("Descartar sesión", { panel = "discard" }, Modifier.fillMaxWidth(), Kind.Danger)
        }
        "discard" -> Confirm("Descartar sesión", "Se borran las series de hoy y la sesión vuelve a quedar pendiente. No se puede deshacer.", "Descartar", { panel = "" }, true) { panel = ""; model.rest.stop(); act("discard", then = { nav.reset() }) }
        "finish" -> Finish(s, { panel = "" }) { recovery, notes, failed ->
            ended = true
            model.act("finish", buildJsonObject { put("sessionId", id); put("recovery", recovery); put("notes", notes) }, quiet = true, failed = { ended = false; failed() }) { model.rest.stop(); model.earned = it.notices; nav.replace("summary:$id") }
        }
    }
}

@Composable private fun Finish(s: SessionView, onClose: () -> Unit, onDone: (Int?, String, () -> Unit) -> Unit) {
    var recovery by rememberSaveable { mutableStateOf<Int?>(null) }; var notes by rememberSaveable { mutableStateOf(s.notes) }; var busy by remember { mutableStateOf(false) }
    Sheet("Terminar sesión", onClose) {
        if (s.partial) Note(Notice("warn", "Quedan ${s.total - s.done} series sin hacer. Se guardará como sesión parcial, con todo lo que has registrado."))
        Group("¿Cómo de recuperado has llegado hoy?", "Opcional. Ayuda a detectar fatiga y a planificar descansos.") { Chips(listOf("Agotado", "Cansado", "Normal", "Bien", "Al máximo").mapIndexed { i, x -> Option("${i + 1}", "${i + 1} $x") }, listOfNotNull(recovery?.toString())) { recovery = if (recovery == it.toInt()) null else it.toInt() } }
        Input("Notas de la sesión", notes, { notes = it }, max = 2000, lines = 2)
        Action("Guardar y terminar", { busy = true; onDone(recovery, notes) { busy = false } }, Modifier.fillMaxWidth(), Kind.Main, !busy)
    }
}

/** Pide permiso para avisar la primera vez que hace falta. Sin él, fuera de la aplicación el descanso solo vibra. */
@Composable private fun askNotices(): () -> Unit {
    val context = LocalContext.current; val ask = rememberLauncherForActivityResult(RequestPermission()) { ok -> if (ok) context.app.rest.show() }
    return {
        val prefs = context.getSharedPreferences("permisos", Context.MODE_PRIVATE)
        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("avisos", false) && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { prefs.edit().putBoolean("avisos", true).apply(); ask.launch(Manifest.permission.POST_NOTIFICATIONS) }
    }
}

@Composable private fun RestBar() {
    val rest = LocalModel.current.rest; val r = rest.state.collectAsState().value ?: return
    val left by produceState(r.left(System.currentTimeMillis()), r) { while (true) { val now = System.currentTimeMillis(); value = r.left(now); if (now > r.end + 5000) rest.stop(); delay(200) } }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("%d:%02d".format(left / 60, left % 60), Modifier.width(64.dp).semantics { contentDescription = "Descanso, quedan $left segundos" }, color = Ink.arc, style = MaterialTheme.typography.headlineMedium)
        Box(Modifier.weight(1f)) { Meter(left, r.totalSec, "Descanso restante") }
        Action("+15 s", { rest.add(15) }, tall = false); Action("Saltar", rest::stop, tall = false)
    }
}

/** Control grande de − y + con entrada directa. Cada cambio se guarda al momento. */
@Composable private fun Stepper(f: NumberField, value: Double?, whole: Boolean, modifier: Modifier, onChange: (Double?) -> Unit) {
    fun show(v: Double?) = if (v == null) "" else if (v == round(v)) v.toLong().toString() else v.toString().replace('.', ',')
    fun read(t: String) = t.trim().replace(',', '.').toDoubleOrNull()
    var text by remember { mutableStateOf(TextFieldValue(show(value))) }; var focused by remember { mutableStateOf(false) }
    LaunchedEffect(value) { if (!focused || read(text.text) != value) text = TextFieldValue(show(value)).let { it.copy(selection = TextRange(it.text.length)) } }
    fun bump(d: Double) { val v = (round(((read(text.text) ?: 0.0) + d) * 100) / 100).coerceIn(0.0, f.max); text = TextFieldValue(show(v)); onChange(v) }
    Column(modifier) {
        Dim(f.label, Modifier.fillMaxWidth().padding(bottom = 4.dp), small = true)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Action("", { bump(-f.step) }, Modifier.width(48.dp), icon = "minus", description = "Menos ${f.label}")
            BasicTextField(text, { t ->
                val changed = t.text != text.text; text = t
                if (changed) { val n = read(t.text); if (t.text.isBlank()) onChange(null) else if (n != null && n in 0.0..f.max && (!whole || n == round(n))) onChange(n) }
            }, Modifier.weight(1f).height(56.dp).background(if (focused) Ink.raise else Ink.field).border(1.dp, Ink.edge).semantics { contentDescription = f.label }.onFocusChanged { if (it.isFocused != focused) { focused = it.isFocused; text = if (focused) text.copy(selection = TextRange(0, text.text.length)) else TextFieldValue(show(value)) } },
                textStyle = MaterialTheme.typography.headlineSmall.copy(color = Ink.text, textAlign = TextAlign.Center), singleLine = true, cursorBrush = SolidColor(Ink.arc),
                keyboardOptions = KeyboardOptions(keyboardType = if (whole) KeyboardType.Number else KeyboardType.Decimal, imeAction = ImeAction.Done), decorationBox = { inner -> Box(contentAlignment = Alignment.Center) { if (text.text.isEmpty()) Dim("–"); inner() } })
            Action("", { bump(f.step) }, Modifier.width(48.dp), icon = "plus", description = "Más ${f.label}")
        }
    }
}

@Composable private fun SwapSheet(sessionId: String, entryId: String, exclude: List<String>, onClose: () -> Unit, onPick: (ExerciseCard) -> Unit) {
    val model = LocalModel.current; var all by rememberSaveable { mutableStateOf(false) }
    val v = load<SwapView>("swap", remember(entryId) { buildJsonObject { put("sessionId", sessionId); put("entryId", entryId) } }, entryId)?.value ?: return
    if (all) return Sheet("Catálogo", { all = false }, scroll = false) { Catalog(exclude, onPick = onPick) }
    Sheet(v.title, onClose) {
        Dim(v.detail)
        if (v.gear.isNotEmpty()) Group("¿Qué pasa con el equipo?", "Es un estado pasajero: tu inventario no cambia. «Ocupada» dura 45 minutos; el resto, hasta mañana.") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { v.gear.forEach { g -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { Text(g.name, fontWeight = FontWeight.Medium); Chips(v.statuses, listOfNotNull(g.status)) { st -> model.act("temp", buildJsonObject { put("itemId", g.id); put("status", if (g.status == st) null else st) }) } } } }
        }
        v.notes.forEach { Note(it) }
        Heading("Alternativas equivalentes"); if (v.good.isEmpty()) Note(Notice("warn", v.none)) else v.good.forEach { Alternative(it, onPick) }
        if (v.other.isNotEmpty()) { Heading("Mismo músculo, otro movimiento"); Dim("No son equivalentes: cambian el patrón o la función.", small = true); v.other.forEach { Alternative(it, onPick) } }
        Action("Buscar en todo el catálogo", { all = true }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
}
@Composable private fun Alternative(x: ExerciseCard, onPick: (ExerciseCard) -> Unit) {
    var open by rememberSaveable(x.id) { mutableStateOf(false) }
    Column(Modifier.border(1.dp, Ink.edge).padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Figure(x.id, x.name, Modifier.size(76.dp), true); Column { Text(x.name, fontWeight = FontWeight.Medium); Text(x.match, color = Ink.arc, style = MaterialTheme.typography.bodySmall); Dim(x.sub, small = true) } }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action("Ver técnica", { open = true }, Modifier.weight(1f), Kind.Ghost, tall = false); Action("Usar", { onPick(x) }, Modifier.weight(1f), Kind.Main, description = "Usar ${x.name}") }
    }
    if (open) Technique(x.id) { open = false }
}

/** Lista de ejercicios con buscador. Con `available`, solo los que permite el equipo libre ahora mismo. */
@Composable fun Catalog(exclude: List<String>, available: Boolean = true, onPick: (ExerciseCard) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }; var picked by remember { mutableStateOf(false) }
    val all = load<List<ExerciseCard>>("catalog", remember(available, exclude) { buildJsonObject { put("available", available); putJsonArray("exclude") { exclude.forEach(::add) } } })?.value ?: return
    fun plain(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{Mn}"), "").lowercase()
    val words = plain(query).split(' ').filter { it.isNotEmpty() }; val found = remember(query, all) { all.filter { x -> val t = plain("${x.name} ${x.sub}"); words.all { it in t } } }
    Input("Buscar por nombre, músculo o equipo", query, { query = it })
    LazyColumn(Modifier.fillMaxWidth().heightIn(min = 200.dp)) {
        if (found.isEmpty()) item { Dim("Ningún ejercicio coincide.") }
        items(found, { it.id }) { x -> Row(Modifier.fillMaxWidth().clickable(enabled = !picked) { picked = true; onPick(x) }.padding(vertical = 6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Figure(x.id, x.name, Modifier.size(52.dp), true); Column { Text(x.name); Dim(x.sub, small = true) } } }
    }
}

@Composable fun SummaryScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val s = load<Summary>("summary", remember(id) { buildJsonObject { put("sessionId", id) } }, id)?.value ?: return
    Page(s.status, "${s.title} · ${s.date}") {
        if (model.earned.isNotEmpty()) Panel("Recompensas", hot = true) { Bullets(model.earned) }
        Panel("Resumen") {
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) { Column { Text("${s.minutes} min", style = MaterialTheme.typography.headlineSmall); Dim("Duración", small = true) }; if (s.volume.isNotEmpty()) Column { Text(s.volume, style = MaterialTheme.typography.headlineSmall); Dim("Volumen", small = true) } }
            s.entries.forEach { HorizontalDivider(); Text(it.name, fontWeight = FontWeight.Medium); Dim(it.sets) }
        }
        Action("Volver a Hoy", { nav.reset() }, Modifier.fillMaxWidth(), Kind.Main)
        Action("Pasar datos a otro equipo", { nav.reset(); nav.open("transfer") }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
}
