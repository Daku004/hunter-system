package app.hunter.system.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.hunter.system.Nav
import kotlinx.serialization.json.jsonPrimitive

@Composable fun ProgressScreen(nav: Nav) {
    val p = load<ProgressView>("progress")?.value ?: return
    Page("Progreso") {
        Panel { Stats(p.stats) }
        Action("Historial de sesiones, planes e informes", { nav.open("history") }, Modifier.fillMaxWidth(), icon = "list"); Action("Misiones y rango", { nav.open("missions") }, Modifier.fillMaxWidth(), icon = "trophy")
        if (p.weeks.isEmpty()) Panel { Dim("Aquí verás tu evolución en cuanto termines tu primer entrenamiento.") }
        else Panel("Entrenamientos por semana") { Chart(p.weeks, bars = true) }
        Panel("Atributos") { Dim("Son parte del juego: se calculan con lo que registras, no miden tu capacidad física.", small = true); p.attributes.forEach { Bar(it) } }
        if (p.exercises.isNotEmpty()) Panel("Evolución por ejercicio") { Rows(p.exercises) { x -> Line(x.name, x.detail) { nav.open("evolution:${x.id}") } } }
        if (p.records.isNotEmpty()) Panel("Últimos récords") { Rows(p.records) { Line(it.name, it.detail, it.value) } }
    }
}

/** Una serie de valores. Al tocar un punto se lee su dato; el último está elegido de entrada. */
@Composable fun Chart(points: List<Point>, bars: Boolean = false, zero: Boolean = true) {
    var at by remember(points) { mutableIntStateOf(points.lastIndex) }; val i = at.coerceIn(points.indices); val p = points[i]
    val top = points.maxOf { it.value }; val low = if (zero || bars) 0.0 else points.minOf { it.value }.let { if (it == top) it * .9 else it - (top - it) * .15 }; val span = (top - low).takeIf { it > 0 } ?: 1.0
    Column(Modifier.clearAndSetSemantics { contentDescription = points.joinToString(". ") { if (bars) it.text else "${it.label}: ${it.text}" } }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (bars) p.text else "${p.label}: ${p.text}", fontWeight = FontWeight.Medium)
        Row(Modifier.height(130.dp), Arrangement.spacedBy(6.dp)) { Canvas(Modifier.weight(1f).fillMaxHeight().pointerInput(points) { detectTapGestures { at = if (bars) (it.x / size.width * points.size).toInt() else if (points.size > 1) Math.round(it.x / size.width * (points.size - 1)).toInt() else 0 } }) {
            val pad = 8.dp.toPx(); val h = size.height - 2 * pad; fun y(v: Double) = pad + h * (1 - ((v - low) / span)).toFloat()
            listOf(pad, pad + h / 2, pad + h).forEach { drawLine(Ink.edge, Offset(0f, it), Offset(size.width, it), 1.dp.toPx()) }
            if (bars) { val w = size.width / points.size; val gap = 4.dp.toPx(); points.forEachIndexed { k, x -> if (x.value > 0) drawRoundRect(if (k == i) Ink.arc else Ink.arc.copy(alpha = .5f), Offset(k * w + gap, y(x.value)), Size(w - 2 * gap, pad + h - y(x.value)), androidx.compose.ui.geometry.CornerRadius(4.dp.toPx())) } }
            else {
                fun x(k: Int) = if (points.size == 1) size.width / 2 else pad + (size.width - 2 * pad) * k / (points.size - 1)
                val path = Path(); points.forEachIndexed { k, q -> if (k == 0) path.moveTo(x(k), y(q.value)) else path.lineTo(x(k), y(q.value)) }
                drawPath(path, Ink.arc, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                points.forEachIndexed { k, q -> val r = (if (k == i) 6 else 4).dp.toPx(); drawCircle(Ink.panel, r + 2.dp.toPx(), Offset(x(k), y(q.value))); drawCircle(if (k == i) Ink.text else Ink.arc, r, Offset(x(k), y(q.value))) }
            }
        }
            Column(Modifier.fillMaxHeight(), Arrangement.SpaceBetween, Alignment.End) { listOf(top, low).forEach { v -> Dim((if (v >= 100 || v == Math.rint(v)) "${Math.round(v)}" else "%.1f".format(v)).replace('.', ','), small = true) } }
        }
        if (points.size > 1) Row { Dim(points.first().label, Modifier.weight(1f), small = true); Dim(points.last().label, small = true) }
    }
}

