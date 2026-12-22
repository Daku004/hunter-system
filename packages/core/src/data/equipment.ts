/**
 * Catálogo general de equipamiento (Módulo 16). Estar aquí no significa estar disponible:
 * eso lo decide el inventario de cada gimnasio.
 * Los incrementos son valores habituales y editables; los límites se dejan vacíos hasta que el usuario los lea en su equipo.
 */
import type { Exercise, Gear, GearCategory, Muscle, Pattern, Resistance } from '@hunter/core/domain/schemas'

type Opt = { m?: Muscle[]; p?: Pattern[]; r?: Resistance; step?: number; min?: number }
const g = (id: string, name: string, alias: string, category: GearCategory, kind: string, o: Opt = {}): Gear => ({
  id, name, alias, category, kind, muscles: o.m ?? [], patterns: o.p ?? [], resistance: o.r ?? 'ninguna', unit: 'kg',
  minKg: o.min ?? null, maxKg: null, stepKg: o.step ?? null,
})
const M = (id: string, name: string, alias: string, m: Muscle[], p: Pattern[], r: Resistance = 'placas') => g(id, name, alias, 'maquinas', 'Máquina guiada', { m, p, r, step: 5 })
const C = (id: string, name: string, alias: string, m: Muscle[], p: Pattern[]) => g(id, name, alias, 'poleas', 'Estación de polea', { m, p, r: 'polea', step: 2.5 })
const A = (id: string, name: string, alias: string, kind = 'Agarre para polea') => g(id, name, alias, 'accesorios', kind)

