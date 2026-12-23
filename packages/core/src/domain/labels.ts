import type { Analysis, Equipment, GearCategory, Goal, Joint, MovementTag, Muscle, Pattern, Phase, PlanChange, Resistance, TempStatus, LoadType, Program } from './schemas'

export const muscleLabel: Record<Muscle, string> = {
  pecho: 'Pecho', espalda: 'Espalda', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps',
  cuadriceps: 'Cuádriceps', isquios: 'Isquiotibiales', gluteos: 'Glúteos', aductores: 'Aductores', pantorrillas: 'Pantorrillas', core: 'Core',
}
export const equipmentLabel: Record<Equipment, string> = {
  barra: 'Barra y discos', rack: 'Rack o soportes', mancuernas: 'Mancuernas', banco: 'Banco', poleas: 'Poleas',
  maquinas: 'Máquinas', dominadas: 'Barra de dominadas', paralelas: 'Paralelas', kettlebell: 'Kettlebell', banda: 'Bandas elásticas', smith: 'Máquina Smith', cardio: 'Cardio',
}
export const gearCategoryLabel: Record<GearCategory, string> = {
  maquinas: 'Máquinas de fuerza', poleas: 'Poleas y cables', 'pesos-libres': 'Pesos libres', estructuras: 'Bancos y estructuras', cardio: 'Cardio', accesorios: 'Accesorios', funcional: 'Funcional',
}
export const resistanceLabel: Record<Resistance, string> = {
  placas: 'Placas integradas', discos: 'Carga con discos', polea: 'Polea', mancuerna: 'Mancuernas', barra: 'Barra', kettlebell: 'Kettlebells', banda: 'Banda elástica', ninguna: 'Sin carga medible',
}
export const gearStatusLabel: Record<'disponible' | TempStatus['status'], string> = { disponible: 'Disponible', ocupada: 'Ocupada', 'fuera-servicio': 'Fuera de servicio', 'no-disponible': 'No disponible' }
export const patternLabel: Record<Pattern, string> = {
  'empuje-horizontal': 'Empuje horizontal', 'empuje-vertical': 'Empuje vertical', 'tiron-horizontal': 'Tirón horizontal',
  'tiron-vertical': 'Tirón vertical', sentadilla: 'Sentadilla', bisagra: 'Bisagra de cadera', zancada: 'Zancada',
  aislamiento: 'Aislamiento', core: 'Core', acondicionamiento: 'Acondicionamiento',
}
export const jointLabel: Record<Joint, string> = {
  hombro: 'Hombro', codo: 'Codo', muneca: 'Muñeca', lumbar: 'Zona lumbar', cadera: 'Cadera', rodilla: 'Rodilla', tobillo: 'Tobillo', cuello: 'Cuello',
}
export const tagLabel: Record<MovementTag, string> = {
  'sobre-cabeza': 'Brazos por encima de la cabeza', impacto: 'Saltos e impacto', 'flexion-profunda-rodilla': 'Flexión profunda de rodilla',
  colgarse: 'Colgarse de una barra', 'inclinacion-tronco': 'Inclinar el tronco con carga', 'apoyo-manos': 'Apoyar el peso en las manos',
}
export const goalLabel: Record<Goal, string> = {
  hipertrofia: 'Hipertrofia muscular', fuerza: 'Desarrollo de fuerza', resistencia: 'Resistencia muscular',
  acondicionamiento: 'Acondicionamiento general', recomposicion: 'Recomposición corporal', grupos: 'Mejorar grupos concretos',
}
export const phaseLabel: Record<Phase, string> = {
  adaptacion: 'Adaptación', progresion: 'Progresión', intensificacion: 'Intensificación', consolidacion: 'Consolidación', recuperacion: 'Recuperación',
}
export const experienceLabel = { principiante: 'Principiante', intermedio: 'Intermedio', avanzado: 'Avanzado' } as const
export const difficultyLabel = { 1: 'Básico', 2: 'Intermedio', 3: 'Avanzado' } as const
export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const DAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const weightSourceLabel = {
  'por-calibrar': 'Por calibrar', estimado: 'Estimado, por confirmar', historial: 'Según tu historial', manual: 'Ajustado por ti', sistema: 'Ajustado por el sistema',
} as const
/** Valoración de un ejercicio en el informe y su tono. */
export const verdictLabel: Record<Analysis['verdict'], [string, 'good' | 'dim' | 'warn' | 'bad']> = {
  'listo-para-subir': ['Listo para subir', 'good'], progresa: ['Progresa', 'good'], estable: ['Estable', 'dim'], estancado: ['Estancado', 'warn'], dificultad: ['Con dificultad', 'warn'], molestia: ['Molestia', 'bad'], 'datos-insuficientes': ['Faltan datos', 'dim'],
}
export const changeLabel: Record<PlanChange['type'], string> = { carga: 'Carga', series: 'Series', repeticiones: 'Repeticiones', ejercicio: 'Cambio de ejercicio', descarga: 'Recuperación', mantener: 'Se mantiene', estructura: 'Estructura' }
export const slotLabel = { completada: 'Completada', parcial: 'Parcial', activa: 'En curso', omitida: 'Omitida', hoy: 'Hoy', pendiente: 'Pendiente', atrasada: 'Sin hacer' } as const
export const programLabel: Record<Program['status'], string> = { activo: 'Activo', archivado: 'Terminado', rechazado: 'Rechazado', propuesto: 'Propuesto' }
export const loadLabel: Record<LoadType, string> = { barra: 'Barra', mancuerna: 'Mancuernas', maquina: 'Máquina', polea: 'Polea', kettlebell: 'Kettlebell', banda: 'Banda', corporal: 'Peso corporal', asistida: 'Máquina asistida (el peso es ayuda)', cardio: 'Cardio' }
/** Por qué un ejercicio no encaja con el perfil. */
export const conflictLabel: Record<string, string> = { evitado: 'En tu lista de evitar', movimiento: 'Movimiento que evitas', limitacion: 'Carga una zona con molestia' }
