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

@Composable private fun Name(title: String, start: String, hint: String?, onClose: () -> Unit, onSave: (String) -> Unit) = Sheet(title, onClose) {
    var name by rememberSaveable { mutableStateOf(start) }; Input("Nombre", name, { name = it }, hint = hint, max = 60); Action("Guardar", { onSave(name) }, Modifier.fillMaxWidth(), Kind.Main, name.isNotBlank())
}

@Composable fun ArsenalScreen(nav: Nav) {
    val model = LocalModel.current; val out = load<ArsenalView>("arsenal") ?: return; var panel by rememberSaveable { mutableStateOf("") }
    var query by rememberSaveable { mutableStateOf("") }; var cat by rememberSaveable { mutableStateOf("") }; var state by rememberSaveable { mutableStateOf("") }
    val g = out.value
    if (g == null) Page("Arsenal del cazador", back = nav::back) { Panel { Dim("Aún no tienes ningún gimnasio."); Action("Crear gimnasio", { panel = "new" }, Modifier.fillMaxWidth(), Kind.Main) } }
    else LongPage("Arsenal del cazador", "El plan solo usa el equipo disponible en tu gimnasio activo.", nav::back) {
        item { Panel("Gimnasio activo", hot = true) {
            Chips(g.gyms, listOf(g.id)) { id -> if (id != g.id) model.act("activateGym", args("gymId" to id), "Ahora entrenas en ${g.gyms.first { it.id == id }.name}") }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Action("Nuevo", { panel = "new" }, icon = "plus", tall = false, description = "Nuevo gimnasio"); Action("Renombrar", { panel = "rename" }, icon = "edit", tall = false); Action("Duplicar", { model.act("duplicateGym", done = "Gimnasio duplicado") }, icon = "copy", tall = false); Action("Eliminar", { panel = "delete" }, kind = Kind.Danger, icon = "trash", tall = false, enabled = g.canDelete)
            }
            HorizontalDivider(); Stats(g.stats)
        } }
        g.fit?.let { item { Fit(it, nav) } }
        item { Action("Añadir equipo", { nav.open("gears") }, Modifier.fillMaxWidth(), Kind.Main, icon = "plus") }
        if (g.items.isEmpty()) item { Panel { Dim("Este gimnasio está vacío. Mientras no añadas equipo, el plan solo usará ejercicios con el peso corporal.") } }
        else {
            item { Input("Buscar equipo", query, { query = it }); Select("Categoría", listOf(Option("", "Todas")) + g.categories, cat) { cat = it }; Spacer(Modifier.height(8.dp)); Select("Estado", listOf(Option("", "Cualquiera")) + g.states, state) { state = it } }
            val found = g.items.filter { (cat.isEmpty() || it.category == cat) && (state.isEmpty() || it.state == state) && matches(query, it.words) }
            if (found.isEmpty()) item { Dim("Ningún equipo coincide con estos filtros.") }
            items(found, { it.id }) { x -> GearRow(x, Modifier.clickable { nav.open("gear:${x.id}") }) { Text(x.label, color = if (x.state == "disponible") Ink.good else if (x.state == "fuera-servicio") Ink.bad else Ink.warn, style = MaterialTheme.typography.bodySmall) } }
        }
        item { Panel("Usar este inventario en el plan") { Dim(g.use); Action("Generar propuesta con «${g.name}»", { model.act("propose") { nav.open("proposal") } }, Modifier.fillMaxWidth()) } }
    }
    when (panel) {
        "new" -> Name("Nuevo gimnasio", "", "Empieza vacío y pasa a ser el activo. Los demás se conservan.", { panel = "" }) { model.act("createGym", args("name" to it), "Gimnasio creado y activo") { panel = "" } }
        "rename" -> Name("Renombrar gimnasio", g?.name.orEmpty(), null, { panel = "" }) { model.act("renameGym", args("name" to it), "Nombre actualizado") { panel = "" } }
        "delete" -> Confirm("Eliminar «${g?.name}»", g?.deleting.orEmpty(), "Eliminar", { panel = "" }, true) { panel = ""; model.act("deleteGym", done = "Gimnasio eliminado") }
    }
}
@Composable private fun GearRow(x: GearCard, modifier: Modifier, end: @Composable () -> Unit = {}, foot: @Composable () -> Unit = {}) = Row(Modifier.fillMaxWidth().border(1.dp, Ink.edge).background(Ink.panel).then(modifier).padding(8.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    GearImage(x.name, x.photo, x.art, Modifier.size(64.dp)); Column(Modifier.weight(1f)) { Text(x.name, fontWeight = FontWeight.Medium); Dim(x.detail, small = true); foot() }; end()
}

@Composable fun GearCatalogScreen(nav: Nav) {
    val model = LocalModel.current; val v = load<GearCatalogView>("gearCatalog")?.value ?: return
    var query by rememberSaveable { mutableStateOf("") }; var cat by rememberSaveable { mutableStateOf("") }; var picked by rememberSaveable { mutableStateOf(emptyList<String>()) }; var drop by rememberSaveable { mutableStateOf("") }
    val found = v.items.filter { (cat.isEmpty() || it.category == cat) && matches(query, it.words) }
    LongPage("Catálogo de equipamiento", "Marca lo que tienes y añádelo de una vez.", nav::back, {
        Row(Modifier.background(Ink.panel).padding(12.dp), Arrangement.spacedBy(8.dp)) { Action("Crear propio", { nav.open("own:") }, Modifier.weight(1f)); Action(if (picked.isEmpty()) "Elige equipo" else "Añadir ${picked.size}", { model.act("addGear", args("ids" to picked), if (picked.size == 1) "Equipo añadido" else "${picked.size} equipos añadidos") { nav.back() } }, Modifier.weight(1f), Kind.Main, picked.isNotEmpty()) }
    }) {
        item { Input("Buscar en español o inglés", query, { query = it }); Select("Categoría", listOf(Option("", "Todas")) + v.categories, cat) { cat = it } }
        if (found.isEmpty()) item { Dim("No está en el catálogo. Puedes crearlo como equipo propio.") }
        items(found, { it.id }) { x -> val on = x.id in picked
            GearRow(x, Modifier.background(if (on) Ink.picked else Color.Transparent).selectable(on, role = androidx.compose.ui.semantics.Role.Checkbox) { picked = if (on) picked - x.id else picked + x.id }, {
                if (x.custom) Column { Action("", { nav.open("own:${x.id}") }, kind = Kind.Ghost, icon = "edit", tall = false, description = "Editar ${x.name}"); Action("", { drop = x.id }, kind = Kind.Ghost, icon = "trash", tall = false, description = "Quitar ${x.name} del catálogo") } else if (on) Icon("check", color = Ink.arc)
            })
        }
    }
    if (drop.isNotEmpty()) Confirm("Quitar del catálogo", "Lo que ya tengas de él en un gimnasio se mantiene.", "Quitar", { drop = "" }, true) { val id = drop; drop = ""; model.act("deleteCustomGear", args("gearId" to id), "Quitado del catálogo") { picked = picked - id } }
}

/** Ficha de un equipo del gimnasio (`itemId`) o de uno propio del catálogo (`gearId`, vacío si es nuevo). */
@Composable fun GearScreen(itemId: String, gearId: String, nav: Nav) {
    val model = LocalModel.current; val inventory = itemId.isNotEmpty(); val out = load<GearFormView>("gearForm", if (inventory) args("itemId" to itemId) else if (gearId.isEmpty()) args() else args("gearId" to gearId), itemId + gearId) ?: return
    val v = out.value ?: return Page("Equipo", back = nav::back) { Panel { Dim("Ese equipo ya no está en el inventario.") } }
    val f = form(v.form, itemId + gearId); val d = f.now; var ask by rememberSaveable { mutableStateOf(false) }; var info by rememberSaveable { mutableStateOf("") }
    Page(if (inventory) v.form.name else if (gearId.isEmpty()) "Equipo propio" else "Editar en el catálogo", v.sub.ifEmpty { null }, nav::back) {
        if (inventory) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) { GearImage(d.name, d.photo, v.art, Modifier.size(110.dp)); Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { Action("Duplicar", { model.act("duplicateGear", args("itemId" to itemId), "Equipo duplicado") { nav.back() } }, icon = "copy", tall = false); Action("Eliminar", { ask = true }, kind = Kind.Danger, icon = "trash", tall = false) } }
            if (v.form.status == "disponible") Panel { Group("Solo por hoy", "Caduca solo y no cambia el inventario. Se aplica al momento.") { Chips(v.temps, listOfNotNull(v.temp)) { model.act("temp", args("itemId" to itemId, "status" to if (it == v.temp) null else it)) } } }
        }
        Input("Nombre", d.name, { f.edit { copy(name = it) } }, max = 80)
        if (v.resistances.find { it.id == d.resistance }?.detail?.isNotEmpty() == true) Panel("Carga") {
            Dim("Anota lo que marca el propio equipo. Los kilos de una máquina no equivalen a los de otra." + if (d.resistance == "discos") " En máquinas de discos cuenta los discos que añades." else "")
            Chips(listOf(Option("kg", "Kilogramos"), Option("lb", "Libras")), listOf(d.unit)) { f.edit { copy(unit = it) } }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Input("Mínimo (${d.unit})", d.load.min, { f.edit { copy(load = load.copy(min = it)) } }, Modifier.weight(1f), keyboard = KeyboardType.Decimal, max = 7); Input("Máximo (${d.unit})", d.load.max, { f.edit { copy(load = load.copy(max = it)) } }, Modifier.weight(1f), keyboard = KeyboardType.Decimal, max = 7) }
            Input("Incremento (${d.unit})", d.load.step, { f.edit { copy(load = load.copy(step = it)) } }, hint = "Lo que sube de un peso al siguiente.", keyboard = KeyboardType.Decimal, max = 7)
        }
        if (inventory) { Group("Estado en el inventario") { Chips(v.statuses, listOf(d.status)) { f.edit { copy(status = it) } } }; Input("Observaciones", d.notes, { f.edit { copy(notes = it) } }, hint = "Ajuste del asiento, ubicación…", max = 2000, lines = 2) }
        if (v.custom) Select("Funciona como", listOf(Option("", "Ninguno del catálogo")) + v.like.map { Option(it.id, it.name, it.detail) }, d.worksAs, "Si equivale a un equipo del catálogo, el plan podrá usarlo para los mismos ejercicios. Si no, crea un ejercicio propio que lo necesite.") { id -> v.like.find { it.id == id }.let { b -> f.edit { if (b == null) copy(worksAs = "") else copy(worksAs = b.id, category = b.category, resistance = b.resistance, muscles = b.muscles, patterns = b.patterns) } } }
        Panel { Folding("Categoría, resistencia, músculos e imagen") {
            Select("Categoría", v.categories, d.category) { f.edit { copy(category = it) } }; Select("Tipo de resistencia", v.resistances.map { it.copy(detail = "") }, d.resistance) { f.edit { copy(resistance = it) } }; Input("Tipo", d.kind, { f.edit { copy(kind = it) } }, max = 60)
            Group("Grupos musculares") { Chips(v.muscles, d.muscles, false) { f.edit { copy(muscles = if (it in muscles) muscles - it else muscles + it) } } }; Group("Patrones de movimiento") { Chips(v.patterns, d.patterns, false) { f.edit { copy(patterns = if (it in patterns) patterns - it else patterns + it) } } }
            PhotoField("Foto de tu equipo", "Opcional. Se guarda solo en este dispositivo y en tus archivos.", d.photo) { f.edit { copy(photo = it) } }
        } }
        Action("Guardar", { val data = "form" to reader.encodeToJsonElement(GearForm.serializer(), d); model.act(if (inventory) "saveGear" else "saveCustomGear", if (inventory) args("itemId" to itemId, data) else if (gearId.isEmpty()) args(data) else args("gearId" to gearId, data), if (inventory || gearId.isNotEmpty()) "Equipo guardado" else "Equipo creado y añadido a tu gimnasio") { nav.back() } }, Modifier.fillMaxWidth(), Kind.Main, d.name.isNotBlank())
        if (inventory) Panel { Folding("Ejercicios con este equipo (${v.uses.size})") { if (v.uses.isEmpty()) Dim("Ningún ejercicio lo usa todavía. Crea uno propio en Ejercicios y elige este equipo como necesario."); Rows(v.uses) { x -> Line(x.name) { info = x.id } } } }
    }
    if (info.isNotEmpty()) Technique(info) { info = "" }
    if (ask) Confirm("Eliminar ${v.form.name}", "Desaparece de este gimnasio. Tus entrenamientos anteriores conservan el equipo que usaste.", "Eliminar", { ask = false }, true) { ask = false; model.act("removeGear", args("itemId" to itemId), "Equipo eliminado") { nav.back() } }
}

