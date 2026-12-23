package app.hunter.system.ui

import kotlinx.serialization.Serializable

/** Lo que devuelve el motor para cada pantalla. Los textos ya vienen listos para mostrarse. */
@Serializable data class Option(val id: String, val name: String, val detail: String = "")
@Serializable data class Notice(val tone: String, val text: String)
@Serializable data class Titled(val title: String, val detail: String = "")

@Serializable data class Boot(val profile: Boolean, val sessionId: String? = null)
@Serializable data class GearPreset(val name: String, val ids: List<String>)
@Serializable data class GearGroup(val name: String, val items: List<Option>)
@Serializable data class Options(val levels: List<Option>, val goals: List<Option>, val muscles: List<Option>, val joints: List<Option>, val tags: List<Option>, val days: List<String>, val presets: List<GearPreset>, val gear: List<GearGroup>)
@Serializable data class ProfileCheck(val alias: String, val age: String, val height: String, val weight: String, val goals: String, val days: String, val kg: Double? = null)

@Serializable data class TrackDay(val letter: String, val done: Boolean)
@Serializable data class Track(val days: List<TrackDay>, val text: String)
/** `action` es el botón para confirmarla a mano; `track`, sus últimos 7 días. */
@Serializable data class Mission(val id: String, val title: String, val detail: String, val done: Boolean, val xp: Int, val action: String? = null, val track: Track? = null)
@Serializable data class PlanItem(val exerciseId: String, val name: String, val dose: String, val load: String, val open: Boolean, val detail: String, val missing: String)
@Serializable data class DayPlan(val id: String, val title: String, val detail: String, val items: List<PlanItem>)
@Serializable data class NextSlot(val kind: String, val title: String, val programId: String = "", val slotId: String = "", val hot: Boolean = true, val name: String = "", val date: String = "", val focus: String = "", val info: String = "", val action: String = "", val notes: List<Notice> = emptyList(), val day: List<PlanItem> = emptyList())
@Serializable data class Home(val alias: String, val level: Int, val rank: String, val xp: Int, val xpNeed: Int, val proposal: String? = null, val fit: Notice? = null, val active: Boolean, val next: NextSlot? = null, val missions: List<Mission>, val stats: List<List<String>>)
@Serializable data class StartDay(val iso: String, val name: String)
@Serializable data class ProposalView(val id: String, val name: String, val sub: String, val fit: Notice? = null, val warnings: List<String>, val changes: List<Titled>, val phases: List<Titled>, val days: List<DayPlan>, val targets: List<String>, val recovery: List<String>, val start: String, val starts: List<StartDay>, val replaces: String? = null)
@Serializable data class Scheduled(val date: String, val name: String, val state: String, val done: Boolean)
@Serializable data class PlanView(val name: String, val sub: String, val detail: String, val fit: Notice? = null, val schedule: List<Scheduled>, val days: List<DayPlan>, val done: Int, val total: Int)

@Serializable data class Tip(val text: String, val action: String)
@Serializable data class NumberField(val label: String, val step: Double, val max: Double)
@Serializable data class SetView(val done: Boolean, val text: String, val extra: String, val weight: Double? = null, val reps: Double? = null, val rir: Int? = null, val rpe: Double? = null)
@Serializable data class EntryView(
    val id: String, val exerciseId: String, val name: String, val sub: String, val replaced: String, val facts: List<List<String>>, val notes: List<Notice>, val tip: Tip? = null, val swap: Boolean, val discomfort: String, val text: String,
    val done: Int, val allDone: Boolean, val current: Int, val canRemove: Boolean, val effort: Boolean, val minutes: Boolean, val weight: NumberField? = null, val reps: NumberField, val sets: List<SetView>,
)
@Serializable data class SessionView(val id: String, val name: String, val phase: String, val done: Int, val total: Int, val partial: Boolean, val notes: String, val entries: List<EntryView>)
@Serializable data class GearState(val id: String, val name: String, val status: String? = null)
@Serializable data class ExerciseCard(val id: String, val name: String, val sub: String, val match: String = "")
@Serializable data class SwapView(val title: String, val detail: String, val notes: List<Notice>, val gear: List<GearState>, val statuses: List<Option>, val good: List<ExerciseCard>, val other: List<ExerciseCard>, val none: String)
@Serializable data class ExerciseInfo(val name: String, val sub: String, val description: String, val steps: List<String>, val mistakes: List<String>)
@Serializable data class FigureView(val photo: String? = null, val frames: List<List<List<Float>>>)
@Serializable data class DoneEntry(val name: String, val sets: String)
@Serializable data class Summary(val title: String, val status: String, val date: String, val minutes: Int, val volume: String, val entries: List<DoneEntry>)
@Serializable data class Preferences(val restSound: Boolean, val restVibrate: Boolean, val reduceMotion: Boolean)

@Serializable data class Peer(val id: String, val name: String)
@Serializable data class Resolved(val title: String, val date: String, val kept: String, val discarded: String)
@Serializable data class TransferView(val name: String, val open: Boolean, val profile: Boolean, val peers: List<Peer>, val undo: String? = null, val conflicts: List<Resolved>)
@Serializable data class RestoreInfo(val text: String, val replaces: Boolean)
@Serializable data class Choice(val value: String, val label: String, val text: String)
@Serializable data class Question(val id: String, val title: String, val detail: String? = null, val options: List<Choice>)
@Serializable data class Preview(
    val restore: RestoreInfo? = null, val file: Titled? = null, val blocked: String? = null, val gap: Boolean = false, val lines: List<String> = emptyList(), val notices: List<String> = emptyList(),
    val questions: List<Question> = emptyList(), val pending: Int = 0, val fresh: Boolean = false, val stranger: String? = null,
)
