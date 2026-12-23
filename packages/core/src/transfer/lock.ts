/**
 * Envoltorio cifrado opcional de un archivo .hunter. Cifrar es cosa de cada plataforma (WebCrypto, javax.crypto); aquí
 * se decide la forma, que Android repite en `Lock.kt`. `spec/lock/lock.json` comprueba que las dos coinciden.
 *
 * MAGIC (8) · vueltas (4, big endian) · sal (16) · nonce (12) · ZIP en AES-256-GCM con etiqueta de 16.
 * Clave: PBKDF2-HMAC-SHA256 de la contraseña en UTF-8 y NFC. La cabecera entera va autenticada.
 */
export const LOCK = { magic: 'HUNTERC1', rounds: 600_000, minRounds: 100_000, maxRounds: 5_000_000, salt: 16, nonce: 12, tag: 16, header: 40 } as const
export const MIN_PASSWORD = 8, MAX_PASSWORD = 100
export const WRONG_PASSWORD = 'La contraseña no es correcta o el archivo está dañado. No se ha cambiado nada.'
const DAMAGED = 'El archivo está dañado o incompleto. No se ha cambiado nada.'

export const isLocked = (b: Uint8Array) => b.length >= 8 && [...LOCK.magic].every((c, i) => b[i] === c.charCodeAt(0))
export function lockHeader(salt: Uint8Array, nonce: Uint8Array, rounds: number = LOCK.rounds): Uint8Array {
  const h = new Uint8Array(LOCK.header)
  for (let i = 0; i < 8; i++) h[i] = LOCK.magic.charCodeAt(i)
  new DataView(h.buffer).setUint32(8, rounds); h.set(salt, 12); h.set(nonce, 28)
  return h
}
export function readLock(b: Uint8Array) {
  if (b.length <= LOCK.header + LOCK.tag) throw new Error(DAMAGED)
  const rounds = new DataView(b.buffer, b.byteOffset).getUint32(8)
  // Un número enorme de vueltas bloquearía el equipo.
  if (rounds < LOCK.minRounds || rounds > LOCK.maxRounds) throw new Error(DAMAGED)
  return { rounds, header: b.subarray(0, 40), salt: b.subarray(12, 28), nonce: b.subarray(28, 40), body: b.subarray(40) }
}
/** Qué falla en la contraseña de un archivo nuevo, o vacío si sirve. */
export function passwordProblem(password: string, repeat: string): string {
  if (password.length < MIN_PASSWORD) return `Usa al menos ${MIN_PASSWORD} caracteres. Varias palabras seguidas son fáciles de recordar.`
  if (password.length > MAX_PASSWORD) return `Usa como mucho ${MAX_PASSWORD} caracteres.`
  return password === repeat ? '' : 'Las dos contraseñas no coinciden.'
}
