package app.hunter.system.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.hunter.system.Nav
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

@Composable fun HomeScreen(nav: Nav) {
    val model = LocalModel.current; val h = load<Home>("home")?.value ?: return
    Page(h.alias) {
        Panel(hot = true) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Text("Nivel ${h.level}", color = Ink.arc, style = MaterialTheme.typography.titleMedium); Text("Rango ${h.rank}", style = MaterialTheme.typography.titleMedium) }
            Meter(h.xp, h.xpNeed, "Experiencia hacia el siguiente nivel"); Dim("${h.xp} de ${h.xpNeed} XP", small = true)
        }
        h.proposal?.let { Panel("Tienes una propuesta de plan", hot = true) { Dim("«$it» espera tu revisión. Nada cambia hasta que la apruebes."); Action("Revisar propuesta", { nav.open("proposal") }, Modifier.fillMaxWidth(), Kind.Main) } }
        h.fit?.let { Fit(it, nav) }
        val n = h.next
        when {
            n?.kind == "finished" -> Panel(n.title, hot = true) {
                Dim("La evaluación mensual todavía se hace en la web. Pasa allí tus datos, evalúa el ciclo y trae de vuelta el plan nuevo.")
                Action("Pasar datos", { nav.open("transfer") }, Modifier.fillMaxWidth(), Kind.Main)
            }
            n != null -> Next(n, nav)
            !h.active && h.proposal == null -> Panel("Sin plan activo") { Dim("Genera un plan a partir de tu perfil para empezar."); Action("Generar un plan", { model.act("propose") { nav.open("proposal") } }, Modifier.fillMaxWidth(), Kind.Main) }
        }
        Panel("Misiones de hoy") { h.missions.forEach { key(it.id) { MissionRow(it) } } }
        Panel("Tu progreso") { h.stats.chunked(2).forEach { pair -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { pair.forEach { (label, value) -> Column(Modifier.weight(1f)) { Text(value, style = MaterialTheme.typography.headlineSmall); Dim(label, small = true) } } } } }
    }
}

@Composable private fun MissionRow(m: Mission) {
    val model = LocalModel.current; var busy by remember { mutableStateOf(false) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.width(24.dp)) { if (m.done) Icon("check", color = Ink.good) else Icon("clock", color = Ink.dim) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Text(m.title, Modifier.weight(1f), fontWeight = FontWeight.Medium); Dim("${m.xp} XP", small = true) }
            Dim(m.detail, small = true)
            m.track?.let { t ->
                Column(Modifier.clearAndSetSemantics { contentDescription = "${m.title}: ${t.text}" }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) { t.days.forEach { d -> Box(Modifier.size(26.dp).border(1.dp, if (d.done) Ink.good else Ink.edge), Alignment.Center) { Text(d.letter, color = if (d.done) Ink.good else Ink.dim, style = MaterialTheme.typography.bodySmall) } } }
                    Dim(t.text, small = true)
                }
            }
            m.action?.let { Action(it, { busy = true; model.act("check", buildJsonObject { put("missionId", m.id) }, failed = { busy = false }) { busy = false } }, enabled = !busy, icon = "check", tall = false) }
        }
    }
}

@Composable private fun Next(n: NextSlot, nav: Nav) {
    val model = LocalModel.current; var busy by remember { mutableStateOf(false) }
    Panel(n.title, hot = n.hot) {
        Heading(n.name, MaterialTheme.typography.headlineSmall); Dim(n.date); Text(n.focus); Dim(n.info)
        n.notes.forEach { Note(it) }
        Action(n.action, {
            busy = true
            model.act("begin", buildJsonObject { put("programId", n.programId); put("slotId", n.slotId) }, failed = { busy = false }) { busy = false; nav.open("session:${it.result.getValue("sessionId").jsonPrimitive.content}") }
        }, Modifier.fillMaxWidth(), if (n.hot || n.action == "Continuar") Kind.Main else Kind.Normal, !busy, "play")
        Folding("Ver ejercicios") { Items(n.day) }
    }
}

@Composable private fun Fit(n: Notice, nav: Nav) { val model = LocalModel.current; Note(n) { if (n.tone == "warn") Action("Generar plan para este gimnasio", { model.act("propose") { nav.open("proposal") } }, tall = false) } }

@Composable private fun Items(items: List<PlanItem>) = items.forEachIndexed { i, x ->
    var open by rememberSaveable(x.exerciseId) { mutableStateOf(false) }
    if (i > 0) HorizontalDivider()
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Figure(x.exerciseId, x.name, Modifier.size(60.dp), thumb = true)
        Column(Modifier.weight(1f)) {
            Text(x.name, fontWeight = FontWeight.Medium); FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Text(x.dose); Text(x.load, color = if (x.open) Ink.warn else Ink.arc) }
            Dim(x.detail, small = true); if (x.missing.isNotEmpty()) Text(x.missing, color = Ink.warn, style = MaterialTheme.typography.bodySmall)
        }
        Action("Ver", { open = true }, kind = Kind.Ghost, tall = false, description = "Ver técnica de ${x.name}")
    }
    if (open) Technique(x.exerciseId) { open = false }
}

