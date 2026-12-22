/**
 * Fuente única de verdad del modelo de datos.
 * Los tipos se infieren de estos esquemas y los respaldos se validan contra ellos.
 * Todas las cargas se guardan en KILOGRAMOS; la unidad elegida solo afecta a la presentación.
 */
import { z } from 'zod'

export const MUSCLES = ['pecho', 'espalda', 'hombros', 'biceps', 'triceps', 'cuadriceps', 'isquios', 'gluteos', 'aductores', 'pantorrillas', 'core'] as const
/** Etiqueta general de un ejercicio (filtros y migración). La disponibilidad real la decide el Arsenal. */
export const EQUIPMENT = ['barra', 'rack', 'mancuernas', 'banco', 'poleas', 'maquinas', 'dominadas', 'paralelas', 'kettlebell', 'banda', 'smith', 'cardio'] as const
export const PATTERNS = ['empuje-horizontal', 'empuje-vertical', 'tiron-horizontal', 'tiron-vertical', 'sentadilla', 'bisagra', 'zancada', 'aislamiento', 'core', 'acondicionamiento'] as const
export const JOINTS = ['hombro', 'codo', 'muneca', 'lumbar', 'cadera', 'rodilla', 'tobillo', 'cuello'] as const
export const MOVEMENT_TAGS = ['sobre-cabeza', 'impacto', 'flexion-profunda-rodilla', 'colgarse', 'inclinacion-tronco', 'apoyo-manos'] as const
export const GOALS = ['hipertrofia', 'fuerza', 'resistencia', 'acondicionamiento', 'recomposicion', 'grupos'] as const
export const LOAD_TYPES = ['barra', 'mancuerna', 'maquina', 'polea', 'kettlebell', 'banda', 'corporal', 'asistida', 'cardio'] as const
export const GEAR_CATEGORIES = ['maquinas', 'poleas', 'pesos-libres', 'estructuras', 'cardio', 'accesorios', 'funcional'] as const
export const RESISTANCES = ['placas', 'discos', 'polea', 'mancuerna', 'barra', 'kettlebell', 'banda', 'ninguna'] as const
/** Estado guardado en el inventario. «Ocupada» es siempre temporal y vive aparte. */
export const GEAR_STATUS = ['disponible', 'fuera-servicio', 'no-disponible'] as const
export const TEMP_STATUS = ['ocupada', 'fuera-servicio', 'no-disponible'] as const
export const PHASES = ['adaptacion', 'progresion', 'intensificacion', 'consolidacion', 'recuperacion'] as const

const id = z.string().min(1).max(120)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const stamp = z.number().int().nonnegative()
const kg = z.number().min(0).max(1000)
const text = z.string().max(4000)

export const profileSchema = z.object({
  id: z.literal('me'),
  alias: z.string().min(1).max(40),
  age: z.number().int().min(13).max(100),
  sex: z.enum(['hombre', 'mujer', 'otro']).optional(),
  heightCm: z.number().min(100).max(250).optional(),
  bodyWeightKg: z.number().min(30).max(350).optional(),
  unit: z.enum(['kg', 'lb']),
  experience: z.enum(['principiante', 'intermedio', 'avanzado']),
  trainingMonths: z.number().int().min(0).max(900),
  structuredBefore: z.boolean(),
  /** El primero es el objetivo principal. */
  goals: z.array(z.enum(GOALS)).min(1),
  priorityMuscles: z.array(z.enum(MUSCLES)),
  /** 0 = lunes … 6 = domingo */
  trainingDays: z.array(z.number().int().min(0).max(6)).min(1).max(6),
  sessionMinutes: z.number().int().min(20).max(180),
  /** Heredado de la versión 1: solo se usa para crear el primer gimnasio. */
  equipment: z.array(z.enum(EQUIPMENT)),
  /** Zona → 1 molestia leve, 2 limitación importante. */
  limitations: z.partialRecord(z.enum(JOINTS), z.union([z.literal(1), z.literal(2)])),
  limitationNotes: text,
  avoidTags: z.array(z.enum(MOVEMENT_TAGS)),
  avoidExercises: z.array(id),
  preferExercises: z.array(id),
  createdAt: stamp,
  updatedAt: stamp,
})

