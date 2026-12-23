package app.hunter.system.ui

import androidx.compose.foundation.*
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

@Composable fun toneColor(tone: String) = when (tone) { "good" -> Ink.good; "warn" -> Ink.warn; "bad" -> Ink.bad; "arc" -> Ink.arc; else -> Ink.dim }

@Composable fun PlanScreen(nav: Nav) {
    val model = LocalModel.current; var week by rememberSaveable { mutableIntStateOf(0) }
    val out = load<PlanView>("plan", if (week == 0) args() else args("week" to week)) ?: return
    val p = out.value ?: return Page("Plan") { Panel { Dim("No tienes ningún plan activo."); Action("Generar un plan", { model.act("propose") { nav.open("proposal") } }, Modifier.fillMaxWidth(), Kind.Main) } }
    Page(p.name, p.sub) {
        Meter(p.done, p.total, "Sesiones del ciclo", Ink.arcane); Dim("${p.done} de ${p.total} sesiones del ciclo", small = true)
        Action("Calendario: mover u omitir sesiones", { nav.open("calendar") }, Modifier.fillMaxWidth(), icon = "cal")
        p.fit?.let { Fit(it, nav) }
        if (p.ended) Panel("Ciclo terminado", hot = true) { Dim("Analiza tus registros y prepara el siguiente mes."); Evaluate(p.id, if (p.reportId == null) "Hacer evaluación mensual" else "Repetir evaluación", nav, if (p.reportId == null) Kind.Main else Kind.Normal) }
        Panel("Semana") {
            Chips(p.weeks.map { if (it.id == p.now) it.copy(detail = "${it.detail} · ahora") else it }, listOf(p.week)) { week = it.toInt() }
            if (p.detail.isNotEmpty()) Dim(p.detail)
            p.schedule.forEach { s -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Column(Modifier.weight(1f)) { Text(s.name, fontWeight = FontWeight.Medium); Dim(s.date, small = true) }; Text(s.state, color = if (s.done) Ink.good else Ink.dim) } }
        }
        p.days.forEach { d -> key(d.id) { Panel(d.title) { Dim(d.detail); Folding("Ver y editar ejercicios") { EditableDay(p.id, d) } } } }
        if (!p.ended) Panel("Evaluación mensual") { Dim("Crea un informe con tus registros y propone el siguiente ciclo. Tu plan actual no cambia hasta que apruebes el nuevo."); Evaluate(p.id, "Evaluar antes de terminar", nav, Kind.Normal, p.early) }
        p.reportId?.let { Action("Ver informe del ciclo", { nav.open("report:$it") }, Modifier.fillMaxWidth(), Kind.Ghost) }
        if (p.edits.isNotEmpty()) Panel { Folding("Registro de cambios (${p.edits.size})") { p.edits.forEach { Column { Text(it.title); Dim(it.detail, small = true) } } } }
    }
}

/** Ejercicios de un día del plan o de la propuesta, con edición. */
@Composable private fun ColumnScope.EditableDay(programId: String, d: DayPlan) {
    var editing by rememberSaveable { mutableStateOf("") }; var adding by rememberSaveable { mutableStateOf(false) }; val model = LocalModel.current
    Items(d.items) { editing = it.id }
    Action("Añadir ejercicio", { adding = true }, Modifier.fillMaxWidth(), Kind.Ghost, icon = "plus", tall = false)
    if (editing.isNotEmpty()) ItemSheet(programId, d.id, editing) { editing = "" }
    if (adding) PickSheet("Añadir a ${d.title}", programId, d.id, null, { adding = false }) { x -> model.act("putItem", args("programId" to programId, "dayId" to d.id, "exerciseId" to x.id), "${x.name} añadido") { adding = false } }
}