export const GEAR: Gear[] = [
  M('chest-press', 'Press de pecho', 'Chest Press', ['pecho', 'triceps', 'hombros'], ['empuje-horizontal']),
  M('incline-chest-press', 'Press de pecho inclinado', 'Incline Chest Press', ['pecho', 'hombros', 'triceps'], ['empuje-horizontal']),
  M('pec-deck', 'Aperturas de pecho', 'Pec Deck', ['pecho', 'hombros'], ['aislamiento']),
  M('lat-pulldown', 'Jalón al pecho', 'Lat Pulldown', ['espalda', 'biceps'], ['tiron-vertical'], 'polea'),
  M('seated-row', 'Remo sentado', 'Seated Row', ['espalda', 'biceps'], ['tiron-horizontal']),
  M('leg-press', 'Prensa de piernas', 'Leg Press', ['cuadriceps', 'gluteos', 'isquios'], ['sentadilla']),
  M('hack-squat', 'Sentadilla hack', 'Hack Squat', ['cuadriceps', 'gluteos'], ['sentadilla'], 'discos'),
  M('leg-extension', 'Extensión de cuádriceps', 'Leg Extension', ['cuadriceps'], ['aislamiento']),
  M('seated-leg-curl', 'Curl femoral sentado', 'Seated Leg Curl', ['isquios'], ['aislamiento']),
  M('lying-leg-curl', 'Curl femoral tumbado', 'Lying Leg Curl', ['isquios'], ['aislamiento']),
  M('leg-adduction', 'Aducción de cadera', 'Leg Adduction', ['aductores'], ['aislamiento']),
  M('leg-abduction', 'Abducción de cadera', 'Leg Abduction', ['gluteos'], ['aislamiento']),
  M('hip-thrust-machine', 'Empuje de cadera', 'Hip Thrust Machine', ['gluteos', 'isquios'], ['bisagra']),
  M('calf-raise', 'Elevación de talones', 'Calf Raise', ['pantorrillas'], ['aislamiento']),
  M('shoulder-press', 'Press de hombro', 'Shoulder Press', ['hombros', 'triceps'], ['empuje-vertical']),
  M('assisted-pull-up', 'Dominada asistida', 'Assisted Pull-Up', ['espalda', 'biceps'], ['tiron-vertical']),
  M('assisted-dip', 'Fondos asistidos', 'Assisted Dip', ['pecho', 'triceps'], ['empuje-vertical']),
  M('biceps-curl-machine', 'Curl de bíceps', 'Biceps Curl Machine', ['biceps'], ['aislamiento']),
  M('triceps-extension-machine', 'Extensión de tríceps', 'Triceps Extension Machine', ['triceps'], ['aislamiento']),

  C('cable-crossover', 'Cruce de poleas', 'Cable Crossover', ['pecho', 'hombros'], ['aislamiento', 'core']),
  C('adjustable-cable', 'Polea ajustable', 'Adjustable Cable Machine', ['espalda', 'triceps', 'biceps', 'core'], ['aislamiento', 'core']),
  C('high-pulley', 'Polea alta', 'High Pulley', ['espalda', 'triceps'], ['tiron-vertical', 'aislamiento']),
  C('low-pulley', 'Polea baja', 'Low Pulley', ['espalda', 'biceps', 'gluteos'], ['tiron-horizontal', 'aislamiento']),
  C('triceps-station', 'Estación de tríceps', 'Triceps Pulldown Station', ['triceps'], ['aislamiento']),

  g('mancuernas', 'Mancuernas', 'Dumbbells', 'pesos-libres', 'Juego de mancuernas', { r: 'mancuerna', step: 2 }),
  g('barra-olimpica', 'Barra olímpica', 'Olympic Barbell', 'pesos-libres', 'Barra', { r: 'barra', step: 2.5, min: 20 }),
  g('barra-ez', 'Barra EZ', 'EZ Bar', 'pesos-libres', 'Barra', { r: 'barra', step: 2.5, m: ['biceps', 'triceps'] }),
  g('discos', 'Discos', 'Weight Plates', 'pesos-libres', 'Discos sueltos'),
  g('kettlebells', 'Kettlebells', 'Kettlebells', 'pesos-libres', 'Juego de kettlebells', { r: 'kettlebell', step: 4 }),

  g('smith-machine', 'Máquina Smith', 'Smith Machine', 'estructuras', 'Barra guiada', { r: 'barra', step: 2.5, p: ['sentadilla', 'empuje-horizontal'] }),
  g('squat-rack', 'Soporte de sentadilla', 'Squat Rack', 'estructuras', 'Soporte para barra'),
  g('power-rack', 'Jaula de potencia', 'Power Rack', 'estructuras', 'Soporte para barra'),
  g('banco-plano', 'Banco plano', 'Flat Bench', 'estructuras', 'Banco'),
  g('banco-inclinado', 'Banco inclinado', 'Incline Bench', 'estructuras', 'Banco'),
  g('banco-ajustable', 'Banco ajustable', 'Adjustable Bench', 'estructuras', 'Banco'),
  g('estacion-dominadas', 'Estación de dominadas', 'Pull-Up Station', 'estructuras', 'Barra fija', { m: ['espalda', 'biceps'], p: ['tiron-vertical'] }),
  g('paralelas', 'Paralelas', 'Dip Station', 'estructuras', 'Barras paralelas', { m: ['pecho', 'triceps'], p: ['empuje-vertical'] }),

  g('caminadora', 'Caminadora', 'Treadmill', 'cardio', 'Cardio', { p: ['acondicionamiento'], m: ['cuadriceps', 'pantorrillas'] }),
  g('bicicleta', 'Bicicleta estática', 'Stationary Bike', 'cardio', 'Cardio', { p: ['acondicionamiento'], m: ['cuadriceps'] }),
  g('eliptica', 'Elíptica', 'Elliptical', 'cardio', 'Cardio', { p: ['acondicionamiento'], m: ['cuadriceps', 'gluteos'] }),
  g('escaladora', 'Escaladora', 'Stair Climber', 'cardio', 'Cardio', { p: ['acondicionamiento'], m: ['gluteos', 'cuadriceps'] }),
  g('remo-ergometro', 'Remo', 'Rowing Machine', 'cardio', 'Cardio', { p: ['acondicionamiento'], m: ['espalda', 'cuadriceps'] }),

  A('cuerda-triceps', 'Cuerda de tríceps', 'Triceps Rope'), A('barra-recta', 'Barra recta para polea', 'Straight Bar'), A('agarre-v', 'Agarre V', 'V-Bar'),
  A('agarre-individual', 'Agarre individual', 'Single Handle'), A('tobillera', 'Tobillera para polea', 'Ankle Strap'),
  g('bandas', 'Bandas elásticas', 'Resistance Bands', 'accesorios', 'Resistencia elástica', { r: 'banda' }), A('straps', 'Straps', 'Lifting Straps', 'Ayuda de agarre'),

  g('cajon', 'Cajón', 'Plyo Box', 'funcional', 'Plataforma'), g('trx', 'Entrenamiento en suspensión', 'Suspension Trainer', 'funcional', 'Correas'),
  g('balon-medicinal', 'Balón medicinal', 'Medicine Ball', 'funcional', 'Balón'), g('cuerdas-batalla', 'Cuerdas de batalla', 'Battle Ropes', 'funcional', 'Cuerdas'),
  g('rueda-abdominal', 'Rueda abdominal', 'Ab Wheel', 'funcional', 'Rueda'), g('trineo', 'Trineo', 'Sled', 'funcional', 'Trineo'),
]
/** Puntos de partida al configurar el primer gimnasio. */
export const GEAR_PRESETS: [string, string[]][] = [['Gimnasio completo', GEAR.filter((x) => x.category !== 'funcional' && x.id !== 'straps').map((x) => x.id)], ['Mancuernas en casa', ['mancuernas', 'banco-ajustable']], ['Bandas en casa', ['bandas']], ['Solo peso corporal', []]]
export const GEAR_MAP = new Map(GEAR.map((x) => [x.id, x]))