export const exerciseSchema = z.object({
  id, name: z.string().min(1).max(80),
  primary: z.enum(MUSCLES),
  secondary: z.array(z.enum(MUSCLES)),
  pattern: z.enum(PATTERNS),
  equipment: z.array(z.enum(EQUIPMENT)),
  /** Requisitos propios: todos los grupos, y de cada grupo basta un equipo. Si falta, se deducen del catálogo. */
  needs: z.array(z.array(id).min(1)).optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  loadType: z.enum(LOAD_TYPES),
  /** true = el peso registrado es por mancuerna/brazo y se mueven dos a la vez. */
  perHand: z.boolean(),
  metric: z.enum(['reps', 'segundos']),
  unilateral: z.boolean(),
  description: text,
  steps: z.array(z.string().max(500)),
  mistakes: z.array(z.string().max(500)),
  stress: z.partialRecord(z.enum(JOINTS), z.union([z.literal(1), z.literal(2)])),
  tags: z.array(z.enum(MOVEMENT_TAGS)),
  /** Fracción del peso corporal usada SOLO para una estimación inicial conservadora. */
  startCoef: z.number().min(0).max(2).optional(),
  custom: z.boolean().optional(),
  /** Imagen propia (data URL JPEG/PNG) para ejercicios personalizados. */
  photo: z.string().max(3_000_000).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/).optional(),
})

export const weightSource = z.enum(['por-calibrar', 'estimado', 'historial', 'manual', 'sistema'])

export const planItemSchema = z.object({
  id, exerciseId: id,
  role: z.enum(['principal', 'accesorio']),
  sets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(600),
  repMax: z.number().int().min(1).max(600),
  weightKg: kg.nullable(),
  weightSource,
  restSec: z.number().int().min(0).max(600),
  note: text,
})

export const planDaySchema = z.object({
  id, name: z.string().max(80),
  focus: z.array(z.enum(MUSCLES)),
  items: z.array(planItemSchema),
})

export const weekPhaseSchema = z.object({
  week: z.number().int().min(1).max(8),
  phase: z.enum(PHASES),
  rir: z.number().min(0).max(6),
  setDelta: z.number().int().min(-3).max(2),
  loadFactor: z.number().min(0.3).max(1.1),
  description: text,
})

export const scheduledSchema = z.object({
  id, week: z.number().int().min(1), dayId: id, date,
  /** Sesión omitida por el usuario. 'salud' no cuenta contra el cumplimiento. */
  skipped: z.enum(['salud', 'otro']).optional(),
})

export const planChangeSchema = z.object({
  id,
  type: z.enum(['carga', 'series', 'repeticiones', 'ejercicio', 'descarga', 'mantener', 'estructura']),
  itemId: id.optional(),
  exerciseId: id.optional(),
  patch: planItemSchema.partial().optional(),
  phasePatch: weekPhaseSchema.optional(),
  summary: text,
  reason: text,
  accepted: z.boolean(),
})

export const editSchema = z.object({ at: stamp, source: z.enum(['usuario', 'sistema']), text })

export const programSchema = z.object({
  id, name: z.string().max(100), cycle: z.number().int().min(1),
  goal: z.enum(GOALS), goalText: text,
  status: z.enum(['propuesto', 'activo', 'archivado', 'rechazado']),
  startDate: date, weeks: z.number().int().min(1).max(8),
  days: z.array(planDaySchema).min(1),
  phases: z.array(weekPhaseSchema),
  schedule: z.array(scheduledSchema),
  targets: z.array(text), recovery: z.array(text), warnings: z.array(text),
  /** Solo en propuestas: base sin cambios + cambios que el usuario acepta o rechaza. */
  baseDays: z.array(planDaySchema).optional(),
  basePhases: z.array(weekPhaseSchema).optional(),
  changes: z.array(planChangeSchema),
  edits: z.array(editSchema),
  previousId: id.optional(),
  /** Gimnasio para el que se generó. El nombre se copia para que sobreviva a cambios del inventario. */
  gymId: id.optional(), gymName: z.string().max(60).optional(),
  createdAt: stamp, approvedAt: stamp.optional(), endedAt: stamp.optional(), updatedAt: stamp,
})

