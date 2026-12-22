/**
 * Lo único que el motor recibe de cada plataforma: hora, día local e identificadores.
 * Así el mismo dato de entrada da el mismo resultado en web y Android.
 */
export interface Env {
  /** Milisegundos desde 1970. */
  now: number
  /** Día local, 'yyyy-mm-dd'. */
  today: string
  /** Identificador único con el prefijo indicado. */
  id(prefix: string): string
}
/** Copia profunda de datos planos. Sustituye a structuredClone, que no existe en todos los motores. */
export function clone<T>(x: T): T {
  if (Array.isArray(x)) return x.map(clone) as T
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, clone(v)])) as T
  return x
}
