/** crypto.randomUUID solo existe en contextos seguros; hay alternativa para http en red local. */
export const uid = (prefix = '') => {
  const raw = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
  return prefix + raw
}
