package app.hunter.system.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import app.hunter.system.Nav
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*

/** Respuestas del alta tal como se escriben. Se conservan si Android cierra la aplicación a medias. */
@Serializable data class Draft(
    val alias: String = "", val age: String = "", val unit: String = "kg", val weight: String = "", val height: String = "", val sex: String = "", val level: String = "principiante", val months: Int = 0, val structured: Boolean = false,
    val goals: List<String> = emptyList(), val muscles: List<String> = emptyList(), val days: List<Int> = emptyList(), val minutes: Int = 60, val gear: List<String> = emptyList(), val gym: String = "Gimnasio principal",
    val limits: Map<String, Int> = emptyMap(), val limitNotes: String = "", val avoid: List<String> = emptyList(), val avoidExercises: List<String> = emptyList(), val preferExercises: List<String> = emptyList(),
) {
    /** Lo que no es un número se envía como -1 para que el motor lo señale. */
    private fun number(s: String) = if (s.isBlank()) null else s.trim().replace(',', '.').toDoubleOrNull() ?: -1.0
    private fun JsonObjectBuilder.list(key: String, l: List<String>) = putJsonArray(key) { l.forEach(::add) }
    fun check() = buildJsonObject { put("alias", alias); number(age)?.let { put("age", it) }; number(height)?.let { put("heightCm", it) }; number(weight)?.let { put("weight", it) }; put("unit", unit); list("goals", goals); putJsonArray("trainingDays") { days.forEach { add(it) } } }
    fun setup(kg: Double?) = buildJsonObject {
        put("gymName", gym); list("gear", gear)
        putJsonObject("profile") {
            put("alias", alias); put("age", number(age)); number(height)?.let { put("heightCm", it) }; kg?.let { put("bodyWeightKg", it) }; if (sex.isNotEmpty()) put("sex", sex)
            put("unit", unit); put("experience", level); put("trainingMonths", months); put("structuredBefore", structured); list("goals", goals); list("priorityMuscles", muscles); putJsonArray("trainingDays") { days.forEach { add(it) } }; put("sessionMinutes", minutes)
            putJsonArray("equipment") {}; putJsonObject("limitations") { limits.forEach { (k, v) -> put(k, v) } }; put("limitationNotes", limitNotes); list("avoidTags", avoid); list("avoidExercises", avoidExercises); list("preferExercises", preferExercises)
        }
    }
}
private typealias Edit = (Draft.() -> Draft) -> Unit
private val steps = listOf("Identidad", "Experiencia", "Objetivos", "Disponibilidad", "Límites y gustos")
private val times = listOf(0 to "Empiezo ahora", 3 to "Unos 3 meses", 6 to "Unos 6 meses", 12 to "Alrededor de 1 año", 24 to "Unos 2 años", 48 to "Unos 4 años", 84 to "7 años o más").map { (n, t) -> Option("$n", t) }
private fun <T> List<T>.toggle(x: T) = if (x in this) this - x else this + x

