/** Arsenal del cazador y catálogo de ejercicios. */
import { EQUIPMENT, GEAR_CATEGORIES, GEAR_STATUS, JOINTS, LOAD_TYPES, MUSCLES, PATTERNS, RESISTANCES, TEMP_STATUS, type Exercise, type Gear, type Gym, type GymItem, type Joint } from '@hunter/core/domain/schemas'
import { difficultyLabel, equipmentLabel, gearCategoryLabel, gearStatusLabel, jointLabel, loadLabel, muscleLabel, patternLabel, resistanceLabel, tagLabel } from '@hunter/core/domain/labels'
import { GEAR, GEAR_MAP, needsOf } from '@hunter/core/data/equipment'
import { canDo, configText, exercisesWith, missingGear, needNames, tagsFor } from '@hunter/core/arsenal/inventory'
import { gearArt } from '@hunter/core/illustrations/gear'
import * as Gyms from '@hunter/core/rules/gyms'
import { assertExerciseFree, blankExercise, customExercise, readLines } from '@hunter/core/rules/journal'
import { alternatives, conflicts } from '@hunter/core/training/selection'
import { activeOf, byName, gearNames, gymFit, plural, type Outcome } from './shared'
import { exercisesOf, find, inventory, settingsOf, type Ctx } from './state'

const options = <T extends string>(ids: readonly T[], names: Record<T, string>) => ids.map((id) => ({ id, name: names[id] }))
const byAge = (l: Gym[]) => [...l].sort((a, b) => a.createdAt - b.createdAt)
const gymOf = (c: Ctx) => c.db.gyms.find((g) => g.id === settingsOf(c.db).activeGymId)
const active = (c: Ctx): Gym => { const g = gymOf(c); if (!g) throw new Error('Primero crea un gimnasio.'); return g }
const unitOf = (c: Ctx) => c.db.profile[0]?.unit ?? 'kg'
const tempOf = (c: Ctx, id: string) => c.db.tempStatus.find((t) => t.id === id && t.until > c.env.now)?.status
const stateOf = (c: Ctx, i: GymItem) => (i.status === 'disponible' ? tempOf(c, i.id) ?? 'disponible' : i.status)
const art = (g: { id: string; catalogId?: string; worksAs?: string }) => { const a = gearArt(g.catalogId ?? g.id, g.worksAs); return { path: a?.path ?? '', exerciseId: a?.exerciseId ?? '' } }
const words = (g: Gear | GymItem, alias: string) => [g.name, alias, g.kind, ...g.muscles.map((m) => muscleLabel[m])].join(' ')
const saveGym = (g: Gym): Outcome => ({ changes: { put: { gyms: [g] } } })
const editGym = (c: Ctx, fn: (g: Gym) => void) => saveGym(Gyms.editGym(active(c), c.env, fn))
const own = (c: Ctx, id: string) => find(c.db.customGear, id, 'Ese equipo ya no está en tu catálogo.')

/** Lo que se escribe en la ficha de un equipo. */
export interface GearForm { name: string; unit: Gear['unit']; load: Gyms.LoadForm; status?: GymItem['status']; notes?: string; worksAs: string; category: Gear['category']; resistance: Gear['resistance']; kind: string; muscles: Gear['muscles']; patterns: Gear['patterns']; photo?: string | null }
const fill = <T extends Gear | GymItem>(g: T, f: GearForm): T => {
  if (!f.name.trim()) throw new Error('Escribe un nombre para el equipo.')
  const { photo: _p, worksAs: _w, ...rest } = g
  return { ...rest, name: f.name.trim(), unit: f.unit, ...Gyms.readLoad(f.load, f.unit, f.resistance), category: f.category, resistance: f.resistance, kind: f.kind.trim(), muscles: f.muscles, patterns: f.patterns, ...(f.worksAs ? { worksAs: f.worksAs } : {}), ...(f.photo ? { photo: f.photo } : {}) } as T
}
export interface ExerciseForm { name: string; primary: Exercise['primary']; secondary: Exercise['secondary']; pattern: Exercise['pattern']; loadType: Exercise['loadType']; metric: Exercise['metric']; difficulty: string; perHand: boolean; unilateral: boolean; needs: string[][]; stress: Joint[]; description: string; steps: string; mistakes: string; photo?: string | null }