export const setLogSchema = z.object({
  weightKg: kg.nullable(),
  reps: z.number().int().min(0).max(3600).nullable(),
  done: z.boolean(),
  rir: z.number().min(0).max(10).optional(),
  rpe: z.number().min(1).max(10).optional(),
})

export const entrySchema = z.object({
  id, exerciseId: id, itemId: id.optional(),
  /** Ejercicio que estaba programado si el usuario lo sustituyó en la sesión. */
  replacedId: id.optional(),
  target: z.object({
    sets: z.number().int(), repMin: z.number().int(), repMax: z.number().int(),
    weightKg: kg.nullable(), restSec: z.number().int(), rir: z.number(),
  }),
  sets: z.array(setLogSchema),
  /** Se dejó a medias al sustituirlo: las series que faltan pasaron a otro ejercicio y no cuentan como fallo. */
  cut: z.boolean().optional(),
  /** Equipo usado, copiado con su nombre para no depender del inventario. */
  /** Unidad que marca ese equipo. */
  unit: z.enum(['kg', 'lb']).optional(),
  gear: z.array(z.object({ itemId: id, name: z.string().max(80) })).optional(),
  notes: text,
  discomfort: z.enum(['ninguna', 'leve', 'dolor']),
})

export const sessionSchema = z.object({
  id, programId: id, scheduledId: id.optional(), dayId: id, dayName: text,
  week: z.number().int(), phase: z.enum(PHASES), date,
  gymId: id.optional(), gymName: z.string().max(60).optional(),
  status: z.enum(['activa', 'completada', 'parcial']),
  startedAt: stamp, finishedAt: stamp.optional(),
  entries: z.array(entrySchema),
  notes: text,
  /** 1 = agotado … 5 = totalmente recuperado */
  recovery: z.number().int().min(1).max(5).optional(),
  /** Duplicado que el usuario aparta de los cálculos. Se conserva en el historial. */
  excluded: z.boolean().optional(),
  updatedAt: stamp,
})

export const analysisSchema = z.object({
  exerciseId: id, name: text,
  verdict: z.enum(['listo-para-subir', 'progresa', 'estable', 'estancado', 'dificultad', 'molestia', 'datos-insuficientes']),
  sessions: z.number().int(),
  firstWeightKg: kg.nullable(), lastWeightKg: kg.nullable(),
  firstReps: z.array(z.number()), lastReps: z.array(z.number()),
  avgRir: z.number().nullable(),
  detail: text,
  comments: z.array(text),
})

export const recordSchema = z.object({
  exerciseId: id, name: text, kind: z.enum(['peso', 'repeticiones']),
  weightKg: kg, reps: z.number(), date, previous: text,
})

export const reportSchema = z.object({
  id, programId: id, cycle: z.number().int(), programName: text, createdAt: stamp,
  from: date, to: date,
  planned: z.number(), completed: z.number(), partial: z.number(), excused: z.number(),
  compliance: z.number().min(0).max(1),
  minutes: z.number(), volumeKg: z.number(),
  muscleSets: z.partialRecord(z.enum(MUSCLES), z.number()),
  analyses: z.array(analysisSchema),
  records: z.array(recordSchema),
  avgRecovery: z.number().nullable(), fatigue: z.boolean(), fatigueReasons: z.array(text),
  highlights: z.array(text), attention: z.array(text), recommendations: z.array(text),
})

export const xpEventSchema = z.object({
  id, date, amount: z.number().int().min(0).max(100000),
  kind: z.enum(['sesion', 'mision', 'logro', 'ciclo', 'objetivo']), label: text, at: stamp,
})
export const missionCheckSchema = z.object({ id, date, missionId: id, at: stamp })
export const achievementSchema = z.object({ id, at: stamp })
export const noteSchema = z.object({ id, date, text, at: stamp })
export const personalGoalSchema = z.object({
  id, title: z.string().min(1).max(120), type: z.enum(['peso', 'sesiones', 'libre']),
  exerciseId: id.optional(), target: z.number().min(0).optional(),
  createdAt: stamp, achievedAt: stamp.optional(),
})
export const settingsSchema = z.object({
  id: z.literal('settings'),
  reminders: z.boolean(), reminderTime: z.string().regex(/^\d{2}:\d{2}$/),
  restSound: z.boolean(), restVibrate: z.boolean(), reduceMotion: z.boolean(),
  lastBackupAt: stamp.optional(),
  activeGymId: id.optional(),
})

