package app.hunter.system.ui

import android.graphics.BitmapFactory
import android.provider.Settings
import android.util.Base64
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** En el orden del motor: edge, far, body, primary, secondary, gear, pad, floor. */
private val inks = listOf(0xFF0D1426, 0xFF33426A, 0xFF8FA3CF, 0xFF38B6FF, 0xFF8F6BFF, 0xFFE8EEFF, 0xFF46557F, 0xFF2A3760).map(::Color)

/** Foto guardada como texto. */
@Composable fun Photo(data: String, modifier: Modifier = Modifier) {
    val image by produceState<ImageBitmap?>(null, data) { value = withContext(Dispatchers.Default) { runCatching { Base64.decode(data.substringAfter(','), Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.asImageBitmap() }.getOrNull() } }
    Box(modifier, Alignment.Center) { image?.let { Image(it, null, Modifier.matchParentSize(), contentScale = ContentScale.Fit) } }
}
/** Un equipo: tu foto, un dibujo propio o alguien usándolo. */
@Composable fun GearImage(name: String, photo: String?, art: Art, modifier: Modifier = Modifier) {
    val box = modifier.background(Ink.panel)
    when {
        photo != null -> Photo(photo, box.semantics { contentDescription = "Foto de $name" })
        art.path.isNotEmpty() -> { val path = remember(art.path) { PathParser().parsePathString(art.path).toPath() }
            Canvas(box) { val k = min(size.width / 160f, size.height / 100f); withTransform({ translate((size.width - 160 * k) / 2, (size.height - 100 * k) / 2); scale(k, k, Offset.Zero) }) { drawPath(path, Ink.arc, style = Stroke(3.2f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } } }
        art.exerciseId.isNotEmpty() -> Figure(art.exerciseId, name, modifier, thumb = true)
        else -> Box(box.border(1.dp, Ink.edge), Alignment.Center) { Icon("dumb", 28.dp, Ink.dim) }
    }
}

/** Ilustración propia: en miniatura, en movimiento o, si se piden menos animaciones, con las dos posturas. */
@Composable fun Figure(exerciseId: String, name: String, modifier: Modifier = Modifier, thumb: Boolean = false) {
    val input = remember(exerciseId, thumb) { buildJsonObject { put("exerciseId", exerciseId); put("thumb", thumb) } }
    val figure = load<FigureView>("figure", input, exerciseId)?.value
    val box = modifier.background(Ink.panel).semantics { contentDescription = "Ilustración de $name" }
    val photo = figure?.photo
    if (photo != null) return Photo(photo, box)
    val frames = figure?.frames.orEmpty()
    if (figure != null && frames.isEmpty()) return Box(box.border(1.dp, Ink.edge), Alignment.Center) { if (!thumb) Text("Sin imagen", color = Ink.dim, style = MaterialTheme.typography.bodySmall) }
    val context = LocalContext.current
    val still = thumb || load<Preferences>("settings")?.value?.reduceMotion != false || remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    var at by remember(exerciseId) { mutableIntStateOf(0) }
    if (!still && frames.size > 1) LaunchedEffect(exerciseId) {
        val from = withFrameNanos { it }
        while (true) withFrameNanos { now ->
            // Ida, pausa, vuelta y pausa.
            val c = ((now - from) / 3.2e9 % 1).toFloat(); val t = if (c < .4f) c / .4f else if (c < .5f) 1f else if (c < .9f) 1 - (c - .5f) / .4f else 0f
            at = (t * t * (3 - 2 * t) * (frames.size - 1)).roundToInt()
        }
    }
    Canvas(box) {
        if (frames.isEmpty()) return@Canvas
        if (thumb) prims(frames.last(), 20f, 160f) else if (still) { prims(frames.first(), 0f, 400f); prims(frames.last(), -200f, 400f) } else prims(frames[at.coerceIn(frames.indices)], 0f, 200f)
    }
}
/** `left` y `width` son la parte visible del dibujo, que mide 160 de alto. */
private fun DrawScope.prims(list: List<List<Float>>, left: Float, width: Float) {
    val k = min(size.width / width, size.height / 160f)
    withTransform({ translate((size.width - width * k) / 2, (size.height - 160 * k) / 2); scale(k, k, Offset.Zero); translate(-left, 0f) }) {
        for (p in list) { val ink = inks[p[1].toInt()]; when (p[0].toInt()) {
            0 -> drawLine(ink, Offset(p[3], p[4]), Offset(p[5], p[6]), p[2], StrokeCap.Round)
            1 -> drawCircle(ink, p[2], Offset(p[3], p[4]))
            else -> drawCircle(ink, p[5], Offset(p[3], p[4]), style = Stroke(p[2]))
        } }
    }
}