export const arsenalViews = {
  arsenal: (c: Ctx) => {
    const g = gymOf(c), gyms = byAge(c.db.gyms), plan = activeOf(c), names = gearNames(c)
    if (!g) return null
    const ok = g.items.filter((i) => stateOf(c, i) === 'disponible').length
    return {
      id: g.id, name: g.name, gyms: gyms.map((x) => ({ id: x.id, name: x.name, detail: `${x.items.length}` })), canDelete: gyms.length > 1, deleting: `Se borra su inventario de ${plural(g.items.length, 'equipo', 'equipos')}. Tus planes y entrenamientos anteriores conservan el nombre del gimnasio y del equipo usado.`,
      stats: [['Equipos registrados', `${g.items.length}`, ''], ['Máquinas', `${g.items.filter((i) => i.category === 'maquinas' || i.category === 'poleas').length}`, ''], ['Categorías', `${new Set(g.items.map((i) => i.category)).size} de ${GEAR_CATEGORIES.length}`, ''], ['Disponibles ahora', `${ok}`, ok < g.items.length ? `${g.items.length - ok} sin poder usarse` : '']],
      fit: plan ? gymFit(c, plan) : null, use: plan ? 'Si has cambiado el equipo, puedes pedir una propuesta nueva. Tu plan actual sigue igual hasta que la apruebes.' : 'Genera una propuesta con el equipo de este gimnasio.',
      categories: options(GEAR_CATEGORIES.filter((k) => g.items.some((i) => i.category === k)), gearCategoryLabel), states: options(['disponible', ...TEMP_STATUS] as const, gearStatusLabel),
      items: [...g.items].sort((a, b) => GEAR_CATEGORIES.indexOf(a.category) - GEAR_CATEGORIES.indexOf(b.category)).map((i) => { const s = stateOf(c, i); return { id: i.id, name: i.name, detail: configText(i), category: i.category, state: s, label: `${gearStatusLabel[s]}${i.status === 'disponible' && s !== 'disponible' ? ' (hoy)' : ''}`, words: words(i, names.get(i.catalogId)?.alias ?? ''), photo: i.photo ?? null, art: art(i) } }),
    }
  },
  /** Catálogo de equipamiento para añadir al gimnasio activo. */
  gearCatalog: (c: Ctx) => {
    const have = new Map<string, number>(); for (const i of gymOf(c)?.items ?? []) have.set(i.catalogId, (have.get(i.catalogId) ?? 0) + 1)
    return { categories: options(GEAR_CATEGORIES, gearCategoryLabel), items: [...gearNames(c).values()].map((g) => ({ id: g.id, name: g.name, detail: `${g.custom ? 'Propio' : g.alias}${have.has(g.id) ? ` · ya tienes ${have.get(g.id)}` : ''}`, category: g.category, custom: !!g.custom, words: words(g, g.alias), photo: g.photo ?? null, art: art(g) })) }
  },
  /** Ficha de un equipo del gimnasio (`itemId`), de uno propio del catálogo (`gearId`) o de uno nuevo. null si ya no existe. */
  gearForm: (c: Ctx, i: { itemId?: string; gearId?: string }) => {
    const item = i.itemId ? gymOf(c)?.items.find((x) => x.id === i.itemId) : undefined, g: Gear | GymItem | undefined = i.itemId ? item : i.gearId ? c.db.customGear.find((x) => x.id === i.gearId) : Gyms.blankGear(unitOf(c), c.env)
    if (!g) return null
    const uses = item ? exercisesWith({ id: item.catalogId, worksAs: item.worksAs }, exercisesOf(c.db)) : [], base = item && gearNames(c).get(item.catalogId)
    return {
      form: { name: g.name, unit: g.unit, load: Gyms.loadForm(g), status: item?.status ?? 'disponible', notes: item?.notes ?? '', worksAs: g.worksAs ?? '', category: g.category, resistance: g.resistance, kind: g.kind, muscles: g.muscles, patterns: g.patterns, photo: g.photo ?? null },
      item: !!item, sub: item ? [gearCategoryLabel[item.category], base?.alias, configText(item)].filter(Boolean).join(' · ') : '', art: art(g), temp: item ? tempOf(c, item.id) ?? null : null, custom: !item || !GEAR_MAP.has(item.catalogId),
      uses: uses.map((e) => ({ id: e.id, name: e.name })), statuses: options(GEAR_STATUS, gearStatusLabel), temps: options(TEMP_STATUS, gearStatusLabel), categories: options(GEAR_CATEGORIES, gearCategoryLabel), muscles: options(MUSCLES, muscleLabel), patterns: options(PATTERNS, patternLabel),
      resistances: RESISTANCES.map((r) => ({ id: r, name: resistanceLabel[r], detail: Gyms.measured(r) ? 'carga' : '' })),
      // Al elegir uno se copian sus datos.
      like: GEAR.map((x) => ({ id: x.id, name: x.name, detail: x.alias, category: x.category, resistance: x.resistance, muscles: x.muscles, patterns: x.patterns })),
    }
  },
  exercises: (c: Ctx) => {
    const me = c.db.profile[0], inv = inventory(c.db)
    return {
      muscles: options(MUSCLES, muscleLabel), patterns: options(PATTERNS, patternLabel), equipment: [{ id: 'nada', name: 'Peso corporal' }, ...options(EQUIPMENT, equipmentLabel)],
      list: exercisesOf(c.db).map((e) => ({ id: e.id, name: e.name, sub: `${muscleLabel[e.primary]} · ${difficultyLabel[e.difficulty]}${e.custom ? ' · Propio' : ''}`, muscles: [e.primary, ...e.secondary], pattern: e.pattern, equipment: e.equipment.length ? e.equipment : ['nada'], fits: !conflicts(e, me, inv).length })),
    }
  },
  /** Ficha completa de un ejercicio. null si ya no existe. */
  exercisePage: (c: Ctx, i: { exerciseId: string }) => {
    const all = exercisesOf(c.db), e = all.find((x) => x.id === i.exerciseId), inv = inventory(c.db), names = gearNames(c)
    if (!e) return null
    return {
      name: e.name, description: e.description, steps: e.steps, mistakes: e.mistakes, custom: !!e.custom,
      facts: [
        ['Principal', muscleLabel[e.primary]], ['Secundarios', e.secondary.map((m) => muscleLabel[m]).join(', ') || 'Ninguno'], ['Movimiento', patternLabel[e.pattern]], ['Equipo', needNames(needsOf(e), names).join(' + ') || 'Peso corporal'],
        [inv.gymName, canDo(e, inv) ? 'Se puede hacer' : `Falta: ${missingGear(e, inv, names).join(', ')}`], ['Dificultad', difficultyLabel[e.difficulty]], ['Zonas que carga', (Object.keys(e.stress) as Joint[]).map((j) => `${jointLabel[j]}${e.stress[j] === 2 ? ' (más)' : ''}`).join(', ') || 'Bajo impacto'],
        ...(e.tags.length ? [['Características', e.tags.map((t) => tagLabel[t]).join(', ')]] : []),
      ],
      alternatives: alternatives(e, all, c.db.profile[0], inv).slice(0, 5).map((a) => ({ id: a.id, name: a.name })),
    }
  },
  exerciseForm: (c: Ctx, i: { exerciseId?: string }) => {
    const e = i.exerciseId ? find(c.db.customExercises, i.exerciseId, 'Ese ejercicio ya no existe.') : blankExercise(c.env)
    return {
      form: { name: e.name, primary: e.primary, secondary: e.secondary, pattern: e.pattern, loadType: e.loadType, metric: e.metric, difficulty: `${e.difficulty}`, perHand: e.perHand, unilateral: e.unilateral, needs: needsOf(e), stress: Object.keys(e.stress), description: e.description, steps: e.steps.join('\n'), mistakes: e.mistakes.join('\n'), photo: e.photo ?? null },
      muscles: options(MUSCLES, muscleLabel), patterns: options(PATTERNS, patternLabel), loads: options(LOAD_TYPES, loadLabel), difficulties: ([1, 2, 3] as const).map((n) => ({ id: `${n}`, name: difficultyLabel[n] })), joints: options(JOINTS, jointLabel),
      gear: [...gearNames(c).values()].map((g) => ({ id: g.id, name: g.name, detail: g.alias })).sort(byName),
    }
  },
}

