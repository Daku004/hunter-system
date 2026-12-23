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
                Dim(n.info)
                if (n.reportId != null) Action("Ver informe", { nav.open("report:${n.reportId}") }, Modifier.fillMaxWidth(), if (h.proposal == null) Kind.Main else Kind.Normal)
                Evaluate(n.programId, n.action, nav, if (n.reportId == null) Kind.Main else Kind.Ghost)
            }
            n != null -> Next(n, nav)
            !h.active && h.proposal == null -> Panel("Sin plan activo") { Dim("Genera un plan a partir de tu perfil para empezar."); Action("Generar un plan", { model.act("propose") { nav.open("proposal") } }, Modifier.fillMaxWidth(), Kind.Main) }
        }
        h.backup?.let { Note(Notice("info", "$it Guarda uno de vez en cuando: si pierdes el teléfono, es la única copia.")) { Action("Guardar respaldo", { nav.open("transfer") }, tall = false) } }
        Panel("Misiones de hoy") { h.missions.forEach { key(it.id) { MissionRow(it) } }; Action("Todas las misiones y el rango", { nav.open("missions") }, Modifier.fillMaxWidth(), Kind.Ghost, tall = false) }
        h.goal?.let { g -> Panel("Metas del mes") { Text(g.text); Meter(g.done, g.total, "Sesiones del ciclo", Ink.arcane); Dim("${g.done} de ${g.total} sesiones del ciclo", small = true); Bullets(g.targets) } }
        Panel("Tu progreso") { Stats(h.stats) }
    }
}

@Composable fun MissionRow(m: Mission, count: Boolean = false) {
    val model = LocalModel.current; var busy by remember { mutableStateOf(false) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.width(24.dp)) { if (m.done) Icon("check", color = Ink.good) else Icon("clock", color = Ink.dim) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Text(m.title, Modifier.weight(1f), fontWeight = FontWeight.Medium); Dim("${m.xp} XP", small = true) }
            Dim(m.detail, small = true); if (count && m.need > 1) { Meter(m.now, m.need, m.title, if (m.done) Ink.good else Ink.arc); Dim("${m.now.coerceAtMost(m.need)} de ${m.need}", small = true) }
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

@Composable fun Fit(n: Notice, nav: Nav) { val model = LocalModel.current; Note(n) { if (n.tone == "warn") Action("Generar plan para este gimnasio", { model.act("propose") { nav.open("proposal") } }, tall = false) } }

/** Ejercicios de un día. Con `onEdit` se pueden cambiar. */
@Composable fun Items(items: List<PlanItem>, onEdit: ((PlanItem) -> Unit)? = null) = items.forEachIndexed { i, x ->
    var open by rememberSaveable(x.id) { mutableStateOf(false) }
    if (i > 0) HorizontalDivider()
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Figure(x.exerciseId, x.name, Modifier.size(60.dp), thumb = true)
        Column(Modifier.weight(1f)) {
            Text(x.name, fontWeight = FontWeight.Medium); FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Text(x.dose); Text(x.load, color = if (x.open) Ink.warn else Ink.arc) }
            Dim(x.detail, small = true); if (x.missing.isNotEmpty()) Text(x.missing, color = Ink.warn, style = MaterialTheme.typography.bodySmall)
        }
        if (onEdit != null) Action("", { onEdit(x) }, kind = Kind.Ghost, icon = "edit", tall = false, description = "Editar ${x.name}") else Action("Ver", { open = true }, kind = Kind.Ghost, tall = false, description = "Ver técnica de ${x.name}")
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

/** Crea el informe del ciclo y la propuesta siguiente. El plan en marcha no cambia. */
@Composable fun Evaluate(programId: String, label: String, nav: Nav, kind: Kind, ask: String? = null) {
    val model = LocalModel.current; var busy by remember { mutableStateOf(false) }; var asking by rememberSaveable { mutableStateOf(false) }
    fun go() { asking = false; busy = true; model.act("evaluate", args("programId" to programId), quiet = true, failed = { busy = false }) { busy = false; val id = it.result.getValue("reportId").jsonPrimitive.content; model.earned = it.notices; model.earnedBy = id; nav.open("report:$id") } }
    Action(if (busy) "Analizando…" else label, { if (ask != null) asking = true else go() }, Modifier.fillMaxWidth(), kind, !busy)
    if (asking) Confirm("Evaluar antes de tiempo", ask.orEmpty(), "Evaluar ahora", { asking = false }) { go() }
}
