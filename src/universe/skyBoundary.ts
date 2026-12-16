import type { Star, Vec3 } from '../core/contracts'
import type { prepareLight } from '../render/deepSkySet'
import { type GalacticPacket, pointTransmission } from './galacticLight'
import { far, galactic, integrate, near, pc, rotate } from './galacticLightField'
import { type NebulaPacket, starTransmission } from './nebulaWindow'
import { substitute } from './skyBoundaryField'
import { sideMetres } from './starSchema'

const ly = sideMetres / 10
const limit = 16384
const zero = 0.003168 // C1702 V=0, µW m⁻² in the 88 nm proxy band
const column = new Float64Array(4)
function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
function fall(t: number) {
  if (t <= 0) return 1
  if (t >= 1) return 0
  return (1 - t) * (1 - t) * (1 + 2 * t)
}

// The weight is an optical selection, never a change to Mv. Cover both
// original HYG tests with unit weight. Blend the distance and magnitude
// gates as a union, so crossing their intersection has no corner.
export function visibility(range: number, magnitude: number, sol = false) {
  const bright = fall((magnitude - 6.5) / 1.5)
  const close = sol ? fall((range / ly - 250) / 25) : fall((range / ly - 225) / 25)
  return (close + (1 - close) * bright) * fall((range / ly - 1750) / 50)
}

/** Private direct-light calculation for catalogue rows only. Source is
 * never the diffuse column's endpoint. Use a newly anchored local packet. */
export function cataloguePoint(local: NebulaPacket, star: Star) {
  const { eye } = local
  const { position: p, absoluteMagnitude: m } = star
  const range = distance(p, eye)
  if (
    !Number.isFinite(range) ||
    !Number.isFinite(m) ||
    Math.abs(m) > 100 ||
    !Number.isFinite(star.temperature)
  )
    throw new RangeError('Invalid catalogue source')
  if (!range || star.temperature <= 0) return
  const magnitude = m + 5 * Math.log10(range / (10 * pc))
  const weight = visibility(range, magnitude, star.id === 'sun')
  if (!weight) return
  let smooth
  if (range <= near) smooth = pointTransmission(eye, p)
  else {
    integrate(
      galactic(eye),
      rotate((p.x - eye.x) / range, (p.y - eye.y) / range, (p.z - eye.z) / range),
      column,
      0,
      range / pc,
    )
    smooth = Math.exp(-column[3]!)
  }
  const transmission = smooth * starTransmission(local, p)
  if (transmission < 1e-30) return
  const power = Math.min(1e24, 10 ** (-0.4 * m) * ((10 * pc) / range) ** 2)
  const flux = power * transmission * weight
  return { star, range, magnitude, weight, transmission, flux }
}
type Point = NonNullable<ReturnType<typeof cataloguePoint>>

// C1702 starRay / starLight layout. The w compensation preserves the
// physical photosphere even when the selection window reduces flux.
function append(rays: Float32Array, tints: Float32Array, i: number, eye: Vec3, row: Point) {
  const { star, flux, weight, transmission } = row
  const k = Math.max(1500, Math.min(50000, star.temperature))
  const band = (nm: number) => Math.expm1(14387769 / nm / 6600) / Math.expm1(14387769 / nm / k)
  const r = band(610),
    g = band(550),
    b = band(465)
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  rays[i] = (star.position.x - eye.x) / (1000 * pc)
  rays[i + 1] = (star.position.y - eye.y) / (1000 * pc)
  rays[i + 2] = (star.position.z - eye.z) / (1000 * pc)
  rays[i + 3] = flux
  tints[i] = r / lum
  tints[i + 1] = g / lum
  tints[i + 2] = b / lum
  tints[i + 3] =
    ((695700000 / (10 * pc)) * 10 ** (0.2 * 4.83) * (5772 / k) ** 2) /
    Math.sqrt(transmission * weight)
}

type Stars = readonly Star[]
export interface BoundaryInput {
  readonly seed: number
  readonly eye: Readonly<Vec3>
  readonly primary: string
  readonly local: NebulaPacket
  readonly distant: GalacticPacket
  readonly sample: Stars
  readonly catalogue: Stars
}

function validate({ seed, eye, local, distant, sample, catalogue }: BoundaryInput) {
  if (
    !local ||
    !distant ||
    !sample ||
    !catalogue ||
    sample.length > limit ||
    catalogue.length !== 4049 ||
    local.seed !== seed ||
    local.range !== sideMetres ||
    distant.near !== near ||
    distant.far !== far ||
    distance(local.eye, eye) !== 0 ||
    distance(distant.eye, eye) !== 0
  )
    throw new RangeError('Missing or mismatched sky')
  for (const packet of [local, distant]) {
    if (
      !Number.isSafeInteger(packet.revision) ||
      packet.revision < 1 ||
      packet.width !== 512 ||
      packet.height !== 256 ||
      !(packet.data instanceof Float32Array) ||
      packet.data.length !== 512 * 256 * 4
    )
      throw new RangeError('Incomplete field')
    for (let k = 0; k < packet.data.length; k++) {
      const value = packet.data[k]!
      if (!(value >= 0 && value <= 65504)) throw new RangeError('Invalid optical field')
    }
  }
  for (let k = 3; k < local.data.length; k += 4)
    if (!(local.data[k]! >= 0 && local.data[k]! <= 1))
      throw new RangeError('Invalid local transmission')
}