@Composable fun EvolutionScreen(id: String, nav: Nav) {
    val e = load<EvolutionView>("evolution", args("exerciseId" to id), id)?.value ?: return; var open by rememberSaveable { mutableStateOf(false) }
    Page(e.name, e.detail.ifEmpty { null }, nav::back) {
        e.best?.let { Panel { Dim("Mejor marca"); Text(it, color = Ink.arc, style = MaterialTheme.typography.headlineMedium) } }
        if (e.note.isNotEmpty()) Note(Notice("info", e.note))
        e.charts.forEach { c -> Panel(c.title) { Chart(c.points, zero = c.zero) } }
        if (e.rows.isNotEmpty()) Panel("Sesión a sesión") { Rows(e.rows) { Line(it.title, it.detail, it.value) } }
        Action("Ver técnica", { open = true }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
    if (open) Technique(id) { open = false }
}

private val books = listOf(Option("sesiones", "Sesiones"), Option("planes", "Planes"), Option("informes", "Informes"), Option("records", "Récords"), Option("logros", "Logros"))
@Composable fun HistoryScreen(nav: Nav) {
    var tab by rememberSaveable { mutableStateOf("sesiones") }; val v = load<HistoryView>("history", args("tab" to tab), tab)?.value; val route = mapOf("sesiones" to "record", "planes" to "program", "informes" to "report")[tab]
    LongPage("Historial", back = nav::back) {
        item { Chips(books, listOf(tab)) { tab = it } }
        if (v != null && v.rows.isEmpty()) item { Panel { Dim(v.empty) } }
        items(v?.rows.orEmpty()) { r -> Line(r.title, r.detail, r.value, route?.let { { nav.open("$it:${r.id}") } }); HorizontalDivider() }
    }
}

@Composable fun RecordScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val s = load<RecordView>("record", args("sessionId" to id), id)?.value ?: return; var fix by rememberSaveable { mutableStateOf("") }
    Page(s.title, s.sub, nav::back) {
        Panel { Stats(s.stats) }
        s.duplicate?.let { Note(Notice(if (s.excluded) "info" else "warn", it)) { Action(if (s.excluded) "Volver a contarla" else "Apartar de los cálculos", { model.act("exclude", args("sessionId" to id, "excluded" to !s.excluded)) }, tall = false) } }
        if (s.records.isNotEmpty()) Panel("Récords de esta sesión", hot = true) { Rows(s.records) { Line(it.name, it.detail, it.value) } }
        s.entries.forEach { e -> Panel(e.name) {
            e.details.forEach { Dim(it, small = true) }; if (e.warn.isNotEmpty()) Text(e.warn, color = Ink.warn)
            e.sets.forEachIndexed { i, x -> Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).border(1.dp, Ink.edge).clickable(onClickLabel = "Corregir") { fix = "${e.id} $i" }.padding(horizontal = 12.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { Dim("Serie ${i + 1}"); Text(x.text, Modifier.weight(1f), color = if (x.done) Ink.text else Ink.dim); if (x.extra.isNotEmpty()) Dim(x.extra, small = true); Icon("edit", 18.dp, Ink.dim) } }
            if (e.notes.isNotEmpty()) Text(e.notes)
            Action("Ver evolución", { nav.open("evolution:${e.exerciseId}") }, kind = Kind.Ghost, tall = false)
        } }
        if (s.notes.isNotEmpty()) Panel("Notas") { s.notes.forEach { Text(it) } }
        if (s.duplicate == null) Action("Apartar esta sesión de los cálculos", { model.act("exclude", args("sessionId" to id, "excluded" to true)) }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
    if (fix.isNotEmpty()) {
        val (entryId, n) = fix.split(' '); val e = s.entries.find { it.id == entryId }; val x = e?.sets?.getOrNull(n.toInt()) ?: return
        var weight by rememberSaveable { mutableStateOf(x.weight) }; var reps by rememberSaveable { mutableStateOf(x.reps) }
        Sheet("Corregir serie ${n.toInt() + 1}", { fix = "" }) {
            Dim(e.name); Input(e.weight, weight, { weight = it }, keyboard = KeyboardType.Decimal, max = 7); Input(e.reps, reps, { reps = it }, hint = "Con 0, la serie queda sin hacer.", keyboard = KeyboardType.Number, max = 4)
            Action("Guardar", { model.act("revise", args("sessionId" to id, "entryId" to entryId, "set" to n.toInt(), "weight" to weight, "reps" to reps)) { fix = "" } }, Modifier.fillMaxWidth(), Kind.Main)
        }
    }
}

@Composable fun ProgramScreen(id: String, nav: Nav) {
    val p = load<ProgramView>("program", args("programId" to id), id)?.value ?: return
    Page(p.name, p.sub, nav::back) {
        p.reportId?.let { Action("Ver informe", { nav.open("report:$it") }, Modifier.fillMaxWidth()) }
        Panel("Sesiones hechas") { if (p.sessions.isEmpty()) Dim("Ninguna."); Rows(p.sessions) { x -> Line(x.name) { nav.open("record:${x.id}") } } }
        p.days.forEach { d -> key(d.id) { Panel(d.title) { Dim(d.detail); Folding("Ver ejercicios") { Items(d.items) } } } }
    }
}

@Composable fun MissionsScreen(nav: Nav) {
    val model = LocalModel.current; val m = load<MissionsView>("missions")?.value ?: return; var add by rememberSaveable { mutableStateOf(false) }; var drop by rememberSaveable { mutableStateOf("") }
    Page("Misiones y rango", back = nav::back) {
        Panel("Rango ${m.rank}", hot = true) { Text(m.next); m.needs.forEach { Bar(it, if (it.now >= it.need) Ink.good else Ink.arcane) }; Dim("Los rangos y niveles son parte del juego. No evalúan tu capacidad física real.", small = true) }
        m.blocks.forEach { b -> Panel(b.title) { b.list.forEach { x -> key(x.id) { MissionRow(x, true) } } } }
        Panel("Objetivos personales") {
            if (m.goals.isEmpty()) Dim("Define una meta propia, como un peso o un número de sesiones.")
            m.goals.forEach { g -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(g.title, fontWeight = FontWeight.Medium); if (g.done) Text("Conseguido", color = Ink.good) else if (g.text.isNotEmpty()) { Meter((g.now * 100).toInt(), (g.need * 100).toInt(), g.title); Dim(g.text, small = true) }
                    if (g.manual) Action("Conseguido", { model.act("completeGoal", args("goalId" to g.id)) }, icon = "check", tall = false)
                }
                Action("", { drop = g.id }, kind = Kind.Ghost, icon = "trash", tall = false, description = "Borrar ${g.title}")
            } }
            Action("Añadir objetivo", { add = true }, Modifier.fillMaxWidth(), icon = "plus")
        }
        Panel(m.unlocked) { m.achievements.forEach { a -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon("trophy", 26.dp, if (a.done) Ink.arcane else Color(0xFF4A5A86))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) { Text(a.title, fontWeight = FontWeight.Medium); Dim(a.detail, small = true); if (!a.done && a.text.isNotEmpty()) Meter((a.now * 100).toInt(), (a.need * 100).toInt(), a.title, Ink.arcane); if (a.text.isNotEmpty()) Text(a.text, color = if (a.done) Ink.arcane else Ink.dim, style = MaterialTheme.typography.bodySmall) }
        } } }
    }
    if (drop.isNotEmpty()) Confirm("Borrar objetivo", m.goals.find { it.id == drop }?.title.orEmpty(), "Borrar", { drop = "" }, true) { model.act("deleteGoal", args("goalId" to drop)); drop = "" }
    if (add) Sheet("Nuevo objetivo", { add = false }) {
        var type by rememberSaveable { mutableStateOf("peso") }; var ex by rememberSaveable { mutableStateOf("") }; var text by rememberSaveable { mutableStateOf("") }
        Chips(listOf(Option("peso", "Peso en un ejercicio"), Option("sesiones", "Número de sesiones"), Option("libre", "Otro")), listOf(type)) { type = it; text = "" }
        if (type == "peso") Select("Ejercicio", m.exercises, ex) { ex = it }
        when (type) {
            "libre" -> Input("Objetivo", text, { text = it }, hint = "Lo marcarás tú cuando lo consigas.", max = 120)
            "peso" -> Input("Peso (${m.unit})", text, { text = it }, hint = "Se cumple con series normales, sin necesidad de probar tu máximo.", keyboard = KeyboardType.Decimal, max = 7)
            else -> Input("Entrenamientos", text, { text = it }, keyboard = KeyboardType.Number, max = 4)
        }
        Action("Guardar objetivo", { model.act("saveGoal", args("type" to type, "text" to text, "exerciseId" to ex), "Objetivo guardado") { add = false } }, Modifier.fillMaxWidth(), Kind.Main)
    }
}

