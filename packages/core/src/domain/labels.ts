import type { Equipment, GearCategory, Goal, Joint, MovementTag, Muscle, Pattern, Phase, Resistance, TempStatus } from './schemas'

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
