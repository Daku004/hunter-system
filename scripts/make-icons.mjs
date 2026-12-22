// Genera los iconos PNG (hexágono con hoja ascendente, diseño propio) sin dependencias.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o }
const seg = (px, py, a, b) => { const [ax, ay] = a, dx = b[0] - ax, dy = b[1] - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - ax - t * dx, py - ay - t * dy) }
const hex = Array.from({ length: 6 }, (_, i) => [Math.sin((i * Math.PI) / 3), -Math.cos((i * Math.PI) / 3)])
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

function icon(size, scale) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0]
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const u = ((x + ox) / size * 2 - 1) / scale, v = ((y + oy) / size * 2 - 1) / scale
      let c = mix([10, 15, 32], [7, 10, 20], (v + 1) / 2)
      const edge = Math.min(...hex.map((p, i) => seg(u, v, p, hex[(i + 1) % 6])))
      const blue = mix([143, 107, 255], [56, 182, 255], Math.max(0, Math.min(1, (1 - v) / 2)))
      c = mix(c, blue, 0.35 * Math.exp(-edge * 9)); if (edge < 0.055) c = blue
      // H formada por dos hojas y un travesaño en ascenso
      const h = Math.min(seg(u, v, [-0.34, 0.5], [-0.34, -0.34]), seg(u, v, [0.34, 0.34], [0.34, -0.5]), seg(u, v, [-0.34, 0.12], [0.34, -0.12]))
      if (h < 0.095) c = [238, 243, 255]
      acc = acc.map((a, i) => a + c[i] / 4)
    }
    const o = y * (size * 4 + 1) + 1 + x * 4
    acc.forEach((v, i) => { raw[o + i] = Math.round(v) }); raw[o + 3] = 255
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', icon(192, 0.86))
writeFileSync('public/icons/icon-512.png', icon(512, 0.86))
writeFileSync('public/icons/icon-maskable-512.png', icon(512, 0.64))
