package app.hunter.system

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.sp
import app.hunter.system.ui.*

class MainActivity : ComponentActivity() {
    private val model by viewModels<HunterModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        super.onCreate(savedInstanceState)
        setContent { HunterTheme { CompositionLocalProvider(LocalModel provides model) { Surface(Modifier.fillMaxSize()) { Root() } } } }
    }
    override fun onStart() { super.onStart(); app.visible = true; if (app.rest.state.value == null) app.rest.clear(); model.resumed++ }
    override fun onStop() { app.visible = false; super.onStop() }
}

/** Pantallas abiertas, de la primera a la que se ve. Se conserva si Android cierra la aplicación. */
class Nav(private val stack: MutableState<String>) {
    /** Pantallas abiertas, de la primera a la que se ve. */
    val all get() = stack.value.split(' ')
    val here get() = all.last()
    val canBack get() = all.size > 1 || here != "home"
    fun open(route: String) { if (here != route) stack.value += " $route" }
    /** Cambia de pestaña o vuelve al inicio, sin nada detrás. */
    fun reset(route: String = "home") { stack.value = route }
    fun back() { stack.value = if (all.size > 1) all.dropLast(1).joinToString(" ") else "home" }
    fun replace(route: String) { stack.value = (all.dropLast(1) + route).joinToString(" ") }
}
private val tabs = listOf(Triple("home", "Hoy", "home"), Triple("plan", "Plan", "plan"), Triple("progress", "Progreso", "chart"), Triple("more", "Más", "more"))

@Composable private fun Root() {
    val model = LocalModel.current
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(Unit) { for (m in model.messages) { snack.currentSnackbarData?.dismiss(); snack.showSnackbar(m, duration = if (m.length > 60) SnackbarDuration.Long else SnackbarDuration.Short) } }
    val boot = load<Boot>("boot")?.value
    val nav = Nav(rememberSaveable { mutableStateOf("home") })
    Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))) {
        when {
            boot == null -> Unit
            !boot.profile -> SetupScreen { nav.reset(); if (it) nav.open("proposal") }
            else -> Main(nav)
        }
        SnackbarHost(snack, Modifier.align(Alignment.TopCenter).statusBarsPadding())
    }
}

@Composable private fun Main(nav: Nav) {
    BackHandler(nav.canBack) { nav.back() }
    val here = nav.here; val tab = tabs.any { it.first == here }; val keep = rememberSaveableStateHolder()
    // Al volver atrás, una pantalla sigue donde estaba; al abrirla de nuevo, empieza por el principio y sin restos de lo escrito.
    var before by rememberSaveable { mutableStateOf(nav.all) }
    LaunchedEffect(nav.all) { (before - nav.all.toSet()).filter { r -> tabs.none { it.first == r } }.forEach(keep::removeState); before = nav.all }
    Column(Modifier.fillMaxSize()) {
        // La sesión llega hasta el borde y deja su propio margen.
        Box(Modifier.weight(1f).then(if (tab || here.startsWith("session")) Modifier else Modifier.navigationBarsPadding())) {
            keep.SaveableStateProvider(here) {
                val id = here.substringAfter(':', "")
                when (here.substringBefore(':')) {
                    "calendar" -> CalendarScreen(nav)
                    "report" -> ReportScreen(id, nav)
                    "progress" -> ProgressScreen(nav)
                    "evolution" -> EvolutionScreen(id, nav)
                    "history" -> HistoryScreen(nav)
                    "record" -> RecordScreen(id, nav)
                    "program" -> ProgramScreen(id, nav)
                    "missions" -> MissionsScreen(nav)
                    "notes" -> NotesScreen(nav)
                    "arsenal" -> ArsenalScreen(nav)
                    "gears" -> GearCatalogScreen(nav)
                    "gear" -> GearScreen(id, "", nav)
                    "own" -> GearScreen("", id, nav)
                    "exercises" -> ExercisesScreen(nav)
                    "exercise" -> ExerciseScreen(id, nav)
                    "exform" -> ExerciseFormScreen(id, nav)
                    "profile" -> ProfileScreen(nav)
                    "plan" -> PlanScreen(nav)
                    "more" -> MoreScreen(nav)
                    "proposal" -> ProposalScreen(nav)
                    "session" -> WorkoutScreen(id, nav)
                    "summary" -> SummaryScreen(id, nav)
                    "transfer" -> TransferScreen(nav)
                    "settings" -> SettingsScreen(nav)
                    "check" -> CheckScreen(nav)
                    else -> HomeScreen(nav)
                }
            }
        }
        // Con letra muy grande las etiquetas no caben enteras: crecen solo hasta 1,2.
        val scale = androidx.compose.ui.platform.LocalDensity.current.fontScale
        if (tab) NavigationBar(containerColor = Ink.panel) {
            tabs.forEach { (route, label, icon) -> NavigationBarItem(here == route, { nav.reset(route) }, { Icon(icon) }, label = { Text(label, fontSize = (12 * minOf(scale, 1.2f) / scale).sp, maxLines = 1, softWrap = false) }, colors = NavigationBarItemDefaults.colors(selectedIconColor = Ink.arc, selectedTextColor = Ink.text, indicatorColor = Ink.picked, unselectedIconColor = Ink.dim, unselectedTextColor = Ink.dim)) }
        }
    }
}