/** Elige una foto con el selector de Android, que no necesita permisos, y la reduce. */
@Composable private fun PhotoField(label: String, hint: String, photo: String?, onChange: (String?) -> Unit) {
    val model = LocalModel.current; val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) model.photo(uri, onChange) }
    Group(label, hint) { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (photo != null) Photo(photo, Modifier.fillMaxWidth().height(140.dp).semantics { contentDescription = "Vista previa" })
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action(if (photo == null) "Elegir foto" else "Cambiar foto", { pick.launch(androidx.activity.result.PickVisualMediaRequest(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly)) }, tall = false); if (photo != null) Action("Quitar foto", { onChange(null) }, kind = Kind.Ghost, tall = false) }
    } }
}

@Composable fun ExercisesScreen(nav: Nav) {
    val v = load<ExercisesView>("exercises")?.value ?: return; var query by rememberSaveable { mutableStateOf("") }
    var muscle by rememberSaveable { mutableStateOf("") }; var pattern by rememberSaveable { mutableStateOf("") }; var gear by rememberSaveable { mutableStateOf("") }; var fits by rememberSaveable { mutableStateOf(false) }
    val found = v.list.filter { (muscle.isEmpty() || muscle in it.muscles) && (pattern.isEmpty() || it.pattern == pattern) && (gear.isEmpty() || gear in it.equipment) && (!fits || it.fits) && matches(query, it.name) }; val any = listOf(Option("", "Cualquiera"))
    LongPage("Ejercicios", back = nav::back) {
        item { Input("Buscar por nombre", query, { query = it }); Chip("Solo los que encajan conmigo y mi gimnasio", fits, { fits = !fits }) }
        item { Folding("Filtros" + listOf(muscle, pattern, gear).count { it.isNotEmpty() }.let { if (it > 0) " ($it)" else "" }) { Select("Músculo", any + v.muscles, muscle) { muscle = it }; Select("Movimiento", any + v.patterns, pattern) { pattern = it }; Select("Equipo", any + v.equipment, gear) { gear = it } } }
        item { Row(verticalAlignment = Alignment.CenterVertically) { Dim("${found.size} ${if (found.size == 1) "ejercicio" else "ejercicios"}", Modifier.weight(1f)); Action("Crear", { nav.open("exform:") }, icon = "plus", tall = false, description = "Crear ejercicio") } }
        items(found, { it.id }) { x -> Row(Modifier.fillMaxWidth().clickable { nav.open("exercise:${x.id}") }, Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Figure(x.id, x.name, Modifier.size(56.dp), true); Column(Modifier.weight(1f)) { Text(x.name, fontWeight = FontWeight.Medium); Dim(x.sub, small = true); if (!x.fits) Text("No encaja con tu perfil o tu gimnasio", color = Ink.warn, style = MaterialTheme.typography.bodySmall) } } }
    }
}