const photo = z.string().max(3_000_000).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/)
const gearBase = {
  id, name: z.string().min(1).max(80),
  category: z.enum(GEAR_CATEGORIES), kind: z.string().max(60),
  muscles: z.array(z.enum(MUSCLES)), patterns: z.array(z.enum(PATTERNS)),
  resistance: z.enum(RESISTANCES), unit: z.enum(['kg', 'lb']),
  /** Valores que marca el propio equipo, en kg. null = sin configurar. */
  minKg: kg.nullable(), maxKg: kg.nullable(), stepKg: z.number().min(0).max(100).nullable(),
  /** Equipo del catálogo al que equivale uno personalizado: así puede usar sus ejercicios. */
  worksAs: id.optional(),
  photo: photo.optional(),
}
/** Ficha del catálogo general (de serie o añadida por el usuario). No implica disponibilidad. */
export const gearSchema = z.object({ ...gearBase, alias: z.string().max(80), custom: z.boolean().optional() })
/** Equipo concreto dentro de un gimnasio. */
export const gymItemSchema = z.object({ ...gearBase, catalogId: id, status: z.enum(GEAR_STATUS), notes: text })
export const gymSchema = z.object({ id, name: z.string().min(1).max(60), items: z.array(gymItemSchema).max(500), createdAt: stamp, updatedAt: stamp })
  .refine((g) => new Set(g.items.map((i) => i.id)).size === g.items.length, 'Equipos duplicados')
/** Estado pasajero: caduca solo y no toca el inventario ni entra en los respaldos. */
export interface TempStatus { id: string; status: (typeof TEMP_STATUS)[number]; until: number }

export type Muscle = (typeof MUSCLES)[number]
export type Equipment = (typeof EQUIPMENT)[number]
export type Pattern = (typeof PATTERNS)[number]
export type Joint = (typeof JOINTS)[number]
export type MovementTag = (typeof MOVEMENT_TAGS)[number]
export type Goal = (typeof GOALS)[number]
export type Phase = (typeof PHASES)[number]
export type LoadType = (typeof LOAD_TYPES)[number]
export type GearCategory = (typeof GEAR_CATEGORIES)[number]
export type Resistance = (typeof RESISTANCES)[number]
export type GearStatus = (typeof GEAR_STATUS)[number]
export type Gear = z.infer<typeof gearSchema>
export type GymItem = z.infer<typeof gymItemSchema>
export type Gym = z.infer<typeof gymSchema>
export type Profile = z.infer<typeof profileSchema>
export type Exercise = z.infer<typeof exerciseSchema>
export type PlanItem = z.infer<typeof planItemSchema>
export type PlanDay = z.infer<typeof planDaySchema>
export type WeekPhase = z.infer<typeof weekPhaseSchema>
export type Scheduled = z.infer<typeof scheduledSchema>
export type PlanChange = z.infer<typeof planChangeSchema>
export type Program = z.infer<typeof programSchema>
export type SetLog = z.infer<typeof setLogSchema>
export type Entry = z.infer<typeof entrySchema>
export type Session = z.infer<typeof sessionSchema>
export type Analysis = z.infer<typeof analysisSchema>
export type PersonalRecord = z.infer<typeof recordSchema>
export type Report = z.infer<typeof reportSchema>
export type XpEvent = z.infer<typeof xpEventSchema>
export type MissionCheck = z.infer<typeof missionCheckSchema>
export type Achievement = z.infer<typeof achievementSchema>
export type Note = z.infer<typeof noteSchema>
export type PersonalGoal = z.infer<typeof personalGoalSchema>
export type Settings = z.infer<typeof settingsSchema>