@Composable private fun ItemSheet(programId: String, dayId: String, itemId: String, onClose: () -> Unit) {
    val model = LocalModel.current; val at = arrayOf<Pair<String, Any?>>("programId" to programId, "dayId" to dayId, "itemId" to itemId)
    val out = load<ItemView>("planItem", args(*at), itemId) ?: return; val v = out.value ?: return LaunchedEffect(Unit) { onClose() }
    val f = form(v.form, itemId); var panel by rememberSaveable { mutableStateOf("") }; val d = f.now
    if (panel == "swap") return PickSheet("Cambiar ${v.name}", programId, dayId, itemId, { panel = "" }) { x -> model.act("putItem", args(*at, "exerciseId" to x.id), "Cambiado por ${x.name}") { onClose() } }
    Sheet(v.name, onClose) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action("Ver técnica", { panel = "info" }, Modifier.weight(1f), tall = false); Action("Cambiar", { panel = "swap" }, Modifier.weight(1f), icon = "swap", tall = false, description = "Cambiar por otro ejercicio") }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Input("Series", d.sets, { f.edit { copy(sets = it) } }, Modifier.weight(1f), keyboard = KeyboardType.Number, max = 2); Input("Descanso (s)", d.rest, { f.edit { copy(rest = it) } }, Modifier.weight(1f), keyboard = KeyboardType.Number, max = 3)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Input(v.min, d.repMin, { f.edit { copy(repMin = it) } }, Modifier.weight(1f), keyboard = KeyboardType.Number, max = 3); Input(v.max, d.repMax, { f.edit { copy(repMax = it) } }, Modifier.weight(1f), keyboard = KeyboardType.Number, max = 3)
        }
        Input(v.weight, d.weight, { f.edit { copy(weight = it) } }, hint = "Vacío: lo eliges en la sesión.", keyboard = KeyboardType.Decimal, max = 7)
        Input("Nota", d.note, { f.edit { copy(note = it) } }, max = 500, lines = 2)
        Action("Guardar cambios", { model.act("saveItem", args(*at, "form" to reader.encodeToJsonElement(ItemForm.serializer(), d))) { onClose() } }, Modifier.fillMaxWidth(), Kind.Main)
        HorizontalDivider()
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Action("Subir", { model.act("moveItem", args(*at, "dir" to -1)) }, Modifier.weight(1f), enabled = !v.first, icon = "up", tall = false); Action("Bajar", { model.act("moveItem", args(*at, "dir" to 1)) }, Modifier.weight(1f), enabled = !v.last, icon = "down", tall = false)
        }
        Action("Quitar del plan", { panel = "remove" }, Modifier.fillMaxWidth(), Kind.Danger, !v.only, "trash", false)
        if (v.only) Dim("Es el único ejercicio de este día: puedes cambiarlo por otro.", small = true)
    }
    if (panel == "info") Technique(v.exerciseId) { panel = "" }
    if (panel == "remove") Confirm("Quitar ${v.name}", "Deja de aparecer en este día del plan. Lo que ya has entrenado se conserva.", "Quitar", { panel = "" }, true) { panel = ""; model.act("removeItem", args(*at), "Ejercicio quitado") { onClose() } }
}