@Composable fun ExerciseScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val out = load<ExercisePageView>("exercisePage", args("exerciseId" to id), id) ?: return; var ask by rememberSaveable { mutableStateOf(false) }
    val e = out.value ?: return Page("Ejercicio", back = nav::back) { Panel { Dim("Ese ejercicio ya no existe.") } }
    Page(e.name, e.description.ifEmpty { null }, nav::back) {
        Figure(id, e.name, Modifier.fillMaxWidth().height(180.dp))
        Panel { Rows(e.facts) { (label, value) -> Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) { Dim(label, small = true); Text(value) } } }
        if (e.steps.isNotEmpty()) Panel("Ejecución") { Bullets(e.steps, true) }; if (e.mistakes.isNotEmpty()) Panel("Errores frecuentes") { Bullets(e.mistakes) }
        if (e.alternatives.isNotEmpty()) Panel("Alternativas") { Rows(e.alternatives) { x -> Line(x.name) { nav.open("exercise:${x.id}") } } }
        Action("Ver mi evolución", { nav.open("evolution:$id") }, Modifier.fillMaxWidth())
        if (e.custom) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action("Editar", { nav.open("exform:$id") }, Modifier.weight(1f), icon = "edit"); Action("Borrar", { ask = true }, Modifier.weight(1f), Kind.Danger, icon = "trash") }
    }
    if (ask) Confirm("Borrar ${e.name}", "Solo se puede si no está en ningún plan ni entrenamiento.", "Borrar", { ask = false }, true) { ask = false; model.act("deleteExercise", args("exerciseId" to id), "Ejercicio borrado") { nav.back() } }
}