/** Use in place of the C1702 prepareLight call, with that function as
 * the packer. Borrow one authenticated catalogue per Voyage. All inputs
 * must belong to one current request. No cell reads or packet retention. */
export async function prepareBoundary(
  input: BoundaryInput,
  pack: typeof prepareLight,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  validate(input)
  const { eye, primary, local, distant, catalogue, sample } = input
  const observed = new Map<string, Star>()
  for (const star of catalogue) {
    if (
      observed.has(star.id) ||
      (star.id !== 'sun' && !star.id.startsWith('hyg/')) ||
      !(Math.hypot(star.position.x, star.position.y, star.position.z) <= 10 * sideMetres)
    )
      throw new RangeError('Invalid local catalogue')
    observed.set(star.id, star)
  }
  if (!observed.has('sun')) throw new RangeError('Missing Sol')
  const base: Star[] = []
  const seen = new Map<string, Star>()
  let duplicates = 0
  for (const star of sample) {
    if (star.id === primary || star.temperature <= 0) continue
    const other = observed.get(star.id) ?? seen.get(star.id)
    if (
      other
        ? distance(star.position, other.position) !== 0 ||
          star.absoluteMagnitude !== other.absoluteMagnitude ||
          star.temperature !== other.temperature
        : !star.id.startsWith('gen/1/')
    )
      throw new RangeError('Catalogue conflict')
    if (seen.has(star.id)) {
      duplicates++
      continue
    }
    seen.set(star.id, star)
    // Do not extrapolate the thinned generated stencil.
    if (distance(eye, star.position) <= near || !other) {
      base.push(star)
      observed.delete(star.id)
    }
  }
  const extra: Point[] = []
  let faintLimit = 0
  for (const star of observed.values()) {
    if (star.id === primary) continue
    const row = cataloguePoint(local, star)
    // Upper bound on unresolved local catalogue light. Use the
    // unextinguished source where the selection window is zero.
    const d = distance(eye, star.position)
    if (d > 0 && d <= near && star.temperature > 0) {
      const incident = 10 ** (-0.4 * star.absoluteMagnitude) * ((10 * pc) / d) ** 2
      faintLimit += zero * incident * (1 - (row?.weight ?? 0))
    }
    if (row) extra.push(row)
  }
  extra.sort((a, b) => b.flux - a.flux || (a.star.id < b.star.id ? -1 : 1))
  const retained = Math.min(limit - base.length, extra.length)
  let extension = 0,
    target = 0,
    clipped = 0,
    faint = 0
  for (let i = 0; i < extra.length; i++) {
    const row = extra[i]!
    const flux = row.flux * zero
    if (i >= retained) clipped += flux
    else if (row.range > near) {
      extension += flux
      // C1 onset. No finite diffuse debit the instant an individual
      // crosses the old cutoff. Expose the unmatched term instead.
      target += flux * (1 - fall((row.range - near) / (25 * ly)))
    } else faint += flux
  }
  const {
    packet,
    available,
    removed,
    fraction,
    rays: directions,
  } = await substitute(local, distant, target, signal)
  signal.throwIfAborted()
  const data = await pack(local, packet, base, primary, signal)
  signal.throwIfAborted()
  const count = data.count + retained
  const rays = retained ? new Float32Array(count * 4) : data.rays
  const tints = retained ? new Float32Array(count * 4) : data.tints
  if (retained) {
    rays.set(data.rays.subarray(0, data.count * 4))
    tints.set(data.tints.subarray(0, data.count * 4))
  }
  let nearest = data.nearest
  for (let j = 0; j < retained; j++) {
    const row = extra[j]!
    append(rays, tints, 4 * (data.count + j), eye, row)
    nearest = Math.min(nearest, row.range)
  }
  return {
    ...data,
    count,
    nearest,
    rays,
    tints,
    // IDs correspond to the appended suffix in flux order.
    extraIds: extra.slice(0, retained).map((row) => row.star.id),
    boundary: {
      base: data.count,
      duplicates,
      considered: extra.length,
      retained,
      dropped: extra.length - retained,
      extension,
      faint,
      target,
      available,
      removed,
      residual: extension - removed,
      // If the unknown actual overlap lies in [0,min(available,extension)],
      // the signed substitution error lies between these bounds. No claim
      // about the missing population outside the supplied catalogue.
      deficitBound: removed,
      excessBound: Math.max(0, Math.min(available, extension) - removed),
      faintLimit,
      clipped,
      fraction,
      directions,
      localRevision: local.revision,
      distantRevision: distant.revision,
      temporaryBytes:
        (packet === distant ? 0 : packet.data.byteLength) +
        (retained ? data.rays.byteLength + data.tints.byteLength : 0),
      pointBytes: rays.byteLength + tints.byteLength,
    },
  }
}
