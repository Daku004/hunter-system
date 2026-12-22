/**
 * EXPORTAR PLAN. Genera el PDF con imágenes vectoriales incrustadas (o la foto propia del usuario).
 * Dos formatos: 'movil' (página estrecha, tema oscuro) e 'impresion' (A4, fondo blanco y casillas).
 */
import { jsPDF } from 'jspdf'
import type { Exercise, Gym, Profile, Program, Scheduled } from '@hunter/core/domain/schemas'
import { DAY_NAMES, muscleLabel, phaseLabel, weightSourceLabel } from '@hunter/core/domain/labels'
import { addDays, fmtDay, fmtMonth, fmtShort, weekday } from '@hunter/core/lib/dates'
import { gearFor, inventoryOf, loadSpec, needNames } from '@hunter/core/arsenal/inventory'
import { needsOf } from '@hunter/core/data/equipment'
import { needsWeight } from '@hunter/core/lib/units'
import { fmtLoad, fmtReps, fmtRest, resolveItem } from '@hunter/core/training/load'
import { dayMinutes } from '@hunter/core/training/generator'
import { cycleEnd } from '@hunter/core/training/schedule'
import { draw, type Ink, type Prim } from '@hunter/core/illustrations/engine'
import { DARK_INKS, LIGHT_INKS } from '@hunter/core/illustrations/svg'
import { POSES } from '@hunter/core/illustrations/poses'

export type PdfScope = { kind: 'completo' } | { kind: 'semana'; week: number } | { kind: 'dia'; dayId: string; week: number }
export interface PdfInput { program: Program; profile: Profile; exercises: Exercise[]
  /** Gimnasio del plan, si sigue existiendo. */
  gym?: Gym
  scope: PdfScope; format: 'movil' | 'impresion'; level: number; rank: string }

interface Theme { bg: string; panel: string; line: string; text: string; dim: string; accent: string; violet: string; inks: Record<Ink, string> }
const DARK: Theme = { bg: '#070a14', panel: '#0d1426', line: '#263459', text: '#eef3ff', dim: '#a3b1d3', accent: '#38b6ff', violet: '#a78bff', inks: DARK_INKS }
const LIGHT: Theme = { bg: '#ffffff', panel: '#f3f5fa', line: '#c5ccdc', text: '#10162a', dim: '#4a5570', accent: '#0b5cb8', violet: '#5b35c4', inks: LIGHT_INKS }

/** Las fuentes estándar del PDF usan WinAnsi: se sustituyen los símbolos que no contempla. */
const clean = (s: string) => s.replace(/→/g, '>').replace(/[≥]/g, '>=').replace(/[≤]/g, '<=').replace(/…/g, '...').replace(/[^\u0000-\u00ff–—‘’“”•€]/g, '')
export const pdfFileName = (i: Pick<PdfInput, 'program' | 'scope' | 'format'>) =>
  `hunter-ciclo-${i.program.cycle}-${i.scope.kind === 'completo' ? 'completo' : i.scope.kind === 'semana' ? `semana-${i.scope.week}` : `semana-${i.scope.week}-${i.scope.dayId}`}${i.format === 'impresion' ? '-impresion' : ''}.pdf`