@Composable fun ExerciseFormScreen(id: String, nav: Nav) {
    val model = LocalModel.current; val v = load<ExerciseFormView>("exerciseForm", if (id.isEmpty()) args() else args("exerciseId" to id), id)?.value ?: return
    val f = form(v.form, id); val d = f.now; var adding by rememberSaveable { mutableIntStateOf(-1) }; val names = v.gear.associate { it.id to it.name }
    fun <T> List<T>.flip(x: T) = if (x in this) this - x else this + x
    Page(if (id.isEmpty()) "Crear ejercicio" else "Editar ejercicio", back = nav::back) {
        Input("Nombre", d.name, { f.edit { copy(name = it) } }, max = 80)
        Select("Músculo principal", v.muscles, d.primary) { f.edit { copy(primary = it, secondary = secondary - it) } }; Select("Movimiento", v.patterns, d.pattern) { f.edit { copy(pattern = it) } }
        Select("Tipo de carga", v.loads, d.loadType) { f.edit { copy(loadType = it, perHand = it == "mancuerna", metric = if (it == "cardio") "segundos" else metric) } }
        if (d.loadType != "cardio") Group("Se mide en") { Chips(listOf(Option("reps", "Repeticiones"), Option("segundos", "Segundos")), listOf(d.metric)) { f.edit { copy(metric = it) } } }
        Group("Dificultad") { Chips(v.difficulties, listOf(d.difficulty)) { f.edit { copy(difficulty = it) } } }
        if (d.loadType == "mancuerna") Chip("Una mancuerna en cada mano", d.perHand, { f.edit { copy(perHand = !perHand) } }); Chip("Se hace por lados", d.unilateral, { f.edit { copy(unilateral = !unilateral) } })
        Panel("Equipo necesario") {
            Dim("Déjalo vacío si solo usa el peso corporal. Hace falta uno de cada fila.", small = true)
            d.needs.forEachIndexed { i, any -> Column(Modifier.fillMaxWidth().border(1.dp, Ink.edge).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { Text(any.joinToString(" o ") { names[it] ?: it }); FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Action("O también…", { adding = i }, kind = Kind.Ghost, tall = false); Action("Quitar", { f.edit { copy(needs = needs.filterIndexed { k, _ -> k != i }) } }, kind = Kind.Ghost, tall = false) } } }
            Action("Añadir equipo", { adding = d.needs.size }, icon = "plus", tall = false)
        }
        Group("Músculos secundarios") { Chips(v.muscles.filter { it.id != d.primary }, d.secondary, false) { f.edit { copy(secondary = secondary.flip(it)) } } }
        Group("Zonas que carga", "Permite que el plan lo evite si tienes molestias ahí.") { Chips(v.joints, d.stress, false) { f.edit { copy(stress = stress.flip(it)) } } }
        Input("Descripción", d.description, { f.edit { copy(description = it) } }, max = 300); Input("Pasos de ejecución", d.steps, { f.edit { copy(steps = it) } }, hint = "Uno por línea.", max = 5000, lines = 3); Input("Errores frecuentes", d.mistakes, { f.edit { copy(mistakes = it) } }, hint = "Uno por línea.", max = 5000, lines = 2)
        PhotoField("Imagen de referencia", "Usa una foto tuya o con licencia que lo permita.", d.photo) { f.edit { copy(photo = it) } }
        Action("Guardar ejercicio", { val data = "form" to reader.encodeToJsonElement(ExerciseForm.serializer(), d); model.act("saveExercise", if (id.isEmpty()) args(data) else args("exerciseId" to id, data), "Ejercicio guardado") { if (id.isEmpty()) nav.replace("exercise:${it.result.getValue("exerciseId").jsonPrimitive.content}") else nav.back() } }, Modifier.fillMaxWidth(), Kind.Main, d.name.isNotBlank())
    }
    if (adding >= 0) PickOne("Equipo necesario", v.gear, { adding = -1 }) { g -> f.edit { copy(needs = if (adding >= needs.size) needs + listOf(listOf(g)) else needs.mapIndexed { i, x -> if (i == adding && g !in x) x + g else x }) }; adding = -1 }
}
