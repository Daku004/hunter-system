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
@Serializable data class Mission(val id: String, val title: String, val detail: String, val done: Boolean, val xp: Int, val now: Int = 0, val need: Int = 1, val action: String? = null, val track: Track? = null)
@Serializable data class PlanItem(val id: String, val exerciseId: String, val name: String, val dose: String, val load: String, val open: Boolean, val detail: String, val missing: String)
@Serializable data class DayPlan(val id: String, val title: String, val detail: String, val items: List<PlanItem>)
@Serializable data class NextSlot(val kind: String, val title: String, val reportId: String? = null, val programId: String = "", val slotId: String = "", val hot: Boolean = true, val name: String = "", val date: String = "", val focus: String = "", val info: String = "", val action: String = "", val notes: List<Notice> = emptyList(), val day: List<PlanItem> = emptyList())
@Serializable data class Home(val alias: String, val level: Int, val rank: String, val xp: Int, val xpNeed: Int, val proposal: String? = null, val fit: Notice? = null, val active: Boolean, val next: NextSlot? = null, val missions: List<Mission>, val stats: List<List<String>>, val goal: MonthGoal? = null, val backup: String? = null)
@Serializable data class MonthGoal(val text: String, val targets: List<String>, val done: Int, val total: Int)
@Serializable data class StartDay(val iso: String, val name: String, val end: String)
@Serializable data class Change(val id: String, val title: String, val detail: String, val type: String, val accepted: Boolean, val fixed: Boolean)
@Serializable data class ProposalView(val id: String, val name: String, val sub: String, val fit: Notice? = null, val warnings: List<String>, val active: Boolean, val changes: List<Change>, val evaluated: Boolean, val open: Boolean, val keep: List<Titled>, val reportId: String? = null, val phases: List<Titled>, val days: List<DayPlan>, val targets: List<String>, val recovery: List<String>, val start: String, val starts: List<StartDay>, val replaces: String? = null)
@Serializable data class Scheduled(val date: String, val name: String, val state: String, val done: Boolean)
@Serializable data class PlanView(
    val id: String, val name: String, val sub: String, val week: String, val now: String, val weeks: List<Option>, val ended: Boolean, val early: String, val reportId: String? = null, val edits: List<Titled>, val detail: String, val fit: Notice? = null, val schedule: List<Scheduled>, val days: List<DayPlan>, val done: Int, val total: Int)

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
@Serializable data class Preferences(val restSound: Boolean, val restVibrate: Boolean, val reduceMotion: Boolean, val reminders: Boolean = false, val reminderTime: String = "18:00", val backup: String = "")

@Serializable data class Peer(val id: String, val name: String)
@Serializable data class Resolved(val title: String, val date: String, val kept: String, val discarded: String)
@Serializable data class TransferView(val passwordHint: String, val name: String, val open: Boolean, val profile: Boolean, val peers: List<Peer>, val undo: String? = null, val conflicts: List<Resolved>)
@Serializable data class RestoreInfo(val text: String, val replaces: Boolean)
@Serializable data class Choice(val value: String, val label: String, val text: String)
@Serializable data class Question(val id: String, val title: String, val detail: String? = null, val options: List<Choice>)
@Serializable data class Preview(
    val restore: RestoreInfo? = null, val file: Titled? = null, val blocked: String? = null, val gap: Boolean = false, val lines: List<String> = emptyList(), val notices: List<String> = emptyList(),
    val questions: List<Question> = emptyList(), val pending: Int = 0, val fresh: Boolean = false, val stranger: String? = null,
)

// ── Plan
@Serializable data class ItemForm(val sets: String, val repMin: String, val repMax: String, val rest: String, val weight: String, val note: String)
@Serializable data class ItemView(val name: String, val exerciseId: String, val form: ItemForm, val weight: String, val min: String, val max: String, val first: Boolean, val last: Boolean, val only: Boolean)
@Serializable data class PickCard(val id: String, val name: String, val sub: String, val warn: String = "")
@Serializable data class PickView(val suggested: List<PickCard>, val list: List<PickCard>)
@Serializable data class DayEntry(val programId: String, val slotId: String, val name: String, val state: String, val label: String, val note: String, val sessionId: String? = null, val live: Boolean, val start: Boolean, val recover: Boolean)
@Serializable data class Cell(val iso: String, val day: Int, val out: Boolean, val today: Boolean, val title: String, val evaluation: Boolean, val items: List<DayEntry>, val text: String, val label: String)
@Serializable data class WeekDays(val count: Int, val days: List<String>, val chosen: List<Int>)
@Serializable data class CalendarView(val month: String, val title: String, val prev: String, val next: String, val today: String, val letters: List<String>, val cells: List<Cell>, val moves: List<Option>, val week: WeekDays? = null)
@Serializable data class Gauge(val name: String, val value: String, val now: Double, val need: Double, val detail: String = "")
@Serializable data class Analysis(val name: String, val first: String, val last: String, val verdict: String, val tone: String, val comments: List<String>)
@Serializable data class RecordItem(val name: String, val detail: String, val value: String)
@Serializable data class ReportView(val sub: String, val pending: Boolean, val stats: List<List<String>>, val fatigue: String? = null, val highlights: List<String>, val attention: List<String>, val recommendations: List<String>, val muscles: List<Gauge>, val analyses: List<Analysis>, val records: List<RecordItem>)
@Serializable data class ReminderDay(val date: String, val text: String)
@Serializable data class ReminderView(val time: String, val days: List<ReminderDay>)