const BAR = [['barra-olimpica'], ['discos']], CURL_BAR = [['barra-ez', 'barra-olimpica'], ['discos']]
const RACK = ['squat-rack', 'power-rack'], FLAT = ['banco-plano', 'banco-ajustable'], INCL = ['banco-inclinado', 'banco-ajustable'], ANY = ['banco-plano', 'banco-ajustable', 'banco-inclinado']
const DB = ['mancuernas'], LOW = ['low-pulley', 'adjustable-cable', 'cable-crossover'], HIGH = ['high-pulley', 'adjustable-cable', 'cable-crossover']
/** Requisitos por ejercicio: hacen falta TODOS los grupos; de cada grupo basta UN equipo. */
export const NEEDS: Record<string, string[][]> = {
  'press-banca': [...BAR, FLAT, RACK], 'press-banca-mancuernas': [DB, FLAT], 'press-inclinado-barra': [...BAR, INCL, RACK], 'press-inclinado-mancuernas': [DB, INCL],
  'press-suelo-mancuernas': [DB], 'press-pecho-maquina': [['chest-press']], 'press-pecho-banda': [['bandas']], 'flexiones-inclinadas': [[...ANY, 'cajon']],
  'aperturas-mancuernas': [DB, FLAT], 'cruce-poleas': [['cable-crossover'], ['agarre-individual']],
  'remo-barra': BAR, 'remo-mancuerna': [DB, FLAT], 'remo-pecho-apoyado': [DB, INCL], 'remo-polea': [['low-pulley', 'adjustable-cable'], ['agarre-v', 'barra-recta']],
  'remo-maquina': [['seated-row']], 'remo-banda': [['bandas']], 'remo-invertido': [['barra-olimpica', 'smith-machine'], [...RACK, 'smith-machine']],
  dominadas: [['estacion-dominadas']], 'dominadas-supinas': [['estacion-dominadas']], 'jalon-pecho': [['lat-pulldown', 'high-pulley']], 'jalon-banda': [['bandas']],
  'press-militar': [...BAR, RACK], 'press-hombro-mancuernas': [DB], 'press-hombro-maquina': [['shoulder-press']], 'press-hombro-banda': [['bandas']],
  'elevaciones-laterales': [DB], 'elevaciones-laterales-banda': [['bandas']], 'pajaros-mancuernas': [DB], 'face-pull': [HIGH, ['cuerda-triceps']],
  'curl-barra': [['barra-olimpica'], ['discos']], 'curl-ez': [['barra-ez'], ['discos']], 'curl-mancuernas': [DB], 'curl-martillo': [DB], 'curl-inclinado': [DB, INCL], 'curl-polea': [LOW, ['barra-recta', 'cuerda-triceps']], 'curl-banda': [['bandas']],
  'extension-polea': [['triceps-station', ...HIGH], ['cuerda-triceps', 'barra-recta', 'agarre-v']], 'extension-mancuerna-cabeza': [DB], 'press-frances': [...CURL_BAR, FLAT],
  'fondos-banco': [ANY], 'fondos-paralelas': [['paralelas']], 'extension-banda': [['bandas']],
  'sentadilla-barra': [...BAR, RACK], 'sentadilla-frontal': [...BAR, RACK], 'sentadilla-goblet': [DB], 'sentadilla-kettlebell': [['kettlebells']], prensa: [['leg-press']], 'extension-cuadriceps': [['leg-extension']],
  'sentadilla-bulgara': [DB, [...ANY, 'cajon']], 'zancadas-mancuernas': [DB], 'subida-banco': [[...ANY, 'cajon']],
  'peso-muerto': BAR, 'peso-muerto-rumano': BAR, 'rumano-mancuernas': [DB], 'rumano-kettlebell': [['kettlebells']], 'curl-femoral': [['lying-leg-curl']],
  'hip-thrust': [...BAR, FLAT], 'patada-polea': [LOW, ['tobillera']], 'elevacion-talones-mancuernas': [DB], 'elevacion-talones-maquina': [['calf-raise']],
  'crunch-polea': [HIGH, ['cuerda-triceps']], 'press-pallof': [['adjustable-cable', 'cable-crossover'], ['agarre-individual', 'cuerda-triceps']],
  'swing-kettlebell': [['kettlebells']], 'paseo-granjero': [DB],
  'press-inclinado-maquina': [['incline-chest-press']], 'pec-deck': [['pec-deck']], 'press-banca-smith': [['smith-machine'], ['discos'], FLAT], 'dominada-asistida': [['assisted-pull-up']], 'fondos-asistidos': [['assisted-dip']],
  'curl-maquina': [['biceps-curl-machine']], 'extension-triceps-maquina': [['triceps-extension-machine']], 'hack-squat': [['hack-squat']], 'sentadilla-smith': [['smith-machine'], ['discos']],
  'curl-femoral-sentado': [['seated-leg-curl']], 'hip-thrust-maquina': [['hip-thrust-machine']], 'abduccion-maquina': [['leg-abduction']], 'aduccion-maquina': [['leg-adduction']],
  cinta: [['caminadora']], bicicleta: [['bicicleta']], eliptica: [['eliptica']], escaladora: [['escaladora']], 'remo-ergometro': [['remo-ergometro']],
}
/** Equivalencia de las etiquetas de la versión 1, y de los ejercicios propios creados con ellas. */
export const TAG_NEEDS: Record<Exercise['equipment'][number], string[][]> = {
  barra: BAR, rack: [RACK], mancuernas: [DB], banco: [ANY], poleas: [['cable-crossover', 'adjustable-cable', 'high-pulley', 'low-pulley']],
  maquinas: [GEAR.filter((x) => x.category === 'maquinas').map((x) => x.id)], dominadas: [['estacion-dominadas']], paralelas: [['paralelas']], kettlebell: [['kettlebells']], banda: [['bandas']],
  smith: [['smith-machine']], cardio: [GEAR.filter((x) => x.category === 'cardio').map((x) => x.id)],
}
export const needsOf = (ex: Exercise): string[][] => ex.needs ?? NEEDS[ex.id] ?? ex.equipment.flatMap((t) => TAG_NEEDS[t])