/** Alta en cinco pasos, o traer los datos de otro equipo. `onDone` recibe si hay una propuesta que revisar. */
@Composable fun SetupScreen(onDone: (Boolean) -> Unit) {
    val model = LocalModel.current; val scope = rememberCoroutineScope()
    var saved by rememberSaveable { mutableStateOf(Json.encodeToString(Draft())) }
    val d = remember(saved) { Json.decodeFromString<Draft>(saved) }
    fun edit(change: Draft.() -> Draft) { saved = Json.encodeToString(Json.decodeFromString<Draft>(saved).change()) }
    var step by rememberSaveable { mutableIntStateOf(0) }; var tried by rememberSaveable { mutableStateOf(false) }; var busy by remember { mutableStateOf(false) }
    val options = load<Options>("options")?.value ?: return
    val check = load<ProfileCheck>("checkProfile", d.check())?.value
    fun wrong(c: ProfileCheck) = listOf(c.alias + c.age + c.height + c.weight, "", c.goals, c.days, "").indexOfFirst { it.isNotEmpty() }
    fun next() {
        if (busy) return
        busy = true
        scope.launch {
            // Se comprueba de nuevo: lo último escrito puede no haber llegado aún a la pantalla.
            val c = try { reader.decodeFromJsonElement<ProfileCheck>(model.hunter.view("checkProfile", d.check())) } catch (e: Exception) { busy = false; throw e }
            val bad = wrong(c)
            when {
                bad == step || (step == 4 && bad >= 0) -> { step = bad; tried = true; busy = false }
                step < 4 -> { step++; tried = false; busy = false }
                else -> model.act("setup", d.setup(c.kg), quiet = true, failed = { busy = false }) { onDone(true) }
            }
        }
    }
    BackHandler(step > 0) { step--; tried = false }

    Column(Modifier.fillMaxSize().imePadding()) {
        key(step) {
            Column(Modifier.weight(1f).statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (step == 0) {
                    Heading("Configura tu perfil de cazador", MaterialTheme.typography.headlineLarge)
                    Dim("Con estos datos se crea tu primer plan. Todo se guarda solo en este teléfono.")
                    Receive(first = true) { onDone(false) }
                    load<TransferView>("transfer")?.value?.undo?.let { date -> Panel("Recuperar lo anterior") { Dim("Hay una copia de tus datos del $date."); Action("Volver a esa copia", { model.undo(); onDone(false) }) } }
                }
                Meter(step + 1, 5, "Paso ${step + 1} de 5"); Dim("Paso ${step + 1} de 5")
                Panel(steps[step]) {
                    when (step) {
                        0 -> Identity(d, check, tried, ::edit)
                        1 -> Experience(d, options, ::edit)
                        2 -> Goals(d, options, check, tried, ::edit)
                        3 -> {
                            Days(d, options, check, tried, ::edit)
                            Group("Equipo disponible", "Empieza por una opción y quita o añade lo que corresponda. El plan solo usará lo que marques.") {
                                Chips(options.presets.map { Option(it.name, it.name) }, options.presets.filter { it.ids.toSet() == d.gear.toSet() }.map { it.name }) { name -> edit { copy(gear = options.presets.first { it.name == name }.ids, gym = if ("completo" in name) "Gimnasio principal" else "Casa") } }
                            }
                            options.gear.forEach { g -> val on = g.items.count { it.id in d.gear }; key(g.name) { HorizontalDivider(); Folding("${g.name} ($on de ${g.items.size})") { Chips(g.items, d.gear, false) { edit { copy(gear = gear.toggle(it)) } } } } }
                            Input("Nombre de este gimnasio", d.gym, { edit { copy(gym = it) } }, hint = "Los pesos e incrementos de cada equipo se configuran después en el Arsenal.", max = 60)
                        }
                        else -> Limits(d, options, ::edit)
                    }
                }
            }
        }
        Row(Modifier.navigationBarsPadding().padding(16.dp, 8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            if (step > 0) Action("Atrás", { step--; tried = false }, enabled = !busy)
            Action(if (step < 4) "Siguiente" else if (busy) "Creando…" else "Generar mi plan", ::next, Modifier.weight(1f), Kind.Main, !busy)
        }
    }
}

@Composable private fun Experience(d: Draft, options: Options, edit: Edit) {
    Group("¿Cuál es tu nivel?") { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { options.levels.forEach { o -> TallChoice(o.name, o.detail, d.level == o.id) { edit { copy(level = o.id) } } } } }
    Group("¿Cuánto tiempo llevas entrenando?") { Chips(times, listOf("${d.months}")) { edit { copy(months = it.toInt()) } } }
    Group("¿Has seguido antes una rutina estructurada?") { Chips(listOf(Option("si", "Sí"), Option("no", "No")), listOf(if (d.structured) "si" else "no")) { edit { copy(structured = it == "si") } } }
}
@Composable private fun Goals(d: Draft, options: Options, check: ProfileCheck?, tried: Boolean, edit: Edit) {
    val model = LocalModel.current
    Group("Objetivos", "El primero que elijas será el principal y define series, repeticiones y descansos.", check?.goals.takeIf { tried }) { Chips(options.goals.map { it.copy(detail = if (d.goals.firstOrNull() == it.id) "Principal" else "") }, d.goals, false) { edit { copy(goals = goals.toggle(it)) } } }
    Group("Grupos musculares prioritarios", "Opcional, hasta 3. Reciben algo más de trabajo.") { Chips(options.muscles, d.muscles, false) { if (it in d.muscles || d.muscles.size < 3) edit { copy(muscles = muscles.toggle(it)) } else model.say("Puedes elegir hasta 3 grupos.") } }
}
@Composable private fun Days(d: Draft, options: Options, check: ProfileCheck?, tried: Boolean, edit: Edit) {
    val n = d.days.size
    Group("¿Qué días prefieres entrenar?", if (n > 0) "$n ${if (n == 1) "día" else "días"} por semana" else null, check?.days.takeIf { tried || n > 6 }) { Chips(options.days.mapIndexed { i, x -> Option("$i", x) }, d.days.map { "$it" }, false) { edit { copy(days = days.toggle(it.toInt()).sorted()) } } }
    Group("Tiempo por sesión") { Chips(listOf(30, 45, 60, 75, 90).map { Option("$it", "$it min") }, listOf("${d.minutes}")) { edit { copy(minutes = it.toInt()) } } }
}
@Composable private fun Limits(d: Draft, options: Options, edit: Edit) {
    Note(Notice("info", "Todo es opcional. Si tienes una lesión o síntomas sin valorar, consulta con un profesional sanitario antes de entrenar."))
    Group("Zonas con lesión o molestia", "Toca una vez para «molestia leve» y dos para «limitación importante». El plan evitará los ejercicios que más las cargan.") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { options.joints.forEach { j -> val v = d.limits[j.id] ?: 0; Chip(j.name, v > 0, { edit { copy(limits = if (v == 2) limits - j.id else limits + (j.id to v + 1)) } }, detail = listOf("", "leve", "importante")[v], tone = if (v == 2) Ink.bad else Ink.arc) } }
    }
    Input("Detalles", d.limitNotes, { edit { copy(limitNotes = it) } }, hint = "Solo para ti; no se interpretan automáticamente.", max = 2000, lines = 2)
    Group("Movimientos que prefieres evitar") { Chips(options.tags, d.avoid, false) { edit { copy(avoid = avoid.toggle(it)) } } }
    Tastes("Ejercicios que quieres evitar", d.avoidExercises, d.preferExercises) { edit { copy(avoidExercises = it) } }
    Tastes("Ejercicios que prefieres", d.preferExercises, d.avoidExercises) { edit { copy(preferExercises = it) } }
}

