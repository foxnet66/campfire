// Adapted from the torch simulation and fire atlas generator in Yslandia.
// Offline only. Run "node scripts/bake.mjs" with Node 22.18+.
// Rather than baking the visible colour, save heat in R, signed velocity in GB.
// The player can interpolate the 24 Hz loop along the local motion of the gas.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const W = 192, H = 320, frames = 64, steps = 6, period = frames * steps
const { sin, cos, exp, min, max, floor, abs } = Math
const tau = Math.PI * 2
const clamped = v => max(0, min(1, v))
function smooth(t) {
  t = clamped(t)
  return t * t * (3 - 2 * t)
}
let seed = 11845
const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296

// A prescribed periodic stream function; its curl adds small, coherent rolls.
const eddies = Array.from({ length: 139 }, (_, i) => {
  const size = i < 53 ? 7 + rand() * 12 : 1.6 + rand() * 6
  return {
    time: rand(), x: (i % 2 ? 1 : -1) * (.02 + .16 * rand()),
    size, strength: (i % 2 ? -1 : 1) * (.86 + rand() * 1.77) * min(1, size / 6),
    speed: 2 + floor(3 * rand()), phase: rand() * tau
  }
})
const field = () => new Float32Array(W * H)
const psi = field(), velX = field(), velY = field()
let heat = field(), next = field()
function sample(a, x, y) {
  const ix = floor(x), iy = floor(y), k = iy * W + ix, u = x - ix, v = y - iy
  return (a[k] * (1 - u) + a[k+1] * u) * (1 - v) + (a[k+W] * (1 - u) + a[k+W+1] * u) * v
}
function simulate(t) {
  const a = t * tau
  psi.fill(0)
  for (const e of eddies) {
    const y = ((e.time + t * e.speed) % 1) * 1.4 - .16
    const x = .5 + e.x + .14 * sin(a * 2 + e.phase) * y
    const w = e.size * (.75 + .62 * y), r = w * 2.7
    const strength = e.strength * w * smooth(y * 6)
    for (let j = max(0, floor(y * H - r)); j < min(H, y * H + r); j++) {
      const v = strength * exp(-(((j - y * H) / w) ** 2))
      for (let i = max(0, floor(x * W - r)); i < min(W, x * W + r); i++)
        psi[j * W + i] += v * exp(-(((i - x * W) / w) ** 2))
    }
  }
  for (let j = 2; j < H - 1; j++) {
    const y = j / H
    const wind = (.86 * sin(3*a - 7*y) + .47 * cos(5*a - 10*y) + .58 * sin(11*a - 15*y)) * smooth(y * 5)
    for (let i = 2; i < W-2; i++) {
      const k = j * W + i, x = i / W - .5
      const u = (psi[k+W] - psi[k-W]) * .5 + wind - x * (.70 + .88 * exp(-9*y))
      const v = (psi[k-1] - psi[k+1]) * .5 + 1.52 + heat[k] * 1.16 + exp(-x*x*80) * .79
      velX[k] = u
      velY[k] = v
      const h = sample(heat, max(0, min(W-2, i-u)), max(0, min(H-2, j-v)))
      let z = max(0, h * .994 - .007)
      if (y < .089) {
        const radius = .159 + .028 * sin(7*a) + .039 * sin(11*a + .5)
        const drift = .028 * sin(5*a) + .025 * cos(13*a)
        const d = ((x - drift) / radius) ** 2 + ((y - .042) / .04) ** 2
        const fuel = 1.12 + .22 * sin(7*a) + .26 * cos(12*a) + .35 * sin(97*x + 8*a) + .12 * sin(186*x - 4*a)
        z = max(z, fuel * smooth(1 - d))
      }
      next[k] = z
    }
  }
  ;[heat, next] = [next, heat]
}

const stride = W * 8 * 3 + 1
const buf = Buffer.alloc(H * 8 * stride)
function paint(f) {
  const left = f % 8 * W, top = floor(f / 8) * H
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i, p = (top + H - 1 - j) * stride + (left + i) * 3 + 1
      const x = i / W - .5, y = j / H
      const fade = smooth(y * 22) * smooth((1-y) * 7) * smooth((.5 - abs(x)) * 9)
      buf[p] = 255 * Math.sqrt(clamped(heat[k] * fade / 1.7))
      const near = abs(x) < .24 || heat[k] > 0
      buf[p+1] = near ? min(255, max(0, Math.round(128 + velX[k] * 16))) : 128
      buf[p+2] = near ? min(255, max(0, Math.round(128 + velY[k] * 16))) : 164
    }
  }
}
// Discard two cycles to remove transients. Record exactly one period.
for (let i = 0; i < 3 * period; i++) {
  simulate(i % period / period)
  if (i >= 2 * period && i % steps === 0) paint(i % period / steps)
}
// PNG's lossless Up filter exploits the vertical coherence of the flow.
for (let row = H * 8 - 1; row > 0; row--) {
  const offset = row * stride
  buf[offset] = 2
  for (let i = 1; i < stride; i++) buf[offset+i] -= buf[offset+i-stride]
}
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data])
  return Buffer.concat([u32(data.length), payload, u32(crc32(payload))])
}
writeFileSync(new URL('../public/textures/fire/campfire.png', import.meta.url), Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  chunk('IHDR', Buffer.concat([u32(W * 8), u32(H * 8), Buffer.from([8,2,0,0,0])])),
  chunk('IDAT', deflateSync(buf, { level: 9 })), chunk('IEND', Buffer.alloc(0))
]))
