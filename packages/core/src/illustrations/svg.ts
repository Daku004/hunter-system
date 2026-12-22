import type { Ink, Prim } from './engine'

export const DARK_INKS: Record<Ink, string> = {
  edge: '#0d1426', far: '#33426a', body: '#8fa3cf', primary: '#38b6ff', secondary: '#8f6bff', gear: '#e8eeff', pad: '#46557f', floor: '#2a3760',
}
export const LIGHT_INKS: Record<Ink, string> = {
  edge: '#f3f5fa', far: '#c3cbdc', body: '#8d99b3', primary: '#0b6fd6', secondary: '#7a4fe0', gear: '#1a2136', pad: '#b3bccf', floor: '#c9d0de',
}
const n = (v: number) => Math.round(v * 10) / 10
export const primsToSvg = (prims: Prim[], ink: Record<Ink, string>) => prims.map((p) =>
  p.k === 'line' ? `<line x1="${n(p.a[0])}" y1="${n(p.a[1])}" x2="${n(p.b[0])}" y2="${n(p.b[1])}" stroke="${ink[p.ink]}" stroke-width="${p.w}" stroke-linecap="round"/>`
  : p.k === 'dot' ? `<circle cx="${n(p.c[0])}" cy="${n(p.c[1])}" r="${p.r}" fill="${ink[p.ink]}"/>`
  : `<circle cx="${n(p.c[0])}" cy="${n(p.c[1])}" r="${p.r}" fill="none" stroke="${ink[p.ink]}" stroke-width="${p.w}"/>`).join('')
