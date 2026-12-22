/** Hora, día e identificadores del navegador para el motor común. */
import type { Env } from '@hunter/core/env'
import { toISO } from '@hunter/core/lib/dates'

/** crypto.randomUUID solo existe en contextos seguros; hay alternativa para http en red local. */
export const uid = (prefix = '') => prefix + (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`)
export const today = () => toISO(new Date())
export const env = (): Env => ({ now: Date.now(), today: today(), id: uid })