@Composable fun NotesScreen(nav: Nav) {
    val model = LocalModel.current; val list = load<List<NoteView>>("notes")?.value ?: return; var edit by rememberSaveable { mutableStateOf<String?>(null) }; var drop by rememberSaveable { mutableStateOf("") }
    LongPage("Notas", "Sensaciones, sueño, ajustes… Se guardan con tus datos y se transfieren.", nav::back) {
        item { Action("Nueva nota", { edit = "" }, Modifier.fillMaxWidth(), Kind.Main, icon = "plus") }
        if (list.isEmpty()) item { Panel { Dim("Todavía no has escrito ninguna nota.") } }
        items(list, { it.id }) { n -> Panel { Dim(n.date, small = true); Text(n.text); Row { Action("Editar", { edit = n.id }, kind = Kind.Ghost, icon = "edit", tall = false); Action("Borrar", { drop = n.id }, kind = Kind.Ghost, icon = "trash", tall = false) } } }
    }
    if (drop.isNotEmpty()) Confirm("Borrar nota", "No se puede deshacer.", "Borrar", { drop = "" }, true) { model.act("deleteNote", args("noteId" to drop)); drop = "" }
    edit?.let { id -> Sheet(if (id.isEmpty()) "Nueva nota" else "Editar nota", { edit = null }) {
        var text by rememberSaveable { mutableStateOf(list.find { it.id == id }?.text.orEmpty()) }
        Input("Nota", text, { text = it }, max = 2000, lines = 4); Action("Guardar nota", { model.act("saveNote", if (id.isEmpty()) args("text" to text) else args("text" to text, "noteId" to id), "Nota guardada") { edit = null } }, Modifier.fillMaxWidth(), Kind.Main, text.isNotBlank())
    } }
}