/** El mismo perfil del alta, para cambiarlo. El plan en marcha solo cambia si se pide después. */
@Composable fun ProfileScreen(nav: Nav) {
    val model = LocalModel.current; val start = load<Draft>("profile")?.value ?: return; val options = load<Options>("options")?.value ?: return
    val f = form(start); val d = f.now; val edit: Edit = f.edit; val check = load<ProfileCheck>("checkProfile", d.check())?.value; var saved by rememberSaveable { mutableStateOf(false) }
    val wrong = check?.let { listOf(it.alias, it.age, it.height, it.weight, it.goals, it.days).firstOrNull { e -> e.isNotEmpty() } }
    Page("Perfil", back = nav::back) {
        Panel("Identidad") { Identity(d, check, true, edit) }; Panel("Experiencia") { Experience(d, options, edit) }; Panel("Objetivos") { Goals(d, options, check, true, edit) }; Panel("Disponibilidad") { Days(d, options, check, true, edit); Dim("El equipo se cambia en el Arsenal.", small = true) }; Panel("Límites y gustos") { Limits(d, options, edit) }
        if (wrong != null) Text(wrong, color = Ink.bad)
        Action("Guardar perfil", { model.act("saveProfile", args("profile" to d.setup(check?.kg).getValue("profile")), "Perfil guardado") { if (it.result["active"]?.jsonPrimitive?.booleanOrNull == true) saved = true else nav.back() } }, Modifier.fillMaxWidth(), Kind.Main, check != null && wrong == null)
    }
    if (saved) Sheet("¿Aplicarlo a tu plan?", { saved = false; nav.back() }) {
        Dim("Tu perfil ya está guardado. El plan en marcha sigue igual mientras no elijas otra cosa.")
        Action("Pedir una propuesta nueva", { model.act("propose") { saved = false; nav.replace("proposal") } }, Modifier.fillMaxWidth(), Kind.Main)
        Action("Solo mover lo pendiente a mis días", { model.act("weekdays", args("days" to d.days), "Calendario actualizado") { saved = false; nav.back() } }, Modifier.fillMaxWidth())
        Action("Dejar el plan como está", { saved = false; nav.back() }, Modifier.fillMaxWidth(), Kind.Ghost)
    }
}

@Composable private fun Identity(d: Draft, check: ProfileCheck?, tried: Boolean, edit: (Draft.() -> Draft) -> Unit) {
    Input("Nombre o alias", d.alias, { edit { copy(alias = it) } }, error = check?.alias.takeIf { tried })
    Input("Edad", d.age, { edit { copy(age = it) } }, hint = "Se usa para ajustar la intensidad.", error = check?.age.takeIf { tried }, keyboard = KeyboardType.Number, max = 3)
    Group("Unidad de peso") { Chips(listOf(Option("kg", "Kilogramos"), Option("lb", "Libras")), listOf(d.unit)) { edit { copy(unit = it) } } }
    Dim("Lo siguiente es opcional. El peso corporal y el sexo solo sirven para estimar cargas iniciales prudentes; sin ellos las calibrarás en tu primera sesión.")
    Input("Peso corporal (${d.unit})", d.weight, { edit { copy(weight = it) } }, error = check?.weight.takeIf { d.weight.length > 1 || tried }, keyboard = KeyboardType.Decimal, max = 6)
    Input("Estatura (cm)", d.height, { edit { copy(height = it) } }, error = check?.height.takeIf { d.height.length > 2 || tried }, keyboard = KeyboardType.Number, max = 3)
    Group("Sexo") { Chips(listOf(Option("", "Prefiero no indicarlo"), Option("hombre", "Hombre"), Option("mujer", "Mujer"), Option("otro", "Otro")), listOf(d.sex)) { edit { copy(sex = it) } } }
}

@Composable private fun Tastes(label: String, ids: List<String>, others: List<String>, onChange: (List<String>) -> Unit) {
    var picking by rememberSaveable(label) { mutableStateOf(false) }
    val all = load<List<ExerciseCard>>("catalog")?.value.orEmpty()
    Group(label) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ids.forEach { id -> val name = all.find { it.id == id }?.name ?: id; Action(name, { onChange(ids - id) }, icon = "x", tall = false, description = "Quitar $name") }
            Action("Añadir", { picking = true }, icon = "plus", tall = false)
        }
    }
    if (picking) Sheet(label, { picking = false }, scroll = false) { Catalog(ids + others, available = false) { onChange(ids + it.id); picking = false } }
}