export function buildPlanPdf({ program, profile, exercises, gym, scope, format, level, rank }: PdfInput): jsPDF {
  const phone = format === 'movil', inv = gym && inventoryOf(gym)
  const t = phone ? DARK : LIGHT
  const W = phone ? 100 : 210, H = phone ? 236 : 297, M = phone ? 6 : 15, CW = W - 2 * M
  const doc = new jsPDF({ unit: 'mm', format: [W, H], compress: true })
  const map = new Map(exercises.map((e) => [e.id, e]))
  doc.setProperties({ title: `${program.name} — HUNTER SYSTEM`, subject: 'Plan de entrenamiento', creator: 'HUNTER SYSTEM' })
  const top = phone ? 13 : 20, bottom = H - (phone ? 11 : 15)
  let y = top

  const paint = () => { doc.setFillColor(t.bg); doc.rect(0, 0, W, H, 'F') }
  const font = (size: number, bold = false, color = t.text) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color) }
  const lh = (size: number) => size * 0.3528 * 1.28
  const lines = (s: string, w: number, size: number, bold = false): string[] => { font(size, bold); return doc.splitTextToSize(clean(s), w) as string[] }
  const text = (s: string | string[], x: number, yy: number, size: number, bold = false, color = t.text, align: 'left' | 'center' | 'right' = 'left') => {
    font(size, bold, color)
    const ls = Array.isArray(s) ? s : [clean(s)]
    ls.forEach((l, i) => doc.text(l, x, yy + size * 0.3528 * 0.8 + i * lh(size), { align }))
    return ls.length * lh(size)
  }
  const panel = (x: number, yy: number, w: number, h: number) => { doc.setFillColor(t.panel); doc.setDrawColor(t.line); doc.setLineWidth(0.25); doc.rect(x, yy, w, h, 'FD') }
  const newPage = () => { doc.addPage([W, H]); paint(); y = top }
  const need = (h: number) => { if (y + h > bottom) newPage() }
  const S = phone ? { h1: 17, h2: 12.5, h3: 11, body: 9, small: 7.8 } : { h1: 26, h2: 16, h3: 12, body: 9.5, small: 8.5 }

  const picture = (prims: Prim[], x: number, yy: number, w: number) => {
    const k = w / 200, h = 160 * k
    doc.setFillColor(t.inks.edge); doc.rect(x, yy, w, h, 'F')
    doc.setLineCap('round')
    for (const p of prims) {
      const c = t.inks[p.ink]
      if (p.k === 'line') { doc.setDrawColor(c); doc.setLineWidth(p.w * k); doc.line(x + p.a[0] * k, yy + p.a[1] * k, x + p.b[0] * k, yy + p.b[1] * k) }
      else if (p.k === 'dot') { doc.setFillColor(c); doc.circle(x + p.c[0] * k, yy + p.c[1] * k, p.r * k, 'F') }
      else { doc.setDrawColor(c); doc.setLineWidth(p.w * k); doc.circle(x + p.c[0] * k, yy + p.c[1] * k, p.r * k, 'S') }
    }
    doc.setLineCap('butt')
  }
  /** Ocupa siempre w × 0,4 w: dos fotogramas, la foto propia o un marcador identificado. */
  const reference = (ex: Exercise | undefined, x: number, yy: number, w: number) => {
    const h = w * 0.4, pose = ex && POSES[ex.id]
    doc.setFillColor(t.inks.edge); doc.rect(x, yy, w, h, 'F')
    if (ex?.photo) {
      try {
        const p = doc.getImageProperties(ex.photo), k = Math.min(w / p.width, h / p.height)
        doc.addImage(ex.photo, p.fileType, x + (w - p.width * k) / 2, yy + (h - p.height * k) / 2, p.width * k, p.height * k)
        return h
      } catch { /* foto ilegible: se usa el marcador */ }
    }
    if (pose && ex) {
      picture(draw(pose.a, pose.gear, ex.primary, ex.secondary), x, yy, w / 2)
      picture(draw(pose.b, pose.gear, ex.primary, ex.secondary), x + w / 2, yy, w / 2)
      text('INICIO', x + 1.5, yy + 1.2, 6, true, t.dim); text('FINAL', x + w / 2 + 1.5, yy + 1.2, 6, true, t.dim)
    } else {
      doc.setDrawColor(t.line); doc.setLineWidth(0.3); doc.rect(x + 2, yy + 2, w - 4, h - 4, 'S')
      text('Ejercicio propio, sin imagen', x + w / 2, yy + h / 2 - 2, 7.5, true, t.dim, 'center')
    }
    return h
  }

  const phase = (w: number) => program.phases.find((p) => p.week === w)!
  const cover = () => {
    const cy = phone ? 34 : 70
    doc.setFillColor(t.accent); doc.rect(M, cy - (phone ? 14 : 24), phone ? 14 : 24, 1.2, 'F')
    text('HUNTER SYSTEM', M, cy - (phone ? 10 : 18), phone ? 10 : 14, true, t.accent)
    y = cy
    y += text(lines(program.name, CW, S.h1, true), M, y, S.h1, true) + 3
    y += text(lines(scope.kind === 'semana' ? `Semana ${scope.week} · ${phaseLabel[phase(scope.week).phase]}` : 'Plan mensual completo', CW, S.h3), M, y, S.h3, false, t.violet) + 7
    const rows = [['Cazador', profile.alias], ['Mes', fmtMonth(program.startDate)], ['Fechas', `${fmtShort(program.startDate)} – ${fmtShort(cycleEnd(program))}`], ['Objetivo', program.goalText], ['Rango y nivel', `Rango ${rank} · Nivel ${level}`], ['Frecuencia', `${program.days.length} ${program.days.length === 1 ? 'sesión' : 'sesiones'} por semana`], ...(program.gymName ? [['Gimnasio', program.gymName]] : [])]
    const lw = phone ? 26 : 42
    for (const [k, v] of rows) {
      const ls = lines(v, CW - lw - 3, S.body + 1, true), h = ls.length * lh(S.body + 1) + 4
      doc.setDrawColor(t.line); doc.setLineWidth(0.25); doc.line(M, y, W - M, y)
      text(k, M, y + 2, S.body, false, t.dim); text(ls, M + lw, y + 2, S.body + 1, true)
      y += h
    }
    doc.line(M, y, W - M, y); y += 6
    if (scope.kind === 'completo') {
      text('Metas del mes', M, y, S.h3, true, t.accent); y += lh(S.h3) + 1.5
      for (const g of program.targets) y += text(lines(`• ${g}`, CW, S.body), M, y, S.body) + 1
    }
    const note = lines('Las recomendaciones son orientativas y no sustituyen a un entrenador ni a un profesional sanitario. Detén cualquier ejercicio que cause dolor.', CW, S.small)
    text(note, M, Math.max(y + 4, bottom - note.length * lh(S.small)), S.small, false, t.dim)
  }

  const slots = (w: number) => program.schedule.filter((s) => s.week === w && !s.skipped).sort((a, b) => a.date.localeCompare(b.date))
  const calendar = () => {
    newPage()
    text('Calendario semanal', M, y, S.h2, true); y += lh(S.h2) + 3
    for (const w of scope.kind === 'semana' ? [scope.week] : program.phases.map((p) => p.week)) {
      const ph = phase(w), list = slots(w), rowH = lh(S.body) + (phone ? 2.4 : 1)
      const desc = lines(ph.description, CW - 6, S.small)
      // Se dibujan los 7 días para ver también los descansos.
      const from = addDays(program.startDate, (w - 1) * 7), days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
      const outside = list.filter((s) => !days.includes(s.date))
      const rows = [...days.map((d): [string, Scheduled[]] => [d, list.filter((s) => s.date === d)]), ...outside.map((s): [string, Scheduled[]] => [s.date, [s]])]
      const h = 3 + lh(S.h3) + 1 + desc.length * lh(S.small) + 2 + rows.length * rowH + 2
      need(h)
      panel(M, y, CW, h)
      let yy = y + 3
      text(`Semana ${w}: ${phaseLabel[ph.phase]}`, M + 3, yy, S.h3, true, t.accent); text(`RIR ${ph.rir}`, W - M - 3, yy, S.body, true, t.violet, 'right')
      yy += lh(S.h3) + 1; yy += text(desc, M + 3, yy, S.small, false, t.dim) + 2
      for (const [d, ss] of rows) {
        const names = ss.map((s) => program.days.find((x) => x.id === s.dayId)?.name).join(' + ')
        text(`${phone ? DAY_NAMES[weekday(d)].slice(0, 3) : DAY_NAMES[weekday(d)]} ${fmtShort(d)}`, M + 3, yy, S.body, !!names, names ? t.text : t.dim)
        text(names || 'Descanso', M + (phone ? 27 : 45), yy, S.body, !!names, names ? t.text : t.dim)
        yy += rowH
      }
      y += h + (phone ? 4 : 3)
    }
  }

  const card = (dayId: string, idx: number, week: number | null) => {
    const item = program.days.find((d) => d.id === dayId)!.items[idx], ex = map.get(item.exerciseId)
    const r = resolveItem(item, week ? phase(week) : { ...program.phases[0], setDelta: 0, loadFactor: 1 }, ex, profile.unit, inv), unit = ex ? loadSpec(ex, profile.unit, inv).unit : profile.unit
    const gear = ex ? (inv && gearFor(ex, inv)?.map((g) => g.name)) ?? needNames(needsOf(ex)) : []
    const pad = phone ? 3 : 4, inner = CW - 2 * pad
    const imgW = phone ? inner : 82, tx = phone ? M + pad : M + pad + imgW + 5, tw = phone ? inner : inner - imgW - 5
    const name = lines(`${idx + 1}. ${ex?.name ?? 'Ejercicio eliminado'}`, tw, S.h3, true)
    const mus = ex ? lines([ex.primary, ...ex.secondary].map((m) => muscleLabel[m]).join(', '), tw, S.small) : []
    const eq = lines(`Equipo: ${gear.join(', ') || 'peso corporal'}`, tw, S.small)
    const stats: [string, string][] = [['Series', String(r.sets)], ['Objetivo', fmtReps(r, ex)], [ex?.loadType === 'cardio' ? 'Intensidad' : 'Peso objetivo', fmtLoad(r.weightKg, unit, ex)], ['Descanso', fmtRest(r.restSec)]]
    const cellW = tw / 2, cells = stats.map(([k, v]) => [k, lines(v, cellW - 2, S.body + 0.5, true)] as const)
    const rowH = [0, 2].map((i) => lh(S.small) + Math.max(cells[i][1].length, cells[i + 1][1].length) * lh(S.body + 0.5) + 1.2)
    const extra: string[] = []
    if (ex && needsWeight(ex)) {
      if (r.weightKg == null) extra.push(`Por calibrar: elige un peso que te deje unas ${r.rir} repeticiones en reserva y anótalo.`)
      else if (item.weightSource === 'estimado') extra.push(`${weightSourceLabel.estimado}: ajústalo si queda pesado.`)
    }
    if (ex?.loadType === 'cardio') extra.push('Ritmo continuo que te permita hablar con frases cortas.')
    else if (week) extra.push(`Termina cada serie con unas ${r.rir} repeticiones en reserva.`)
    else {
      const weeks = program.phases.map((p) => ({ p, q: resolveItem(item, p, ex, profile.unit, inv) }))
      const same = weeks.every(({ q }) => q.sets === item.sets && q.weightKg === item.weightKg)
      extra.push(same ? `Repeticiones en reserva por semana: ${weeks.map(({ p }) => p.rir).join(', ')}.`
        : `Por semana: ${weeks.map(({ p, q }) => `S${p.week} ${q.sets} series${q.weightKg != null && q.weightKg !== item.weightKg ? ` con ${fmtLoad(q.weightKg, unit)}` : ''}, RIR ${p.rir}`).join(' · ')}.`)
    }
    if (ex?.loadType === 'asistida') extra.push('El peso de esta máquina es ayuda: más kilos la hacen más fácil.')
    if (item.note) extra.push(`Nota: ${item.note}`)
    const steps = (ex?.steps ?? []).slice(0, 5).map((s, i) => lines(`${i + 1}. ${s}`, tw, S.body))
    const ext = extra.map((s) => lines(s, tw, S.small))
    const textH = name.length * lh(S.h3) + (mus.length + eq.length) * lh(S.small) + 2 + rowH[0] + rowH[1] + 1 + steps.reduce((a, l) => a + l.length * lh(S.body) + 0.4, 0) + 1 + ext.reduce((a, l) => a + l.length * lh(S.small) + 0.4, 0)
    const imgH = imgW * 0.4, log = phone ? 0 : 11
    const avoid = phone ? [] : lines(`Evita: ${(ex?.mistakes ?? []).join(' ')}`, imgW, S.small)
    const h = (phone ? imgH + 2.5 + textH : Math.max(imgH + 3 + avoid.length * lh(S.small), textH)) + 2 * pad + log
    need(h) // el bloque entero pasa de página: nunca se corta
    panel(M, y, CW, h)
    reference(ex, M + pad, y + pad, imgW)
    if (!phone && ex?.mistakes.length) text(avoid, M + pad, y + pad + imgH + 3, S.small, false, t.dim)
    let yy = y + pad + (phone ? imgH + 2.5 : 0)
    yy += text(name, tx, yy, S.h3, true)
    yy += text(mus, tx, yy, S.small, false, t.violet)
    yy += text(eq, tx, yy, S.small, false, t.dim) + 2
    cells.forEach(([k, v], i) => { const cx = tx + (i % 2) * cellW, cy = yy + (i > 1 ? rowH[0] : 0); text(k, cx, cy, S.small, false, t.dim); text(v, cx, cy + lh(S.small), S.body + 0.5, true, i === 2 ? t.accent : t.text) })
    yy += rowH[0] + rowH[1] + 1
    for (const l of steps) yy += text(l, tx, yy, S.body) + 0.4
    yy += 1
    for (const l of ext) yy += text(l, tx, yy, S.small, false, t.dim) + 0.4
    if (!phone) {
      // Casillas para anotar a mano peso × repeticiones
      const ly = y + h - log - 1, n = r.sets, bw = (inner - 2 * (n - 1)) / n
      for (let i = 0; i < n; i++) { const bx = M + pad + i * (bw + 2); doc.setDrawColor(t.line); doc.setLineWidth(0.25); doc.setFillColor('#ffffff'); doc.rect(bx, ly, bw, 9, 'FD'); text(`Serie ${i + 1}:       ${ex?.loadType === 'cardio' ? 'min' : ex && (ex.loadType === 'banda' || ex.loadType === 'corporal') ? (ex.metric === 'segundos' ? 's' : 'reps') : `${unit}  ×`}`, bx + 1.5, ly + 3, 7.5, false, t.dim) }
    }
    y += h + (phone ? 4 : 4.5)
  }

  const day = (dayId: string, week: number | null, first = false) => {
    if (!first) newPage()
    const i = program.days.findIndex((d) => d.id === dayId), d = program.days[i]
    if (!d) throw new Error('Ese día ya no existe en el plan.')
    if (first) { text('HUNTER SYSTEM', M, y, S.body, true, t.accent); y += lh(S.body) + 1; y += text(lines(`${program.name} · ${profile.alias}`, CW, S.small), M, y, S.small, false, t.dim) + 3 }
    const focus = d.focus.slice(0, 3).map((m) => muscleLabel[m]).join(', ')
    y += text(lines(`DÍA ${i + 1} — ${d.name.toUpperCase()}`, CW, S.h2, true), M, y, S.h2, true) + 1
    const date = week ? slots(week).find((s) => s.dayId === dayId)?.date : undefined
    const meta = [focus, `unos ${dayMinutes(d, map)} min`, date ? fmtDay(date) : '', week ? `Semana ${week}, ${phaseLabel[phase(week).phase].toLowerCase()}` : ''].filter(Boolean).join(' · ')
    y += text(lines(meta, CW, S.body), M, y, S.body, false, t.dim) + 1
    y += text(lines('Calienta 5-8 minutos y haz una o dos series suaves del primer ejercicio.', CW, S.small), M, y, S.small, false, t.dim) + 3
    d.items.forEach((_, k) => card(dayId, k, week))
  }

  paint()
  if (scope.kind === 'dia') day(scope.dayId, scope.week, true)
  else {
    cover(); calendar()
    for (const d of program.days) day(d.id, scope.kind === 'semana' ? scope.week : null)
    newPage()
    text('Recuperación y seguridad', M, y, S.h2, true); y += lh(S.h2) + 3
    for (const r of [...program.recovery, ...program.warnings]) { const l = lines(`• ${r}`, CW, S.body); need(l.length * lh(S.body)); y += text(l, M, y, S.body) + 2 }
    y += 2
    y += text(lines('RIR: repeticiones en reserva, las que aún podrías hacer con buena técnica al terminar la serie.', CW, S.small), M, y, S.small, false, t.dim)
  }

  const pages = doc.getNumberOfPages(), stamp = new Date().toLocaleDateString('es')
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    text(`Generado el ${stamp}`, M, H - (phone ? 7 : 10), 7, false, t.dim)
    text(`${i} / ${pages}`, W - M, H - (phone ? 7 : 10), 7, true, t.dim, 'right')
    if (i > 1) { text(program.name, M, phone ? 5 : 9, 7, false, t.dim); text('HUNTER SYSTEM', W - M, phone ? 5 : 9, 7, true, t.accent, 'right') }
  }
  return doc
}
