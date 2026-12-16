// W3 only. Sol-relative J2000 ecliptic metres, C303 cells. One owner
// per complex even when gas or dust extends into neighbouring cells.
import { createRandom } from '../core'
import type { Star, Vec3, Voyage } from '../core/contracts'
import { decay, expectation } from './density'
import { cellKey, sideMetres as side } from './starSchema'

const pc = 3.085677581491367e16
const point = (x: number, y: number, z: number) => Object.freeze({ x, y, z })
const norm = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z)

function unit(x: number, y: number, z: number) {
  const d = norm(x, y, z)
  return d === 0 ? point(1, 0, 0) : point(x / d, y / d, z / d)
}

// Illustrative absorbed ionizing photons/s, interpolated in temperature.
// B and O dwarfs only. B stars use a seeded embedded-phase proxy.
function budget(t: number) {
  if (t < 30000) return 1e46 * decay((-3.4 * (t - 25000)) / 5000)
  const factor = decay((-2.5 * (t - 30000)) / 13000)
  return 3e47 * factor * factor
}

export async function nebulaCell(v: Voyage, x: number, y: number, z: number) {
  const key = cellKey(x, y, z)
  if (v.authority.generatorVersion !== 1) throw new RangeError('Expected C303 v1')
  // Half diagonal <0.87 cells, all supports <1 cell. Leave HYG untouched.
  if (norm(x + 0.5, y + 0.5, z + 0.5) <= 12) return
  const seed = v.authority.seed
  const root = createRandom(seed)
  let host: Star | undefined
  for (const s of await v.cell(x, y, z)) {
    if (!s.id.startsWith('gen/1/') || s.temperature < 25000) continue
    if (
      s.spectralClass !== 'O V' &&
      !(s.spectralClass === 'B V' && root.fork('nebulae/1/' + s.id).next() < 0.5)
    )
      continue
    if (
      !host ||
      s.temperature > host.temperature ||
      (s.temperature === host.temperature && s.id < host.id)
    )
      host = s
  }
  const id = 'nebula/1/' + seed + '/' + (host?.id ?? 'gas/' + key)
  const rng = root.fork(id)
  if (!host) {
    // Thin disk (including its spiral), with an extra midplane taper.
    const { mean, thinFraction } = expectation(x, y, z)
    const height =
      3.066013937855506 *
      (-0.867666149019 * (x + 0.5) - 0.000351589905 * (y + 0.5) + 0.497147191716 * (z + 0.5))
    if (rng.next() >= Math.min(0.025, 0.002 * mean * thinFraction * decay(Math.abs(height) / 90)))
      return
  }
  const centre =
    host?.position ??
    point((x + rng.next()) * side, (y + rng.next()) * side, (z + rng.next()) * side)
  const radius = (0.7 + 0.7 * rng.next()) * pc
  const photons = host ? budget(host.temperature) : 0
  // n_e² = n0² 4u(1-u), u=r²/R². Volume integral of the shape = 32πR³/35.
  const electronScale = Math.sqrt(
    photons / (2.59e-19 * ((32 * Math.PI) / 35) * radius * radius * radius),
  )
  const emissivity =
    (2.59e-19 * electronScale * electronScale * 0.45 * ((6.62607015e-34 * 299792458) / 656.3e-9)) /
    (4 * Math.PI)

  // One curved molecular ridge, tapering into smaller condensations.
  const a = unit(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5)
  const b = Math.abs(a.z) < 0.9 ? unit(-a.y, a.x, 0) : unit(0, -a.z, a.y)
  const c = point(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
  const dust = []
  for (let i = 0; i < 13; i++) {
    const u = (i - 6) / 6
    const w = (host ? 0.52 : 0.08) - 0.43 * u * u + 0.12 * (rng.next() - 0.5)
    const h = (rng.next() - 0.5) * 0.22
    const offset = (p: number, q: number, s: number) => radius * (u * p + w * q + h * s)
    const position = point(
      centre.x + offset(a.x, b.x, c.x),
      centre.y + offset(a.y, b.y, c.y),
      centre.z + offset(a.z, b.z, c.z),
    )
    const size = radius * (0.17 + 0.15 * rng.next())
    // Parabolic density, full central chord integral 4R/3. V optical
    // depth per clump is bounded even at maximum overlap.
    const tau = 0.35 + 1.65 * rng.next()
    const extinction = (3 * tau) / (4 * size)
    dust.push(
      Object.freeze({ position, radius: size, extinction, hydrogen: extinction * 1.086 * 1.87e25 }),
    )
  }
  return Object.freeze({
    id,
    seed,
    key,
    sourceId: host?.id ?? null,
    centre,
    radius,
    photons,
    electronScale,
    emissivity,
    dust: Object.freeze(dust),
  })
}

export type Complex = NonNullable<Awaited<ReturnType<typeof nebulaCell>>>

/** Call off the draw path. At most 125 owner cells and four simultaneous requests. */
export async function loadNebulae(v: Voyage, eye: Readonly<Vec3>) {
  const i = Math.floor(eye.x / side),
    j = Math.floor(eye.y / side),
    k = Math.floor(eye.z / side)
  cellKey(i, j, k)
  const keys: [number, number, number][] = []
  for (let x = Math.max(-32768, i - 2); x <= Math.min(32767, i + 2); x++)
    for (let y = Math.max(-32768, j - 2); y <= Math.min(32767, j + 2); y++)
      for (let z = Math.max(-32768, k - 2); z <= Math.min(32767, k + 2); z++) keys.push([x, y, z])
  const clouds: Complex[] = []
  for (let n = 0; n < keys.length; n += 4) {
    const batch = await Promise.all(keys.slice(n, n + 4).map((key) => nebulaCell(v, ...key)))
    for (const cloud of batch) if (cloud) clouds.push(cloud)
  }
  return Object.freeze({
    clouds: Object.freeze(clouds),
    cells: keys.length,
    view(position: Readonly<Vec3>) {
      // 2R < 0.914 cell, rays <= 1 cell. Allow a small overlap for handover.
      const inside = (p: number, index: number) => Math.abs(p / side - index - 0.5) <= 0.55
      if (!inside(position.x, i) || !inside(position.y, j) || !inside(position.z, k))
        throw new RangeError('Reload nebula window')
      return sightlines(clouds, position)
    },
  })
}

interface Chord {
  x: number
  y: number
  z: number
  radius: number
  peak: number
  mid: number
  start: number
  end: number
  height: number
}

// Operate only on rebased vectors. A tangent has zero path length.
function hit(ch: Chord, x: number, y: number, z: number, length: number) {
  const t = ch.x * x + ch.y * y + ch.z * z
  const a = (ch.x - t * x) / ch.radius,
    b = (ch.y - t * y) / ch.radius,
    c = (ch.z - t * z) / ch.radius
  const h = 1 - (a * a + b * b + c * c)
  if (h <= 0) return false
  const half = ch.radius * Math.sqrt(h)
  ch.mid = t
  ch.height = h
  ch.start = Math.max(0, t - half)
  ch.end = Math.min(length, t + half)
  return ch.start < ch.end
}

function column(ch: Chord, distance: number) {
  const end = Math.min(distance, ch.end)
  if (end <= ch.start) return 0
  const a = (ch.start - ch.mid) / ch.radius,
    b = (end - ch.mid) / ch.radius
  return ch.peak * (end - ch.start) * Math.max(0, ch.height - (a * a + a * b + b * b) / 3)
}

function sightlines(clouds: readonly Complex[], eye: Readonly<Vec3>) {
  function chord(p: Readonly<Vec3>, radius: number, peak: number): Chord {
    return {
      x: p.x - eye.x,
      y: p.y - eye.y,
      z: p.z - eye.z,
      radius,
      peak,
      mid: 0,
      start: 0,
      end: 0,
      height: 0,
    }
  }
  const local = clouds.filter(
    ({ centre: p, radius }) => norm(p.x - eye.x, p.y - eye.y, p.z - eye.z) < side + 2 * radius,
  )
  const sources = local.map((cloud) => ({
    gas: chord(cloud.centre, cloud.radius, cloud.emissivity),
    dust: cloud.dust.map((d) => chord(d.position, d.radius, d.extinction)),
    value: { id: cloud.id, tauV: 0, alpha: 0, beta: 0 },
  }))
  const dust = new Array<Chord>(13 * local.length)
  const result = {
    tauV: 0,
    transmissionV: 1,
    alpha: 0,
    beta: 0,
    bySource: sources.map((s) => s.value),
  }
  // Borrowed until next trace. Integrated line radiances in W m⁻² sr⁻¹.
  function trace(direction: Readonly<Vec3>, length = side) {
    const scale = Math.max(Math.abs(direction.x), Math.abs(direction.y), Math.abs(direction.z))
    if (!(scale > 0 && Number.isFinite(scale) && length >= 0 && length <= side))
      throw new RangeError('Invalid nebula ray')
    const a = direction.x / scale,
      b = direction.y / scale,
      c = direction.z / scale
    const d = norm(a, b, c)
    const x = a / d,
      y = b / d,
      z = c / d
    result.tauV = result.alpha = result.beta = 0
    let count = 0
    for (const { dust: knots, value } of sources) {
      value.alpha = value.beta = value.tauV = 0
      for (const ch of knots)
        if (hit(ch, x, y, z, length)) {
          dust[count++] = ch
          value.tauV += column(ch, length)
        }
      result.tauV += value.tauV
    }
    result.transmissionV = decay(result.tauV)
    for (const { gas, value } of sources) {
      if (!gas.peak || !hit(gas, x, y, z, length)) continue
      // Composite Simpson over each emitting chord. Only material between
      // a sample and the observer attenuates that sample, across all owners.
      const step = (gas.end - gas.start) / 64
      for (let j = 0; j <= 64; j++) {
        const t = gas.start + j * step
        const offset = (t - gas.mid) / gas.radius
        const v = Math.max(0, gas.height - offset * offset)
        const weight = j === 0 || j === 64 ? 1 : j % 2 ? 4 : 2
        const radiance = ((weight * step) / 3) * gas.peak * 4 * v * (1 - v)
        let tau = 0
        for (let k = 0; k < count; k++) tau += column(dust[k]!, t)
        value.alpha += radiance * decay(0.818 * tau)
        value.beta += (radiance / 2.86) * decay(1.164 * tau)
      }
      result.alpha += value.alpha
      result.beta += value.beta
    }
    return result
  }
  return { trace, active: local.length }
}
