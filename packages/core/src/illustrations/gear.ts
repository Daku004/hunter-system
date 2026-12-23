/** Imagen de cada equipo: un dibujo propio o alguien usándolo. */
import { NEEDS } from '@hunter/core/data/equipment'

/** Dibujos propios para lo que no se entiende mejor con una persona usándolo. Lienzo de 160 × 100. */
const ART: Record<string, string> = {
  mancuernas: 'M50 38h60M42 24v28M50 20v36M110 20v36M118 24v28M50 76h60M42 66v20M50 62v28M110 62v28M118 66v20',
  'barra-olimpica': 'M10 50h140M32 40v20M128 40v20M36 40v20M124 40v20', 'barra-ez': 'M12 50h36l12-12 12 18 8-6 8 6 12-18 12 12h36M36 40v20M124 40v20',
  discos: 'M58 20a30 30 0 1 0 0 60 30 30 0 0 0 0-60zM58 44a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM112 34a20 20 0 1 0 0 40 20 20 0 0 0 0-40zM112 50a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  kettlebells: 'M64 42a26 26 0 1 0 32 0M62 46c-4-34 40-34 36 0M70 44c0-20 20-20 20 0', 'squat-rack': 'M50 90V14M110 90V14M36 90h28M96 90h28M50 34h10v-6M110 34h-10v-6M50 82h60',
  'power-rack': 'M40 90V14h64v76M58 78V8h64v70M40 14l18-6M104 14l18-6M40 90l18-12M104 90l18-12M40 56h64', 'banco-plano': 'M24 46h112v10H24zM42 56v32M118 56v32M32 88h20M108 88h20',
  'banco-inclinado': 'M46 60 88 16l10 9-40 44zM60 66h56v10H60zM72 76v14M108 76v14M62 90h54', 'banco-ajustable': 'M34 58 78 22l7 9-40 36zM60 60h62v10H60zM74 70v20M112 70v20M62 90h62M52 64a30 30 0 0 0 12 20',
  'cuerda-triceps': 'M80 10v16M80 26c-6 16-26 24-28 52M80 26c6 16 26 24 28 52M46 78h12v8H46zM102 78h12v8h-12z', 'barra-recta': 'M80 16v24M72 40h16M22 48h116M22 42v12M138 42v12', 'agarre-v': 'M80 12v18M80 30 50 74M80 30l30 44M40 70l20 10M100 80l20-10',
  'agarre-individual': 'M80 10v16M80 26 52 72M80 26l28 46M48 72h64v10H48z', tobillera: 'M44 40c0-16 72-16 72 0v24c0 16-72 16-72 0zM44 40c0 14 72 14 72 0M80 74v14M74 88h12',
  bandas: 'M30 50c0-34 100-34 100 0s-100 34-100 0zM42 50c0-22 76-22 76 0s-76 22-76 0z', straps: 'M36 30h70a18 18 0 0 1 0 36H52M36 30v12h68M52 60v12', cajon: 'M36 40 84 26l42 14-48 16zM36 40v36l42 16V56M126 40v36L78 92',
  trx: 'M80 8v16M80 24 56 70M80 24l24 46M46 70h20v10H46zM94 70h20v10H94z', 'balon-medicinal': 'M80 18a32 32 0 1 0 0 64 32 32 0 0 0 0-64zM50 40c20 12 40 12 60 0M50 62c20-12 40-12 60 0',
  'cuerdas-batalla': 'M16 40c16-26 30 26 46 0s30 26 46 0 26 12 36 6M16 66c16-26 30 26 46 0s30 26 46 0 26 12 36 6', 'rueda-abdominal': 'M80 22a28 28 0 1 0 0 56 28 28 0 0 0 0-56zM28 50h104M28 45v10M132 45v10M80 40a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', trineo: 'M26 82h92l14-10M46 82V20M94 82V20M46 40h48M66 82V54h12v28',
}
/** Lo que se reconoce mejor con la persona usándolo reutiliza las ilustraciones de técnica. */
const DEMO: Record<string, string> = { 'cable-crossover': 'cruce-poleas', 'adjustable-cable': 'press-pallof', 'high-pulley': 'face-pull', 'low-pulley': 'curl-polea', 'triceps-station': 'extension-polea', 'smith-machine': 'sentadilla-smith', 'estacion-dominadas': 'dominadas', 'lat-pulldown': 'jalon-pecho' }
const demoOf = (id: string) => DEMO[id] ?? Object.keys(NEEDS).find((e) => NEEDS[e].length === 1 && NEEDS[e][0].length === 1 && NEEDS[e][0][0] === id)
/** `path` es un trazo de 160 × 100; `exerciseId`, la ilustración que lo muestra en uso. null si no hay ninguna. */
export function gearArt(id: string, worksAs?: string): { path?: string; exerciseId?: string } | null {
  for (const k of [id, worksAs]) { if (!k) continue; if (ART[k]) return { path: ART[k] }; const e = demoOf(k); if (e) return { exerciseId: e } }
  return null
}