@Composable private fun PickSheet(title: String, programId: String, dayId: String, itemId: String?, onClose: () -> Unit, onPick: (PickCard) -> Unit) = Sheet(title, onClose, scroll = false) {
    val v = load<PickView>("pick", if (itemId == null) args("programId" to programId, "dayId" to dayId) else args("programId" to programId, "dayId" to dayId, "itemId" to itemId))?.value ?: return@Sheet
    var query by rememberSaveable { mutableStateOf("") }; var all by rememberSaveable { mutableStateOf(false) }
    val found = remember(query, v) { v.list.filter { matches(query, "${it.name} ${it.sub}") } }; val hidden = found.count { it.warn.isNotEmpty() }
    Input("Buscar por nombre, músculo o equipo", query, { query = it })
    @Composable fun Card(x: PickCard) = Row(Modifier.fillMaxWidth().clickable { onPick(x) }.padding(vertical = 6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Figure(x.id, x.name, Modifier.size(52.dp), true); Column { Text(x.name, fontWeight = FontWeight.Medium); Dim(x.sub, small = true); if (x.warn.isNotEmpty()) Text(x.warn, color = Ink.warn, style = MaterialTheme.typography.bodySmall) } }
    LazyColumn(Modifier.fillMaxWidth()) {
        if (query.isBlank() && v.suggested.isNotEmpty()) { item { Heading("Alternativas equivalentes") }; items(v.suggested, { "s-${it.id}" }) { Card(it) }; item { Spacer(Modifier.height(8.dp)); Heading("Todo el catálogo") } }
        items(found.filter { all || it.warn.isEmpty() }, { it.id }) { Card(it) }
        if (found.isEmpty()) item { Dim("Ningún ejercicio coincide.") }
        if (hidden > 0) item { Action(if (all) "Ocultar los que no encajan" else "Mostrar $hidden que no encajan con tu perfil o tu gimnasio", { all = !all }, Modifier.fillMaxWidth(), Kind.Ghost) }
    }
}

@Composable fun ProposalScreen(nav: Nav) {
    val model = LocalModel.current; val out = load<ProposalView>("proposal") ?: return
    val p = out.value ?: return Page("Propuesta", back = nav::back) { Panel { Dim("No hay ninguna propuesta pendiente."); Action("Volver", nav::back) } }
    var chosen by rememberSaveable(p.id) { mutableStateOf("") }; val start = p.starts.find { it.iso == chosen } ?: p.starts.first { it.iso == p.start }
    var ask by rememberSaveable { mutableStateOf("") }; var busy by remember { mutableStateOf(false) }
    fun approve() { ask = ""; busy = true; model.act("approve", args("programId" to p.id, "startDate" to start.iso), "Plan activado", failed = { busy = false }) { nav.reset() } }
    Page(p.name, p.sub, nav::back) {
        Note(Notice("info", "Es una propuesta: revísala y apruébala cuando te convenza.")); p.fit?.let { Fit(it, nav) }
        p.warnings.forEach { Note(Notice("warn", it)) }
        p.reportId?.let { Action("Ver el informe del ciclo anterior", { nav.open("report:$it") }, Modifier.fillMaxWidth(), Kind.Ghost) }
        if (p.changes.isNotEmpty()) Panel("Cambios propuestos") {
            if (p.open) Dim("Desmarca los que no quieras. El plan se actualiza al momento.")
            Rows(p.changes) { x -> Row(Modifier.padding(vertical = 8.dp), Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) { Text(x.type, color = Ink.arc, style = MaterialTheme.typography.bodySmall); Text(x.title, fontWeight = FontWeight.Medium); Dim(x.detail) }
                if (!x.fixed) Chip(if (x.accepted) "Sí" else "No", x.accepted, { model.act("toggleChange", args("programId" to p.id, "changeId" to x.id, "accepted" to !x.accepted)) }, Modifier.align(Alignment.CenterVertically).semantics { contentDescription = "Aplicar: ${x.title}" })
            } }
        } else if (p.evaluated) Panel("Cambios propuestos") { Dim("El sistema no propone cambios: mantén el plan y sigue registrando.") }
        if (p.keep.isNotEmpty()) Panel { Folding("Lo que se mantiene y por qué (${p.keep.size})") { p.keep.forEach { Column { Text(it.title, fontWeight = FontWeight.Medium); Dim(it.detail) } } } }
        Panel("Las 4 semanas") { p.phases.forEach { Column { Text(it.title, style = MaterialTheme.typography.titleSmall); Dim(it.detail) } } }
        p.days.forEach { d -> key(d.id) { Panel(d.title) { Dim(d.detail); EditableDay(p.id, d) } } }
        Panel("Metas del mes") { Bullets(p.targets) }
        Panel("Recuperación") { Bullets(p.recovery) }
        Panel("Aprobar plan", hot = true) {
            Select("¿Cuándo empiezas?", p.starts.map { Option(it.iso, it.name) }, start.iso, "El ciclo terminaría el ${start.end}.") { chosen = it }
            Dim("Las recomendaciones son orientativas y no sustituyen a un entrenador ni a un profesional sanitario.", small = true)
            Action("Aprobar y empezar", { if (p.replaces != null) ask = "approve" else approve() }, Modifier.fillMaxWidth(), Kind.Main, !busy)
            Action("Rechazar propuesta", { ask = "reject" }, Modifier.fillMaxWidth(), Kind.Danger, !busy)
        }
        Action("Generar desde cero con mi perfil", { ask = "fresh" }, Modifier.fillMaxWidth(), Kind.Ghost); Action("Cambiar mi perfil", { nav.open("profile") }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
    when (ask) {
        "approve" -> Confirm("Sustituir el plan actual", p.replaces.orEmpty(), "Sustituir", { ask = "" }) { approve() }
        "fresh" -> Confirm("Generar desde cero", "Esta propuesta y los cambios que le hayas hecho se sustituyen por una nueva a partir de tu perfil y tu gimnasio.", "Generar", { ask = "" }) { ask = ""; model.act("propose", done = "Propuesta nueva lista") }
        "reject" -> Confirm("Rechazar propuesta", "Se archiva sin activarla. Podrás generar otra desde Hoy.", "Rechazar", { ask = "" }, true) { ask = ""; model.act("reject", args("programId" to p.id)) { nav.reset() } }
    }
}

// ── Calendario
private val looks = mapOf("completada" to ("check" to "good"), "parcial" to ("minus" to "warn"), "activa" to ("play" to "arc"), "omitida" to ("x" to "dim"), "hoy" to ("target" to "arc"), "pendiente" to ("clock" to "arc"), "atrasada" to ("alert" to "bad"))

@Composable fun CalendarScreen(nav: Nav) {
    val model = LocalModel.current; var month by rememberSaveable { mutableStateOf("") }; var day by rememberSaveable { mutableStateOf("") }; var act by rememberSaveable { mutableStateOf("") }
    val v = load<CalendarView>("calendar", if (month.isEmpty()) args() else args("month" to month))?.value ?: return
    val sel = day.ifEmpty { v.today }; val cell = v.cells.find { it.iso == sel }
    Page("Calendario", back = nav::back) {
        Panel {
            Row(verticalAlignment = Alignment.CenterVertically) { Action("", { month = v.prev; day = v.prev }, kind = Kind.Ghost, icon = "left", tall = false, description = "Mes anterior"); Box(Modifier.weight(1f), Alignment.Center) { Heading(v.title) }; Action("", { month = v.next; day = v.next }, kind = Kind.Ghost, icon = "right", tall = false, description = "Mes siguiente") }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(Modifier.clearAndSetSemantics {}) { v.letters.forEach { Box(Modifier.weight(1f), Alignment.Center) { Dim(it, small = true) } } }
                v.cells.chunked(7).forEach { week -> Row { week.forEach { c ->
                    Column(Modifier.weight(1f).heightIn(min = 52.dp).background(if (c.iso == sel) Ink.picked else Color.Transparent).border(1.dp, if (c.iso == sel) Ink.arc else if (c.today) Color(0xFF4A6BB8) else Color.Transparent).selectable(c.iso == sel) { day = c.iso }.clearAndSetSemantics { contentDescription = c.label }.padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("${c.day}", color = if (c.out) Ink.dim.copy(alpha = .45f) else if (c.today) Ink.arc else Ink.text, fontWeight = if (c.today) FontWeight.Bold else null)
                        Row { c.items.take(2).forEach { looks[it.state]?.let { (icon, tone) -> Icon(icon, 16.dp, toneColor(tone)) } }; if (c.evaluation) Icon("trophy", 16.dp, Ink.arcane) }
                    }
                } } }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) { listOf("completada" to "Completada", "parcial" to "Parcial", "pendiente" to "Pendiente", "atrasada" to "Sin hacer", "omitida" to "Omitida").forEach { (k, label) -> looks.getValue(k).let { (icon, tone) -> Row(verticalAlignment = Alignment.CenterVertically) { Icon(icon, 16.dp, toneColor(tone)); Spacer(Modifier.width(4.dp)); Dim(label, small = true) } } } }
        }
        if (cell != null) Panel(cell.title) {
            if (cell.text.isNotEmpty()) Dim(cell.text)
            cell.items.forEach { x -> Column(Modifier.fillMaxWidth().border(1.dp, Ink.edge).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Heading(x.name); Text(x.label, color = toneColor(looks[x.state]?.second ?: "dim")); if (x.note.isNotEmpty()) Dim(x.note, small = true)
                if (x.sessionId != null) Action(if (x.live) "Continuar" else "Ver resultados", { nav.open(if (x.live) "session:${x.sessionId}" else "record:${x.sessionId}") }, tall = false)
                if (x.recover) Action("Recuperar", { model.act("skipSlot", args("programId" to x.programId, "slotId" to x.slotId), "Sesión recuperada") }, tall = false)
                if (x.start) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Action("Empezar", { model.act("begin", args("programId" to x.programId, "slotId" to x.slotId)) { nav.open("session:${it.result.getValue("sessionId").jsonPrimitive.content}") } }, Modifier.weight(1f), Kind.Main, tall = false)
                    Action("Mover u omitir", { act = "${x.programId} ${x.slotId}" }, Modifier.weight(1f), tall = false)
                }
            } }
        }
        if (v.week != null) Action("Cambiar mis días de entrenamiento", { act = "days" }, Modifier.fillMaxWidth())
    }
    if (act == "days") v.week?.let { w ->
        var days by rememberSaveable { mutableStateOf(w.chosen) }
        Sheet("Cambiar mis días", { act = "" }) {
            Dim("Elige ${w.count} ${if (w.count == 1) "día" else "días"} para las sesiones que quedan. Lo ya hecho no cambia. Para entrenar más o menos días, edita tu perfil.")
            Chips(w.days.mapIndexed { i, x -> Option("$i", x) }, days.map { "$it" }, false) { val n = it.toInt(); days = if (n in days) days - n else (days + n).sorted() }
            Action("Aplicar (${days.size} de ${w.count})", { model.act("weekdays", args("days" to days), "Calendario actualizado") { act = "" } }, Modifier.fillMaxWidth(), Kind.Main, days.size == w.count)
        }
    } else if (act.isNotEmpty()) {
        val (programId, slotId) = act.split(' '); val slot = arrayOf<Pair<String, Any?>>("programId" to programId, "slotId" to slotId); var to by rememberSaveable { mutableStateOf("") }
        Sheet("Mover u omitir sesión", { act = "" }) {
            Select("Nueva fecha", v.moves, to, none = "Elige un día") { to = it }
            v.moves.find { it.id == to }?.detail?.takeIf { it.isNotEmpty() }?.let { Note(Notice("warn", "Ese día ya tiene otra sesión. Es mejor dejar espacio para recuperarte.")) }
            Action("Mover a esta fecha", { model.act("moveSlot", args(*slot, "date" to to), "Sesión movida") { month = to; day = to; act = "" } }, Modifier.fillMaxWidth(), Kind.Main, to.isNotEmpty())
            HorizontalDivider(); Text("¿Prefieres no hacerla?")
            Action("Omitir por molestia, enfermedad o recuperación", { model.act("skipSlot", args(*slot, "reason" to "salud"), "Descanso anotado. No afecta a tu racha.") { act = "" } }, Modifier.fillMaxWidth())
            Action("Omitir por otro motivo", { model.act("skipSlot", args(*slot, "reason" to "otro"), "Sesión omitida") { act = "" } }, Modifier.fillMaxWidth())
            Dim("Descansar por salud no reduce tu cumplimiento ni rompe tu racha.", small = true)
        }
    }
}

