/** Cifra y descifra archivos .hunter con WebCrypto. La forma está en el motor común. */
import { isLocked, LOCK, lockHeader, readLock, WRONG_PASSWORD } from '@hunter/core/transfer/lock'

export { isLocked }
/** El navegador solo cifra desde HTTPS o localhost. */
export const canLock = () => !!globalThis.crypto?.subtle
async function keyFor(password: string, salt: Uint8Array, rounds: number, use: KeyUsage) {
  if (!canLock()) throw new Error('Este navegador solo admite contraseñas si abres la aplicación desde HTTPS o localhost.')
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, [use])
}
export async function lock(zip: Uint8Array, password: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(LOCK.salt)), nonce = crypto.getRandomValues(new Uint8Array(LOCK.nonce)), header = lockHeader(salt, nonce)
  const key = await keyFor(password, salt, LOCK.rounds, 'encrypt')
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: header as BufferSource }, key, zip as BufferSource)
  const out = new Uint8Array(header.length + body.byteLength)
  out.set(header); out.set(new Uint8Array(body), header.length)
  return out
}
export async function unlock(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const l = readLock(bytes), key = await keyFor(password, l.salt, l.rounds, 'decrypt')
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.nonce as BufferSource, additionalData: l.header as BufferSource }, key, l.body as BufferSource)) } catch { throw new Error(WRONG_PASSWORD) }
}
