package app.hunter.system.ui

import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CutCornerShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import java.text.Normalizer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import app.hunter.core.Engine
import app.hunter.system.HunterModel
import app.hunter.system.R
import app.hunter.system.readable
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement

/** Los mismos colores y letras que la web. */
object Ink {
    val void = Color(0xFF070A14); val panel = Color(0xFF0D1426); val raise = Color(0xFF141D36); val edge = Color(0xFF263459)
    val text = Color(0xFFEEF3FF); val dim = Color(0xFFA3B1D3); val arc = Color(0xFF38B6FF); val arcane = Color(0xFFA78BFF)
    val good = Color(0xFF4ADE9B); val warn = Color(0xFFFFC65C); val bad = Color(0xFFFF7B8A); val onArc = Color(0xFF04101F); val field = Color(0xFF070C1A); val picked = Color(0xFF12305A)
    /** Borde de lo que se rellena o se elige: 3:1 con el fondo. */
    val line = Color(0xFF6074AD)
}
private val Barlow = FontFamily(Font(R.font.barlow_regular), Font(R.font.barlow_medium, FontWeight.Medium), Font(R.font.barlow_bold, FontWeight.Bold))
val Chakra = FontFamily(Font(R.font.chakra_petch_semibold, FontWeight.SemiBold))
private fun body(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) = TextStyle(fontFamily = Barlow, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight)
private fun display(size: Int, line: Int) = TextStyle(fontFamily = Chakra, fontSize = size.sp, lineHeight = line.sp, fontWeight = FontWeight.SemiBold)
private val Letters = Typography(
    headlineLarge = display(28, 34), headlineMedium = display(24, 30), headlineSmall = display(22, 28), titleLarge = display(20, 26), titleMedium = display(18, 24), titleSmall = display(16, 22),
    bodyLarge = body(17, 25), bodyMedium = body(16, 23), bodySmall = body(14, 20), labelLarge = display(16, 20), labelMedium = body(14, 18, FontWeight.Medium), labelSmall = body(13, 17),
)
private val Colors = darkColorScheme(
    background = Ink.void, surface = Ink.void, surfaceContainer = Ink.panel, surfaceContainerLow = Ink.panel, surfaceContainerHigh = Ink.raise, surfaceContainerHighest = Ink.raise, surfaceVariant = Ink.raise, outline = Ink.edge, outlineVariant = Ink.edge,
    onBackground = Ink.text, onSurface = Ink.text, onSurfaceVariant = Ink.dim, primary = Ink.arc, onPrimary = Ink.onArc, secondary = Ink.arcane, secondaryContainer = Ink.picked, onSecondaryContainer = Ink.text, error = Ink.bad,
    inverseSurface = Ink.raise, inverseOnSurface = Ink.text,
)
@Composable fun HunterTheme(content: @Composable () -> Unit) = MaterialTheme(colorScheme = Colors, typography = Letters) { CompositionLocalProvider(LocalTextStyle provides Letters.bodyMedium, LocalContentColor provides Ink.text, content = content) }

val LocalModel = staticCompositionLocalOf<HunterModel> { error("Falta el modelo") }
val reader = Json { ignoreUnknownKeys = true; encodeDefaults = true }
class Loaded<T>(val value: T?)
/**
 * Lo que muestra una pantalla según el motor. Se vuelve a pedir con cada dato guardado y mientras tanto
 * se mantiene lo anterior. Es null hasta la primera respuesta; `Loaded(null)` significa que no hay nada.
 */
@Composable inline fun <reified T> load(name: String, input: JsonObject = Engine.NOTHING, key: Any? = null): Loaded<T>? {
    val model = LocalModel.current; val revision by model.hunter.revision.collectAsState(); val day = model.resumed
    var out by remember(name, key) { mutableStateOf<Loaded<T>?>(null) }
    LaunchedEffect(name, input, key, revision, day) {
        try { val json = model.hunter.view(name, input); out = Loaded(if (json is JsonNull) null else reader.decodeFromJsonElement<T>(json)) }
        catch (e: CancellationException) { throw e } catch (e: Exception) { model.say(readable(e)) }
    }
    return out
}

