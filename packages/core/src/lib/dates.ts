/** Fechas de calendario como 'yyyy-mm-dd' en hora local (nunca UTC, para no cambiar de día por la noche). */
import { DAY_NAMES, MONTHS } from '@hunter/core/domain/labels'

export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}
export const addDays = (iso: string, n: number) => {
  const d = parse(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
export const diffDays = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000)
/** 0 = lunes … 6 = domingo */
export const weekday = (iso: string) => (parse(iso).getDay() + 6) % 7
export const mondayOf = (iso: string) => addDays(iso, -weekday(iso))
export const fmtDay = (iso: string) => {
  const d = parse(iso)
  return `${DAY_NAMES[weekday(iso)]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`
}
export const fmtShort = (iso: string) => {
  const d = parse(iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`
}
export const fmtMonth = (iso: string) => {
  const d = parse(iso)
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
export const isValidISO = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parse(s)) === s
/** Orden de textos simples, igual en cualquier motor e idioma. */
export const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
