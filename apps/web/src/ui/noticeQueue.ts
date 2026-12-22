/** Cola de avisos (XP, logros, niveles) y mensajes breves para la interfaz. */
import { useSyncExternalStore } from 'react'
import type { Notice } from '@hunter/core/rpg/rewards'

export type UiNotice = (Notice | { kind: 'info' | 'error'; title: string }) & { key: number }
let list: UiNotice[] = [], k = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function pushNotices(n: Notice[]) {
  if (!n.length) return
  // Varias ganancias pequeñas se agrupan para no saturar.
  const xp = n.filter((x) => x.kind === 'xp')
  const rest = n.filter((x) => x.kind !== 'xp')
  const grouped: Notice[] = xp.length > 1 ? [{ kind: 'xp', title: `${xp.length} recompensas: ${xp.slice(0, 2).map((x) => x.title).join(', ')}${xp.length > 2 ? '…' : ''}`, amount: xp.reduce((a, x) => a + x.amount, 0) }] : xp
  list = [...list, ...[...grouped, ...rest].map((x) => ({ ...x, key: ++k }))]
  emit()
}
export const say = (title: string, kind: 'info' | 'error' = 'info') => { list = [...list, { kind, title, key: ++k }]; emit() }
export const dismiss = (key: number) => { list = list.filter((x) => x.key !== key); emit() }
export const useNotices = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => list)
/** Ejecuta una acción y muestra su error al usuario en lugar de perderlo. */
export async function attempt<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try { const r = await fn(); if (ok) say(ok); return r } catch (e) { say(e instanceof Error ? e.message : 'No se pudo completar la acción.', 'error'); console.error(e); return undefined }
}