private val paths = mapOf(
    "home" to "M3 11 12 4l9 7M6 9.5V20h12V9.5M10 20v-6h4v6", "plan" to "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4", "more" to "M5 12h.01M12 12h.01M19 12h.01", "check" to "m5 12 5 5 9-10", "x" to "M6 6l12 12M18 6 6 18",
    "plus" to "M12 5v14M5 12h14", "minus" to "M5 12h14", "left" to "m15 5-7 7 7 7", "right" to "m9 5 7 7-7 7", "swap" to "M4 8h14l-4-4M20 16H6l4 4", "up" to "m6 14 6-6 6 6", "down" to "m6 10 6 6 6-6",
    "share" to "M12 15V4m-4 4 4-4 4 4M5 13v7h14v-7", "gear" to "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2",
    "dumb" to "M9 12h6M6 7v10M9 8v8M15 8v8M18 7v10M3 10v4M21 10v4", "copy" to "M8 8h12v12H8zM4 16V4h12", "cal" to "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", "chart" to "M4 20V4M4 20h16M8 16l4-5 3 3 5-7", "edit" to "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", "trash" to "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", "note" to "M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5", "target" to "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "list" to "M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h12", "trophy" to "M8 4h8v5a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4M12 13v4M8 20h8M10 17h4",
    "clock" to "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2", "play" to "M7 4v16l13-8z", "alert" to "M12 4 2.5 20h19zM12 10v5M12 17.5v.01",
)
@Composable fun Icon(name: String, size: Dp = 22.dp, color: Color = LocalContentColor.current) {
    val path = remember(name) { PathParser().parsePathString(paths.getValue(name)).toPath() }
    Canvas(Modifier.size(size)) { scale(this.size.width / 24f, pivot = Offset.Zero) { drawPath(path, color, style = Stroke(if (name == "more") 3f else 1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

@Composable fun Heading(text: String, style: TextStyle = MaterialTheme.typography.titleMedium) = Text(text, Modifier.semantics { heading() }, style = style)
@Composable fun Dim(text: String, modifier: Modifier = Modifier, small: Boolean = false) = Text(text, modifier, color = Ink.dim, style = if (small) MaterialTheme.typography.bodySmall else LocalTextStyle.current)

@Composable fun Panel(title: String? = null, modifier: Modifier = Modifier, hot: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val cut = CutCornerShape(topStart = 14.dp, bottomEnd = 14.dp)
    Column(
        modifier.fillMaxWidth().border(BorderStroke(1.dp, Brush.linearGradient(if (hot) listOf(Ink.arc, Color(0xFF2B5A9C), Ink.arcane) else listOf(Color(0xFF4A6BB8), Ink.edge, Ink.edge, Color(0xFF5D4AA8)))), cut).background(Ink.panel, cut).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) { if (title != null) Heading(title); content() }
}

enum class Kind { Main, Normal, Ghost, Danger }
@Composable fun Action(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, kind: Kind = Kind.Normal, enabled: Boolean = true, icon: String? = null, tall: Boolean = true, description: String? = null) {
    val color = when (kind) { Kind.Main -> Ink.onArc; Kind.Normal -> Ink.text; Kind.Ghost -> Ink.dim; Kind.Danger -> Ink.bad }
    Button(
        onClick, modifier.heightIn(min = if (tall) 56.dp else 48.dp).then(if (description != null) Modifier.semantics { contentDescription = description } else Modifier), enabled, RoundedCornerShape(3.dp),
        ButtonDefaults.buttonColors(if (kind == Kind.Main) Ink.arc else if (kind == Kind.Ghost) Color.Transparent else Ink.raise, color, Ink.panel, Ink.dim.copy(alpha = .55f)), null,
        if (kind == Kind.Main || kind == Kind.Ghost) null else BorderStroke(1.dp, Ink.edge), PaddingValues(horizontal = 14.dp, vertical = 6.dp),
    ) {
        if (icon != null) Icon(icon, 20.dp)
        if (icon != null && label.isNotEmpty()) Spacer(Modifier.width(8.dp))
        if (label.isNotEmpty()) Text(label, textAlign = TextAlign.Center)
    }
}

@Composable fun Meter(value: Int, max: Int, label: String, color: Color = Ink.arc) = LinearProgressIndicator({ if (max > 0) (value.toFloat() / max).coerceIn(0f, 1f) else 0f }, Modifier.fillMaxWidth().height(6.dp).semantics { contentDescription = label }, color, Ink.edge, StrokeCap.Butt, 0.dp) {}

@Composable fun Note(n: Notice, content: @Composable ColumnScope.() -> Unit = {}) {
    val color = when (n.tone) { "bad" -> Ink.bad; "warn" -> Ink.warn; else -> Ink.arc }
    Row(Modifier.fillMaxWidth().then(if (n.tone == "bad") Modifier.semantics { liveRegion = LiveRegionMode.Polite } else Modifier).border(1.dp, color.copy(alpha = .55f)).background(Color(0xFF0A1122)).padding(12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Icon("alert", color = color); Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { Text(n.text); content() }
    }
}

@Composable fun Chip(label: String, on: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, detail: String = "", single: Boolean = false, tone: Color = Ink.arc, center: Boolean = false) =
    Row(modifier.heightIn(min = 48.dp).background(if (!on) Ink.raise else if (tone == Ink.bad) Color(0xFF3A1622) else Ink.picked, RoundedCornerShape(3.dp)).border(1.dp, if (on) tone else Ink.line, RoundedCornerShape(3.dp)).then(if (single) Modifier.selectable(on, role = Role.RadioButton, onClick = onClick) else Modifier.toggleable(on, role = Role.Checkbox) { onClick() }).padding(horizontal = 14.dp, vertical = 8.dp),
        Arrangement.spacedBy(8.dp, if (center) Alignment.CenterHorizontally else Alignment.Start), Alignment.CenterVertically) { Text(label); if (detail.isNotEmpty()) Dim(detail, small = true) }

/** Opción única con explicación debajo. */
@Composable fun TallChoice(label: String, detail: String, on: Boolean, onClick: () -> Unit) = Row(Modifier.fillMaxWidth().background(if (on) Ink.picked else Ink.raise, RoundedCornerShape(3.dp)).border(1.dp, if (on) Ink.arc else Ink.line, RoundedCornerShape(3.dp)).selectable(on, role = Role.RadioButton, onClick = onClick).padding(12.dp), Arrangement.spacedBy(12.dp)) {
    RadioButton(on, null); Column { Text(label, fontWeight = FontWeight.Medium); if (detail.isNotEmpty()) Dim(detail) }
}

@Composable fun Chips(options: List<Option>, chosen: List<String>, single: Boolean = true, onPick: (String) -> Unit) = FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    options.forEach { o -> Chip(o.name, o.id in chosen, { onPick(o.id) }, detail = o.detail, single = single) }
}

@Composable fun Group(label: String, hint: String? = null, error: String? = null, content: @Composable () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
    Text(label, fontWeight = FontWeight.Medium); if (hint != null) Dim(hint, small = true)
    Spacer(Modifier.height(2.dp)); content()
    if (!error.isNullOrEmpty()) Text(error, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = Ink.bad, style = MaterialTheme.typography.bodySmall)
}

@Composable fun Input(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, hint: String? = null, error: String? = null, keyboard: KeyboardType = KeyboardType.Text, max: Int = 40, lines: Int = 1) = OutlinedTextField(
    value, { if (it.length <= max) onChange(it) }, modifier.fillMaxWidth().then(if (!error.isNullOrEmpty()) Modifier.semantics { error(error) } else Modifier), label = { Text(label) }, isError = !error.isNullOrEmpty(), singleLine = lines == 1, minLines = lines,
    supportingText = (error?.ifEmpty { null } ?: hint)?.let { { Text(it) } }, keyboardOptions = KeyboardOptions(keyboardType = keyboard), shape = RoundedCornerShape(3.dp),
    colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Ink.field, unfocusedContainerColor = Ink.field, errorContainerColor = Ink.field, unfocusedBorderColor = Ink.line),
)

/** Contraseña que se puede mostrar para comprobarla. No se escribe en disco ni pasa por el corrector. */
@Composable fun Secret(label: String, value: String, onChange: (String) -> Unit, hint: String? = null, onDone: (() -> Unit)? = null) {
    var seen by remember { mutableStateOf(false) }
    Column {
        OutlinedTextField(
            value, { if (it.length <= 100) onChange(it) }, Modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true, supportingText = hint?.let { { Text(it) } },
            visualTransformation = if (seen) VisualTransformation.None else PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = if (onDone != null) ImeAction.Done else ImeAction.Next),
            keyboardActions = KeyboardActions(onDone = onDone?.let { { it() } }), shape = RoundedCornerShape(3.dp), colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Ink.field, unfocusedContainerColor = Ink.field, unfocusedBorderColor = Ink.line),
        )
        Action(if (seen) "Ocultar" else "Mostrar", { seen = !seen }, kind = Kind.Ghost, tall = false, description = "${if (seen) "Ocultar" else "Mostrar"}: $label")
    }
}
/** Interruptor con su texto: se toca la fila entera. */
@Composable fun Switched(label: String, hint: String, on: Boolean, onChange: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(on, role = Role.Switch, onValueChange = onChange), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Column(Modifier.weight(1f)) { Text(label); Dim(hint, small = true) }; Switch(on, null, colors = SwitchDefaults.colors(uncheckedBorderColor = Ink.line, uncheckedThumbColor = Ink.dim)) }

@Composable fun Bullets(items: List<String>, numbered: Boolean = false) = Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { items.forEachIndexed { i, x -> Row { Text(if (numbered) "${i + 1}." else "•", Modifier.width(24.dp), color = Ink.dim); Text(x) } } }

@Composable fun Folding(title: String, content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).semantics { stateDescription = if (open) "Abierto" else "Cerrado" }.clickable(role = Role.Button) { open = !open }, verticalAlignment = Alignment.CenterVertically) { Text(title, Modifier.weight(1f), fontWeight = FontWeight.Medium); Icon(if (open) "up" else "down", color = Ink.dim) }
        if (open) content()
    }
}
/** Datos para el motor: textos, números, sí o no, y null. */
fun args(vararg pairs: Pair<String, Any?>) = JsonObject(pairs.associate { (k, v) -> k to when (v) { null -> JsonNull; is JsonElement -> v; is Boolean -> JsonPrimitive(v); is Number -> JsonPrimitive(v); is List<*> -> JsonArray(v.map { if (it is Number) JsonPrimitive(it) else JsonPrimitive("$it") }); else -> JsonPrimitive("$v") } })
fun plain(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{Mn}"), "").lowercase()
/** Todas las palabras buscadas aparecen, sin distinguir acentos. */
fun matches(query: String, text: String): Boolean { val t = plain(text); return plain(query).split(' ').all { it in t } }

/** Lo que se está escribiendo en un formulario. Se conserva si Android cierra la aplicación a medias. */
class Form<T>(val now: T, val edit: (T.() -> T) -> Unit)
@Composable inline fun <reified T> form(start: T, key: Any? = null): Form<T> {
    var saved by rememberSaveable(key) { mutableStateOf(reader.encodeToString(start)) }
    return Form(remember(saved) { reader.decodeFromString<T>(saved) }) { change -> saved = reader.encodeToString(reader.decodeFromString<T>(saved).change()) }
}

/** Cifras de dos en dos, o de una en una con letra grande: nombre, valor y detalle. */
@Composable fun Stats(list: List<List<String>>) = list.chunked(columns()).forEach { pair -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    pair.forEach { x -> Column(Modifier.weight(1f)) { Text(x[1], style = MaterialTheme.typography.headlineSmall); Dim(x[0], small = true); if (x.size > 2 && x[2].isNotEmpty()) Text(x[2], style = MaterialTheme.typography.bodySmall) } }
    if (pair.size < columns()) Spacer(Modifier.weight(1f))
} }
@Composable private fun columns() = if (androidx.compose.ui.platform.LocalDensity.current.fontScale >= 1.3f) 1 else 2
@Composable fun Bar(g: Gauge, color: Color = Ink.arcane) = Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
    Row { Text(g.name, Modifier.weight(1f)); Dim(g.value) }; Meter((g.now * 100).toInt(), (g.need * 100).toInt(), g.name, color); if (g.detail.isNotEmpty()) Dim(g.detail, small = true)
}
/** Fila de una lista. Con `onClick` lleva a otra pantalla. */
@Composable fun Line(title: String, detail: String = "", value: String = "", onClick: (() -> Unit)? = null) = Row(Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).heightIn(min = 48.dp).padding(vertical = 6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    Column(Modifier.weight(1f)) { Text(title, fontWeight = FontWeight.Medium); if (detail.isNotEmpty()) Dim(detail, small = true) }
    if (value.isNotEmpty()) Text(value, Modifier.widthIn(max = 150.dp), textAlign = TextAlign.End); if (onClick != null) Icon("right", 18.dp, Ink.dim)
}
@Composable fun <T> Rows(list: List<T>, row: @Composable (T) -> Unit) = Column { list.forEachIndexed { i, x -> if (i > 0) HorizontalDivider(); row(x) } }