/** Técnica de un ejercicio: ilustración, pasos y errores. */
@Composable fun Technique(exerciseId: String, onClose: () -> Unit) {
    val e = load<ExerciseInfo>("exercise", remember(exerciseId) { buildJsonObject { put("exerciseId", exerciseId) } }, exerciseId)?.value ?: return
    Sheet(e.name, onClose) {
        Figure(exerciseId, e.name, Modifier.fillMaxWidth().height(180.dp)); Dim(e.sub); if (e.description.isNotEmpty()) Text(e.description)
        if (e.steps.isNotEmpty()) { Heading("Ejecución"); Bullets(e.steps, true) }
        if (e.mistakes.isNotEmpty()) { Heading("Errores frecuentes"); Bullets(e.mistakes) }
    }
}

@Composable fun PlanScreen(nav: Nav) {
    val out = load<PlanView>("plan") ?: return
    val p = out.value ?: return Page("Plan") { Panel { Dim("No tienes ningún plan activo."); Action("Ir a Hoy", { nav.reset() }) } }
    Page(p.name, p.sub) {
        Meter(p.done, p.total, "Sesiones del ciclo", Ink.arcane); Dim("${p.done} de ${p.total} sesiones del ciclo", small = true)
        if (p.detail.isNotEmpty()) Dim(p.detail); p.fit?.let { Fit(it, nav) }
        Panel("Esta semana") { p.schedule.forEach { s -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Column(Modifier.weight(1f)) { Text(s.name, fontWeight = FontWeight.Medium); Dim(s.date, small = true) }; Text(s.state, color = if (s.done) Ink.good else Ink.dim) } } }
        p.days.forEach { d -> Panel(d.title) { Dim(d.detail); Folding("Ver ejercicios") { Items(d.items) } } }
        Dim("Para editar el plan o mover sesiones, usa la web y pasa aquí los cambios.", small = true)
    }
}

@Composable fun ProposalScreen(nav: Nav) {
    val model = LocalModel.current; val out = load<ProposalView>("proposal") ?: return
    val p = out.value ?: return Page("Propuesta", back = nav::back) { Panel { Dim("No hay ninguna propuesta pendiente."); Action("Volver", nav::back) } }
    var chosen by rememberSaveable(p.id) { mutableStateOf("") }; val start = p.starts.find { it.iso == chosen }?.iso ?: p.start
    var ask by rememberSaveable { mutableStateOf("") }; var busy by remember { mutableStateOf(false) }
    fun approve() { ask = ""; busy = true; model.act("approve", buildJsonObject { put("programId", p.id); put("startDate", start) }, "Plan activado", failed = { busy = false }) { nav.reset() } }
    Page(p.name, p.sub, nav::back) {
        Note(Notice("info", "Es una propuesta: revísala y apruébala cuando te convenza.")); p.fit?.let { Fit(it, nav) }
        p.warnings.forEach { Note(Notice("warn", it)) }
        if (p.changes.isNotEmpty()) Panel("Cambios incluidos") { p.changes.forEach { Text(it.title, fontWeight = FontWeight.Medium); Dim(it.detail) }; Dim("En la web puedes descartar cambios sueltos o editar los ejercicios.", small = true) }
        Panel("Las 4 semanas") { p.phases.forEach { Column { Text(it.title, style = MaterialTheme.typography.titleSmall); Dim(it.detail) } } }
        p.days.forEach { d -> Panel(d.title) { Dim(d.detail); Items(d.items) } }
        Panel("Metas del mes") { Bullets(p.targets) }
        Panel("Recuperación") { Bullets(p.recovery) }
        Panel("Aprobar plan", hot = true) {
            Group("¿Cuándo empiezas?") { Chips(p.starts.map { Option(it.iso, it.name) }, listOf(start)) { chosen = it } }
            Dim("Las recomendaciones son orientativas y no sustituyen a un entrenador ni a un profesional sanitario.", small = true)
            Action("Aprobar y empezar", { if (p.replaces != null) ask = "approve" else approve() }, Modifier.fillMaxWidth(), Kind.Main, !busy)
            Action("Rechazar propuesta", { ask = "reject" }, Modifier.fillMaxWidth(), Kind.Danger, !busy)
        }
    }
    if (ask == "approve") Confirm("Sustituir el plan actual", p.replaces.orEmpty(), "Sustituir", { ask = "" }) { approve() }
    if (ask == "reject") Confirm("Rechazar propuesta", "Se archiva sin activarla. Podrás generar otra desde Hoy.", "Rechazar", { ask = "" }, true) { ask = ""; model.act("reject", buildJsonObject { put("programId", p.id) }) { nav.reset() } }
}
