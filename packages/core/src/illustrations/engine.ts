/**
 * Motor de ilustraciones originales: un maniquí 2D definido por posturas y resuelto con
 * cinemática inversa. Produce primitivas neutras que se dibujan igual en SVG (app) y en
 * vectores dentro del PDF, por lo que las imágenes no dependen de red ni de terceros.
 * Lienzo: 200 × 160, suelo en y = 148.
 */
import type { Muscle } from '@hunter/core/domain/schemas'

export type P = [number, number]
export type Ink = 'edge' | 'far' | 'body' | 'primary' | 'secondary' | 'gear' | 'pad' | 'floor'
export type Prim =
  | { k: 'line'; a: P; b: P; w: number; ink: Ink }
  | { k: 'dot'; c: P; r: number; ink: Ink }
  | { k: 'ring'; c: P; r: number; w: number; ink: Ink }

export interface SidePose {
  v: 's'; hip: P
  /** Inclinación del tronco en grados: 0 vertical, 90 boca abajo mirando a la derecha, -90 boca arriba. */
  t: number
  hand: P; foot: P; hand2?: P; foot2?: P
  /** Sentido de flexión de codo y rodilla (1 o -1). */
  eb?: number; kb?: number; eb2?: number; kb2?: number
  /** Inclinación extra de la cabeza. */
  h?: number
  /** Desplazamiento tobillo → punta del pie (para talones elevados). */
  toe?: P
}
export interface FrontPose { v: 'f'; hip: P; hand: P; foot: P; eb?: number; kb?: number }
export type Pose = SidePose | FrontPose
export type Joint2D = 'hand' | 'hand2' | 'foot' | 'hip' | 'shoulder' | 'chest'
export type Gear =
  | ['pad' | 'post' | 'bed', number, number, number, number]
  | ['bar' | 'db' | 'kb' | 'roll', Joint2D]
  | ['cable' | 'band', number, number, Joint2D]
  | ['tube', number, number]
export interface Illustration { a: Pose; b: Pose; gear: Gear[] }

const TORSO = 40, UPPER = 21, FORE = 20, THIGH = 31, SHIN = 31
const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k]
const unit = (a: P, b: P): P => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
}
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
/** Devuelve [articulación intermedia, extremo alcanzable]. */
export function solve(a: P, target: P, l1: number, l2: number, sign: number): [P, P] {
  const u = unit(a, target)
  const d = Math.min(Math.max(Math.hypot(target[0] - a[0], target[1] - a[1]), Math.abs(l1 - l2) + 0.5), l1 + l2 - 0.05)
  const end = add(a, u, d)
  const m = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - m * m)) * sign
  return [add(add(a, u, m), [u[1], -u[0]], h), end]
}

/** Interpola dos posturas del mismo tipo (0 = inicio, 1 = final). */
export function mix(a: Pose, b: Pose, t: number): Pose {
  const n = (x = 0, y = 0) => x + (y - x) * t
  if (a.v === 'f' && b.v === 'f')
    return { v: 'f', hip: lerp(a.hip, b.hip, t), hand: lerp(a.hand, b.hand, t), foot: lerp(a.foot, b.foot, t), eb: n(a.eb ?? -1, b.eb ?? -1), kb: n(a.kb ?? 0.4, b.kb ?? 0.4) }
  if (a.v === 's' && b.v === 's')
    return {
      v: 's', hip: lerp(a.hip, b.hip, t), t: n(a.t, b.t), hand: lerp(a.hand, b.hand, t), foot: lerp(a.foot, b.foot, t),
      hand2: a.hand2 || b.hand2 ? lerp(a.hand2 ?? a.hand, b.hand2 ?? b.hand, t) : undefined,
      foot2: a.foot2 || b.foot2 ? lerp(a.foot2 ?? a.foot, b.foot2 ?? b.foot, t) : undefined,
      eb: n(a.eb ?? -1, b.eb ?? -1), kb: n(a.kb ?? 1, b.kb ?? 1), eb2: n(a.eb2 ?? a.eb ?? -1, b.eb2 ?? b.eb ?? -1), kb2: n(a.kb2 ?? a.kb ?? 1, b.kb2 ?? b.kb ?? 1), h: n(a.h, b.h),
      toe: a.toe && b.toe ? lerp(a.toe, b.toe, t) : undefined,
    }
  return t < 0.5 ? a : b
}