/** Una opción de una lista larga: se elige en una hoja aparte. */
@Composable fun Select(label: String, options: List<Option>, chosen: String, hint: String? = null, none: String = "Elige uno", onPick: (String) -> Unit) {
    var open by rememberSaveable(label) { mutableStateOf(false) }; val now = options.find { it.id == chosen }?.name ?: none
    Group(label, hint) { Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).background(Ink.field, RoundedCornerShape(3.dp)).border(1.dp, Ink.line, RoundedCornerShape(3.dp)).clickable(role = Role.DropdownList) { open = true }.semantics { contentDescription = "$label: $now" }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) { Text(now, Modifier.weight(1f)); Icon("down", color = Ink.dim) } }
    if (open) PickOne(label, options, { open = false }) { open = false; onPick(it) }
}
@Composable fun PickOne(title: String, options: List<Option>, onClose: () -> Unit, onPick: (String) -> Unit) = Sheet(title, onClose, scroll = false) {
    var query by rememberSaveable { mutableStateOf("") }; val found = options.filter { matches(query, "${it.name} ${it.detail}") }
    if (options.size > 12) Input("Buscar", query, { query = it })
    LazyColumn(Modifier.fillMaxWidth()) { if (found.isEmpty()) item { Dim("Nada coincide.") }; items(found, { it.id }) { x -> Line(x.name, x.detail) { onPick(x.id) } } }
}

