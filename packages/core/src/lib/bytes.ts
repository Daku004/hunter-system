/** Texto, base64 y SHA-256 sobre bytes, sin depender de TextEncoder ni crypto (no existen en QuickJS). */
export function toBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 3)
  let n = 0
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i)
    if (c >= 0xd800 && c < 0xe000) {
      const low = text.charCodeAt(i + 1)
      if (c < 0xdc00 && low >= 0xdc00 && low < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00); i++ } else c = 0xfffd
    }
    if (c < 0x80) out[n++] = c
    else if (c < 0x800) { out[n++] = 0xc0 | (c >> 6); out[n++] = 0x80 | (c & 63) }
    else if (c < 0x10000) { out[n++] = 0xe0 | (c >> 12); out[n++] = 0x80 | ((c >> 6) & 63); out[n++] = 0x80 | (c & 63) }
    else { out[n++] = 0xf0 | (c >> 18); out[n++] = 0x80 | ((c >> 12) & 63); out[n++] = 0x80 | ((c >> 6) & 63); out[n++] = 0x80 | (c & 63) }
  }
  return out.slice(0, n)
}
export function fromBytes(b: Uint8Array): string {
  const parts: string[] = []
  let buf: number[] = []
  for (let i = 0; i < b.length;) {
    const c = b[i++], more = c < 0x80 ? 0 : c >> 5 === 6 ? 1 : c >> 4 === 14 ? 2 : c >> 3 === 30 ? 3 : -1
    let code = more === 0 ? c : more === 1 ? c & 31 : more === 2 ? c & 15 : c & 7
    if (more < 0) throw new Error('Texto dañado.')
    for (let k = 0; k < more; k++) { if (b[i] >> 6 !== 2) throw new Error('Texto dañado.'); code = (code << 6) | (b[i++] & 63) }
    if (code > 0x10ffff) throw new Error('Texto dañado.')
    if (code > 0xffff) { code -= 0x10000; buf.push(0xd800 + (code >> 10), 0xdc00 + (code & 1023)) } else buf.push(code)
    if (buf.length > 8000) { parts.push(String.fromCharCode(...buf)); buf = [] }
  }
  return parts.join('') + String.fromCharCode(...buf)
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function toBase64(b: Uint8Array): string {
  const out: string[] = []
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    out.push(ABC[n >> 18] + ABC[(n >> 12) & 63] + (i + 1 < b.length ? ABC[(n >> 6) & 63] : '=') + (i + 2 < b.length ? ABC[n & 63] : '='))
  }
  return out.join('')
}
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, ''), out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let n = 0, bits = 0, acc = 0
  for (let i = 0; i < clean.length; i++) {
    acc = ((acc << 6) | ABC.indexOf(clean[i])) & 0xffffff; bits += 6
    if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 255 }
  }
  return out
}

const K = new Uint32Array(64), H0 = new Uint32Array(8)
{
  // Constantes de la norma: partes decimales de las raíces de los primeros primos.
  let n = 0
  for (let p = 2; n < 64; p++) {
    let prime = true
    for (let d = 2; d * d <= p; d++) if (p % d === 0) { prime = false; break }
    if (!prime) continue
    const frac = (x: number) => ((x - Math.floor(x)) * 0x100000000) >>> 0
    if (n < 8) H0[n] = frac(Math.sqrt(p))
    K[n++] = frac(Math.cbrt(p))
  }
}
export function sha256(data: Uint8Array): string {
  const size = ((data.length + 8) >> 6) + 1, h = H0.slice(), w = new Uint32Array(64), last = new Uint8Array(128)
  const whole = data.length >> 6, tail = data.subarray(whole << 6), lastBlocks = size - whole
  last.set(tail); last[tail.length] = 0x80
  const bits = data.length * 8, end = lastBlocks * 64
  for (let i = 0; i < 4; i++) { last[end - 1 - i] = (bits >>> (i * 8)) & 255; last[end - 5 - i] = (Math.floor(bits / 0x100000000) >>> (i * 8)) & 255 }
  const block = (b: Uint8Array, o: number) => {
    for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3]
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2]
      w[i] = w[i - 16] + w[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))
    }
    let [a, b1, c, d, e, f, g, z] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (z + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0
      z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b1; b1 = a; a = (t1 + t2) | 0
    }
    h[0] += a; h[1] += b1; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += z
  }
  for (let i = 0; i < whole; i++) block(data, i << 6)
  for (let i = 0; i < lastBlocks; i++) block(last, i << 6)
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('')
}