export function draw(pose: Pose, gear: Gear[], primary: Muscle, secondary: Muscle[] = []): Prim[] {
  const out: Prim[] = []
  const line = (a: P, b: P, w: number, ink: Ink) => out.push({ k: 'line', a, b, w, ink })
  const dot = (c: P, r: number, ink: Ink) => out.push({ k: 'dot', c, r, ink })
  // 'bed' = vista superior de un banco: no hay línea de suelo
  if (!gear.some((g) => g[0] === 'bed')) line([10, 151], [190, 151], 1.2, 'floor')
  for (const g of gear) {
    if (g[0] === 'pad') line([g[1], g[2]], [g[3], g[4]], 6, 'pad')
    if (g[0] === 'bed') line([g[1], g[2]], [g[3], g[4]], 34, 'far')
    if (g[0] === 'post') line([g[1], g[2]], [g[3], g[4]], 2.4, 'pad')
  }
  const at: Partial<Record<Joint2D, P[]>> = {}
  const marks: [Muscle, Ink][] = [...secondary.map((m): [Muscle, Ink] => [m, 'secondary']), [primary, 'primary']]
  /** Franja sobre un lado del segmento. */
  const strip = (a: P, b: P, side: number, from: number, to: number, off: number, w: number, ink: Ink) => {
    const u = unit(a, b), n: P = [u[1] * side * off, -u[0] * side * off]
    line(add(lerp(a, b, from), n), add(lerp(a, b, to), n), w, ink)
  }

  if (pose.v === 's') {
    const rad = (pose.t * Math.PI) / 180
    const up: P = [Math.sin(rad), -Math.cos(rad)]
    const hip = pose.hip, sh = add(hip, up, TORSO)
    const hr = ((pose.t + (pose.h ?? 0)) * Math.PI) / 180
    const head = add(sh, [Math.sin(hr), -Math.cos(hr)], 16)
    const [el, hand] = solve(sh, pose.hand, UPPER, FORE, pose.eb ?? -1)
    const [kn, an] = solve(hip, pose.foot, THIGH, SHIN, pose.kb ?? 1)
    const foot = (k: P, a: P, ink: Ink, w: number) => {
      const u = unit(k, a)
      const flat = a[1] >= 141 && u[1] > 0.45
      line(a, pose.toe ? add(a, pose.toe) : flat ? [a[0] + 10, Math.max(a[1], 147)] : add(a, [u[1], -u[0]], 9), w, ink)
    }
    at.hand = [hand]; at.foot = [an]; at.hip = [hip]; at.shoulder = [add(sh, up, 3)]; at.chest = [add(lerp(hip, sh, 0.8), [-up[1], up[0]], 10)]
    if (pose.foot2) {
      const [k2, a2] = solve(hip, pose.foot2, THIGH, SHIN, pose.kb2 ?? pose.kb ?? 1)
      line(hip, k2, 11, 'far'); line(k2, a2, 8, 'far'); foot(k2, a2, 'far', 5)
    }
    if (pose.hand2) {
      const [e2, h2] = solve(sh, pose.hand2, UPPER, FORE, pose.eb2 ?? pose.eb ?? -1)
      line(sh, e2, 8, 'far'); line(e2, h2, 6, 'far'); at.hand2 = [h2]
    }
    line(hip, sh, 17, 'body'); dot(head, 8.5, 'body'); line(sh, head, 6, 'body')
    line(hip, kn, 12.5, 'body'); line(kn, an, 9, 'body'); foot(kn, an, 'body', 5.5)
    for (const [m, ink] of marks) {
      if (m === 'pecho') strip(hip, sh, -1, 0.62, 0.92, 5, 6.5, ink)
      if (m === 'core') strip(hip, sh, -1, 0.12, 0.5, 5, 5.5, ink)
      if (m === 'espalda') strip(hip, sh, 1, 0.4, 0.92, 5, 6.5, ink)
      if (m === 'gluteos') { const u = unit(sh, hip); dot(add(hip, [-u[1], u[0]], 3.5), 6, ink) }
      if (m === 'cuadriceps') strip(hip, kn, 1, 0.22, 0.85, 3, 5.5, ink)
      if (m === 'aductores') strip(hip, kn, 0, 0.2, 0.75, 0, 4.5, ink)
      if (m === 'isquios') strip(hip, kn, -1, 0.25, 0.88, 3, 5.5, ink)
      if (m === 'pantorrillas') strip(kn, an, -1, 0.12, 0.6, 2, 5, ink)
    }
    line(sh, el, 12, 'edge'); line(el, hand, 10, 'edge')
    line(sh, el, 9, 'body'); line(el, hand, 7, 'body'); dot(hand, 3.8, 'body')
    for (const [m, ink] of marks) {
      if (m === 'hombros') dot(sh, 5.6, ink)
      if (m === 'biceps') strip(sh, el, 1, 0.3, 0.85, 1.8, 4.6, ink)
      if (m === 'triceps') strip(sh, el, -1, 0.25, 0.85, 1.8, 4.6, ink)
    }
  } else {
    const hip = pose.hip, cx = hip[0], top = hip[1] - TORSO
    const parts = [1, -1].map((s) => {
      const sh: P = [cx + 15 * s, top + 3], hp: P = [cx + 7 * s, hip[1]]
      const flip = (p: P): P => [cx + (p[0] - cx) * s, p[1]]
      const [e, h] = solve([cx + 15, top + 3], [cx + pose.hand[0], pose.hand[1]], UPPER, FORE, pose.eb ?? -1)
      const [k, a] = solve([cx + 7, hip[1]], [cx + pose.foot[0], pose.foot[1]], THIGH, SHIN, pose.kb ?? 0.4)
      return { s, sh, hp, el: flip(e), ha: flip(h), kn: flip(k), an: flip(a) }
    })
    at.hand = parts.map((p) => p.ha); at.foot = parts.map((p) => p.an); at.hip = [hip]; at.shoulder = parts.map((p) => p.sh); at.chest = [[cx, top + 12]]
    for (const p of parts) { line(p.hp, p.kn, 12, 'body'); line(p.kn, p.an, 8.5, 'body'); line(p.an, [p.an[0] + 5 * p.s, p.an[1] + 3], 5, 'body') }
    line([cx, top + 8], [cx, hip[1] - 2], 24, 'body')
    line(parts[0].sh, parts[1].sh, 9, 'body'); line([cx, top], [cx, top - 13], 6, 'body'); dot([cx, top - 14], 8.5, 'body')
    for (const p of parts) { line(p.sh, p.el, 11.5, 'edge'); line(p.el, p.ha, 9.5, 'edge') }
    for (const p of parts) { line(p.sh, p.el, 9, 'body'); line(p.el, p.ha, 7, 'body'); dot(p.ha, 3.8, 'body') }
    for (const [m, ink] of marks) for (const p of parts) {
      if (m === 'pecho') line([cx + 3.5 * p.s, top + 10], [cx + 9 * p.s, top + 9], 8, ink)
      if (m === 'espalda') line([cx + 10 * p.s, top + 10], [cx + 6 * p.s, top + 27], 6, ink)
      if (m === 'core') line([cx + 2.5 * p.s, top + 21], [cx + 2.5 * p.s, hip[1] - 4], 5, ink)
      if (m === 'hombros') dot(p.sh, 5.6, ink)
      if (m === 'biceps' || m === 'triceps') line(lerp(p.sh, p.el, 0.35), lerp(p.sh, p.el, 0.85), 5, ink)
      if (m === 'cuadriceps' || m === 'isquios') line(lerp(p.hp, p.kn, 0.2), lerp(p.hp, p.kn, 0.85), 6, ink)
      if (m === 'aductores') line(add(lerp(p.hp, p.kn, 0.2), [-2.5 * p.s, 0]), add(lerp(p.hp, p.kn, 0.75), [-2.5 * p.s, 1]), 5, ink)
      if (m === 'gluteos') dot([p.hp[0], p.hp[1] + 1], 5, ink)
      if (m === 'pantorrillas') line(lerp(p.kn, p.an, 0.12), lerp(p.kn, p.an, 0.6), 5, ink)
    }
  }
  const front = pose.v === 'f'
  for (const g of gear) {
    if (g[0] === 'tube') { out.push({ k: 'ring', c: [g[1], g[2]], r: 3.6, w: 2.4, ink: 'gear' }); continue }
    if (g[0] === 'cable' || g[0] === 'band') {
      const pts = at[g[3]] ?? []
      pts.forEach((p, i) => {
        const o: P = front && i === 1 ? [2 * pose.hip[0] - g[1], g[2]] : [g[1], g[2]]
        line(o, p, g[0] === 'cable' ? 1.4 : 2.6, 'gear'); dot(o, 3.4, 'gear')
      })
      continue
    }
    if (g[0] === 'pad' || g[0] === 'post' || g[0] === 'bed') continue
    const pts = at[g[1] as Joint2D] ?? []
    if (g[0] === 'bar') {
      if (front && pts.length === 2) {
        const y = pts[0][1]
        line([pose.hip[0] - 62, y], [pose.hip[0] + 62, y], 2.6, 'gear')
        for (const s of [1, -1]) { line([pose.hip[0] + 54 * s, y - 11], [pose.hip[0] + 54 * s, y + 11], 5, 'gear') }
      } else for (const p of pts) { out.push({ k: 'ring', c: p, r: 11, w: 3, ink: 'gear' }); dot(p, 3, 'gear') }
    }
    if (g[0] === 'db') for (const p of pts) { line([p[0] - 6, p[1]], [p[0] + 6, p[1]], 2.6, 'gear'); line([p[0] - 7, p[1] - 4], [p[0] - 7, p[1] + 4], 4.6, 'gear'); line([p[0] + 7, p[1] - 4], [p[0] + 7, p[1] + 4], 4.6, 'gear') }
    if (g[0] === 'kb') for (const p of pts) { out.push({ k: 'ring', c: [p[0], p[1] + 2], r: 4.5, w: 2.4, ink: 'gear' }); dot([p[0], p[1] + 12], 7.5, 'gear') }
    if (g[0] === 'roll') for (const p of pts) dot(p, 5, 'pad')
  }
  return out
}