/** Como `Page`, para listas largas: solo se dibuja lo que se ve. */
@Composable fun LongPage(title: String, sub: String? = null, back: (() -> Unit)? = null, foot: (@Composable () -> Unit)? = null, content: LazyListScope.() -> Unit) = Column(Modifier.fillMaxSize().semantics { paneTitle = title }.statusBarsPadding().imePadding()) {
    LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Row(verticalAlignment = Alignment.CenterVertically) { if (back != null) Action("", back, kind = Kind.Ghost, icon = "left", tall = false, description = "Volver"); Heading(title, MaterialTheme.typography.headlineMedium) }; if (sub != null) Dim(sub) }
        content()
    }
    foot?.invoke()
}
/** Pantalla con cabecera y contenido desplazable. */
@Composable fun Page(title: String, sub: String? = null, back: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxSize().semantics { paneTitle = title }.statusBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically) { if (back != null) Action("", back, kind = Kind.Ghost, icon = "left", tall = false, description = "Volver"); Heading(title, MaterialTheme.typography.headlineMedium) }
    if (sub != null) Dim(sub); content()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun Sheet(title: String, onClose: () -> Unit, scroll: Boolean = true, content: @Composable ColumnScope.() -> Unit) = ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Ink.panel, contentColor = Ink.text) {
    Row(Modifier.padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) { Box(Modifier.weight(1f)) { Heading(title, MaterialTheme.typography.titleLarge) }; Action("", onClose, kind = Kind.Ghost, icon = "x", tall = false, description = "Cerrar") }
    Column((if (scroll) Modifier.verticalScroll(rememberScrollState()) else Modifier).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
}
@Composable fun Confirm(title: String, body: String, action: String, onNo: () -> Unit, danger: Boolean = false, onYes: () -> Unit) = AlertDialog(
    onNo, { Action(action, onYes, kind = if (danger) Kind.Danger else Kind.Main, tall = false) }, dismissButton = { Action("Cancelar", onNo, kind = Kind.Ghost, tall = false) },
    title = { Text(title) }, text = { Text(body) }, containerColor = Ink.panel, titleContentColor = Ink.text, textContentColor = Ink.dim, shape = CutCornerShape(topStart = 14.dp, bottomEnd = 14.dp),
)
@Composable fun OneLine(text: String, modifier: Modifier = Modifier, style: TextStyle = LocalTextStyle.current) = Text(text, modifier, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