// ── Progreso
@Serializable data class Point(val label: String, val value: Double, val text: String)
@Serializable data class ProgressView(val stats: List<List<String>>, val weeks: List<Point>, val attributes: List<Gauge>, val exercises: List<Option>, val records: List<RecordItem>)
@Serializable data class Curve(val title: String, val zero: Boolean, val points: List<Point>)
@Serializable data class HistoryRow(val id: String, val title: String, val detail: String, val value: String)
@Serializable data class EvolutionView(val name: String, val detail: String, val charts: List<Curve>, val note: String, val rows: List<HistoryRow>, val best: String? = null)
@Serializable data class HistoryView(val rows: List<HistoryRow>, val empty: String)
@Serializable data class DoneSet(val text: String, val extra: String, val done: Boolean, val weight: String, val reps: String)
@Serializable data class RecordEntry(val id: String, val exerciseId: String, val name: String, val details: List<String>, val warn: String, val notes: String, val weight: String, val reps: String, val sets: List<DoneSet>)
@Serializable data class RecordView(val id: String, val title: String, val sub: String, val stats: List<List<String>>, val excluded: Boolean, val duplicate: String? = null, val records: List<RecordItem>, val entries: List<RecordEntry>, val notes: List<String>)
@Serializable data class ProgramView(val name: String, val sub: String, val reportId: String? = null, val days: List<DayPlan>, val sessions: List<Option>)
@Serializable data class MissionBlock(val title: String, val list: List<Mission>)
@Serializable data class GoalView(val id: String, val title: String, val done: Boolean, val manual: Boolean, val text: String, val now: Double, val need: Double)
@Serializable data class AchievementView(val title: String, val detail: String, val done: Boolean, val text: String, val now: Double, val need: Double)
@Serializable data class MissionsView(val rank: String, val next: String, val needs: List<Gauge>, val blocks: List<MissionBlock>, val unit: String, val goals: List<GoalView>, val unlocked: String, val achievements: List<AchievementView>, val exercises: List<Option>)
@Serializable data class NoteView(val id: String, val date: String, val text: String)

// ── Arsenal y ejercicios
/** Dibujo propio (`path`, de 160 × 100) o ejercicio que lo muestra en uso. */
@Serializable data class Art(val path: String, val exerciseId: String)
@Serializable data class GearCard(val id: String, val name: String, val detail: String, val category: String, val words: String, val photo: String? = null, val art: Art, val state: String = "", val label: String = "", val custom: Boolean = false)
@Serializable data class ArsenalView(val id: String, val name: String, val gyms: List<Option>, val canDelete: Boolean, val deleting: String, val stats: List<List<String>>, val fit: Notice? = null, val use: String, val categories: List<Option>, val states: List<Option>, val items: List<GearCard>)
@Serializable data class GearCatalogView(val categories: List<Option>, val items: List<GearCard>)
@Serializable data class LoadForm(val min: String, val max: String, val step: String)
@Serializable data class GearForm(val name: String, val unit: String, val load: LoadForm, val status: String, val notes: String, val worksAs: String, val category: String, val resistance: String, val kind: String, val muscles: List<String>, val patterns: List<String>, val photo: String? = null)
@Serializable data class Similar(val id: String, val name: String, val detail: String, val category: String, val resistance: String, val muscles: List<String>, val patterns: List<String>)
@Serializable data class GearFormView(val form: GearForm, val item: Boolean, val sub: String, val art: Art, val temp: String? = null, val custom: Boolean, val uses: List<Option>, val statuses: List<Option>, val temps: List<Option>, val categories: List<Option>, val muscles: List<Option>, val patterns: List<Option>, val resistances: List<Option>, val like: List<Similar>)
@Serializable data class ExerciseRow(val id: String, val name: String, val sub: String, val muscles: List<String>, val pattern: String, val equipment: List<String>, val fits: Boolean)
@Serializable data class ExercisesView(val muscles: List<Option>, val patterns: List<Option>, val equipment: List<Option>, val list: List<ExerciseRow>)
@Serializable data class ExercisePageView(val name: String, val description: String, val steps: List<String>, val mistakes: List<String>, val custom: Boolean, val facts: List<List<String>>, val alternatives: List<Option>)
@Serializable data class ExerciseForm(val name: String, val primary: String, val secondary: List<String>, val pattern: String, val loadType: String, val metric: String, val difficulty: String, val perHand: Boolean, val unilateral: Boolean, val needs: List<List<String>>, val stress: List<String>, val description: String, val steps: String, val mistakes: String, val photo: String? = null)
@Serializable data class ExerciseFormView(val form: ExerciseForm, val muscles: List<Option>, val patterns: List<Option>, val loads: List<Option>, val difficulties: List<Option>, val joints: List<Option>, val gear: List<Option>)