export const arsenalActions = {
  createGym: (c: Ctx, i: { name: string }): Outcome => { const g = Gyms.createGym(i.name, [], unitOf(c), c.db.gyms, c.env); return { changes: { put: { gyms: [g], settings: [{ ...settingsOf(c.db), activeGymId: g.id }] } } } },
  activateGym: (c: Ctx, i: { gymId: string }): Outcome => ({ changes: { put: { settings: [{ ...settingsOf(c.db), activeGymId: find(c.db.gyms, i.gymId, 'Ese gimnasio ya no existe.').id }] } } }),
  renameGym: (c: Ctx, i: { name: string }): Outcome => { const g = active(c), name = Gyms.cleanName(i.name, c.db.gyms, g.id); return editGym(c, (x) => { x.name = name }) },
  duplicateGym: (c: Ctx): Outcome => saveGym(Gyms.duplicateGym(active(c).id, c.db.gyms, c.env)),
  /** El historial guarda su propia copia del gimnasio y del equipo: no cambia. */
  deleteGym: (c: Ctx): Outcome => {
    const g = active(c), next = Gyms.activeAfterDelete(g.id, byAge(c.db.gyms), g.id)
    return { changes: { remove: { gyms: [g.id], tempStatus: g.items.map((i) => i.id) }, put: { settings: [{ ...settingsOf(c.db), activeGymId: next }] } } }
  },
  addGear: (c: Ctx, i: { ids: string[] }): Outcome => editGym(c, (g) => { g.items.push(...Gyms.itemsFrom(i.ids, c.db.customGear, unitOf(c), c.env)) }),
  saveGear: (c: Ctx, i: { itemId: string; form: GearForm }): Outcome => editGym(c, (g) => { const old = find(g.items, i.itemId, 'Ese equipo ya no está en el inventario.'); Gyms.saveItem(g, { ...fill(old, i.form), status: i.form.status ?? old.status, notes: (i.form.notes ?? old.notes).slice(0, 2000) }) }),
  duplicateGear: (c: Ctx, i: { itemId: string }): Outcome => editGym(c, (g) => Gyms.duplicateItem(g, i.itemId, c.env)),
  removeGear: (c: Ctx, i: { itemId: string }): Outcome => { const out = editGym(c, (g) => { g.items = g.items.filter((x) => x.id !== i.itemId) }); return { changes: { ...out.changes, remove: { tempStatus: [i.itemId] } } } },
  /** Guarda un equipo propio en el catálogo. Si es nuevo, también se añade al gimnasio. */
  saveCustomGear: (c: Ctx, i: { gearId?: string; form: GearForm }): Outcome => {
    const g = Gyms.customGear(fill(i.gearId ? own(c, i.gearId) : Gyms.blankGear(i.form.unit, c.env), i.form)), out = i.gearId ? {} : editGym(c, (x) => { x.items.push(...Gyms.itemsFrom([g.id], [g], unitOf(c), c.env)) }).changes
    return { changes: { put: { ...out?.put, customGear: [g] } } }
  },
  /** Las copias que ya están en un gimnasio se mantienen. */
  deleteCustomGear: (c: Ctx, i: { gearId: string }): Outcome => { Gyms.assertGearFree(i.gearId, c.db.customExercises); return { changes: { remove: { customGear: [own(c, i.gearId).id] } } } },
  saveExercise: (c: Ctx, i: { exerciseId?: string; form: ExerciseForm }): Outcome => {
    const f = i.form, { photo: _p, ...old } = i.exerciseId ? find(c.db.customExercises, i.exerciseId, 'Ese ejercicio ya no existe.') : blankExercise(c.env)
    if (!f.name.trim()) throw new Error('Escribe un nombre para el ejercicio.')
    const e = customExercise({
      ...old, name: f.name.trim(), primary: f.primary, secondary: f.secondary.filter((m) => m !== f.primary), pattern: f.pattern, loadType: f.loadType, metric: f.loadType === 'cardio' ? 'segundos' : f.metric, difficulty: Number(f.difficulty) as Exercise['difficulty'], perHand: f.loadType === 'mancuerna' && f.perHand, unilateral: f.unilateral,
      needs: f.needs, equipment: tagsFor(f.needs), stress: Object.fromEntries(f.stress.map((j) => [j, old.stress[j] ?? 2])), description: f.description.trim().slice(0, 300), steps: readLines(f.steps), mistakes: readLines(f.mistakes), ...(f.photo ? { photo: f.photo } : {}),
    })
    return { changes: { put: { customExercises: [e] } }, result: { exerciseId: e.id } }
  },
  deleteExercise: (c: Ctx, i: { exerciseId: string }): Outcome => { assertExerciseFree(i.exerciseId, c.db.programs, c.db.sessions); return { changes: { remove: { customExercises: [find(c.db.customExercises, i.exerciseId, 'Ese ejercicio ya no existe.').id] } } } },
}