@Composable fun ReportScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val r = load<ReportView>("report", args("reportId" to id), id)?.value ?: return
    Page("Informe mensual", r.sub, nav::back) {
        if (r.pending) Panel("Siguiente ciclo", hot = true) { Dim("Ya hay una propuesta basada en este informe. Nada cambia hasta que la apruebes."); Action("Revisar propuesta", { nav.open("proposal") }, Modifier.fillMaxWidth(), Kind.Main) }
        if (model.earnedBy == id && model.earned.isNotEmpty()) Panel("Recompensas") { Bullets(model.earned) }
        Panel { Stats(r.stats) }
        r.fatigue?.let { Note(Notice("warn", it)) }
        if (r.highlights.isNotEmpty()) Panel("Lo mejor del mes") { Bullets(r.highlights) }
        if (r.attention.isNotEmpty()) Panel("A tener en cuenta") { Bullets(r.attention) }
        if (r.recommendations.isNotEmpty()) Panel("Recomendaciones") { Bullets(r.recommendations) }
        if (r.muscles.isNotEmpty()) Panel("Series por músculo") { r.muscles.forEach { Bar(it, Ink.arc) } }
        Panel("Ejercicio a ejercicio") { Rows(r.analyses) { a -> Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(a.name, fontWeight = FontWeight.Medium); Text(a.verdict, color = toneColor(a.tone)); Dim("Primera sesión: ${a.first}", small = true); Dim("Última sesión: ${a.last}", small = true); a.comments.forEach { Text(it, style = MaterialTheme.typography.bodySmall) }
        } } }
        if (r.records.isNotEmpty()) Panel("Récords del ciclo") { Rows(r.records) { Line(it.name, it.detail, it.value) } }
    }
}
