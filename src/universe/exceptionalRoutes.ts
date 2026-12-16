import { createRandom } from '../core'
import type { Elements, Mode, State, Voyage } from '../core/contracts'
import { propagate } from '../physics'
import { createCompactEphemeris, switchFrame } from '../physics/ephemeris'
import { createAtlasCells } from './atlasCells'
import { UnsupportedPrimary } from './formation'
import { formExceptional } from './remnants'

type Locator = Readonly<{ mode: Mode; seed: number; generatorVersion: number; id: string }>
type Model = ReturnType<typeof formExceptional>

// Verified example addresses, never fallback stars. Other seeds can still
// select exact IDs from a cell page. No scan or persistent catalogue.
function examples(seed: number) {
  if (seed === 0)
    return [
      '-12,-10,-2/0',
      '-12,-10,11/1',
      '-4,-13,7/0',
      '-27,9,-33/3',
      '13,-21,23/0',
      '-11,-10,-11/2',
    ]
  if (seed === 42)
    return [
      '-147,-2658,-259/43',
      '-147,-2658,-259/3',
      '-147,-2657,-259/242',
      '-147,-2476,-259/20',
      '-147,-2653,-259/34',
    ]
  return []
}

// Record bytes cannot depend on host sin/cos. Only circular parking and
// direct C1003 cores (e < 0.08). Compare to the actual W4 sample below.
const turn = 2 * Math.PI
function sin(angle: number) {
  let x = angle % turn
  if (x > Math.PI) x -= turn
  if (x < -Math.PI) x += turn
  if (x > Math.PI / 2) x = Math.PI - x
  if (x < -Math.PI / 2) x = -Math.PI - x
  let sum = 1
  for (let k = 23; k >= 3; k -= 2) sum = 1 - (x * x * sum) / (k * (k - 1))
  return x * sum
}
const cos = (x: number) => sin(Math.PI / 2 - x)

function phase(orbit: Elements, a: number, mu: number, time: number) {
  const n = Math.sqrt(mu / a) / a
  return orbit.meanAnomaly + ((time - orbit.epoch) % (turn / n)) * n
}

function range(orbit: Elements, mu: number, time: number, x: number, y: number) {
  const { eccentricity: e, inclination: i, ascendingNode: node, argumentOfPeriapsis: w } = orbit
  const a = orbit.periapsis / (1 - e)
  const m = phase(orbit, a, mu, time)
  // E = M + e sin E contracts by at most 0.08 per iteration.
  let E = m
  for (let k = 0; k < 16; k++) E = m + e * sin(E)
  const p = a * (cos(E) - e)
  const q = a * Math.sqrt(1 - e * e) * sin(E)
  const u = p * cos(w) - q * sin(w)
  const v = p * sin(w) + q * cos(w)
  const dx = x + u * cos(node) - v * cos(i) * sin(node)
  const dy = y + u * sin(node) + v * cos(i) * cos(node)
  const dz = v * sin(i)
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

function site({ system, arrival, profile, standOff }: Model, time: number) {
  if (!arrival) return null
  const tree = createCompactEphemeris(system)
  tree.sample(time)
  const primary = tree.sources[0]!
  const { frameId, orbit } = arrival
  const from = tree.sources.find((s) => s.body.id === frameId)!
  const { mu, orbit: track } = from.body
  const r = orbit.periapsis
  const speed = Math.sqrt(mu / r)
  const angle = phase(orbit, r, mu, time)
  const s = sin(angle),
    c = cos(angle)
  const position = Object.freeze({ x: r * c, y: r * s, z: 0 })
  const velocity = Object.freeze({ x: -speed * s, y: speed * c, z: 0 })
  const state = Object.freeze({ position, velocity })
  const rootMu = primary.body.mu
  const distance = track ? range(track, rootMu + mu, time, position.x, position.y) : r

  // Independently propagate in the parking frame. Never subtract two
  // galactic positions to recover the much smaller primary-relative range.
  const check: State = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  propagate(orbit, mu, time, check)
  tree.field.check(check, from)
  tree.field.check(state, from)
  const difference = Math.max(
    Math.hypot(check.position.x - position.x, check.position.y - position.y, check.position.z) / r,
    Math.hypot(check.velocity.x - velocity.x, check.velocity.y - velocity.y, check.velocity.z) /
      speed,
  )
  switchFrame(check, from.frame, primary.frame, check)
  const { x, y, z } = check.position
  if (!(
    distance >= standOff &&
    difference < 1e-12 &&
    Math.abs(Math.hypot(x, y, z) / distance - 1) < 1e-12
  ))
    throw new RangeError('Unverified observation site')

  const gravity = rootMu / (distance * distance)
  return Object.freeze({
    frameId,
    state,
    altitude: r - from.body.radius,
    primaryDistance: distance,
    primaryClearance: distance - primary.body.radius,
    primaryGravity: gravity,
    radialGradient: (2 * gravity) / distance,
    incidentProxy: (profile.thermalWatts + profile.windWatts) / (4 * Math.PI * distance * distance),
    weakFieldMinimum: tree.field.minimum,
    maxSpeed: tree.field.maxSpeed,
  })
}

/** Private route data. The root supplies a live Voyage. No progression,
 * quote, save, survey credit or ship mutation. One atlas owner at a time. */
export function createExceptionalRoutes(voyage: Voyage, seed: number) {
  const { mode, generatorVersion } = voyage.authority
  if (seed !== voyage.authority.seed || generatorVersion !== 1)
    throw new RangeError('Wrong route universe')
  const random = createRandom(seed)
  const atlas = createAtlasCells(voyage, voyage.home.id, [])
  const locator = (id: string) => Object.freeze({ mode, seed, generatorVersion, id })
  let selected = 0
  let refused = 0

  function current(revision: number, signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (atlas.stats().disposed || revision !== atlas.stats().revision)
      throw new DOMException('Obsolete route', 'AbortError')
  }

  // One dense C1403 page. Markers carry no authority or arrival claim.
  async function locate(page = 0, signal?: AbortSignal) {
    const sample = await atlas.page({ kind: 'cell', centre: [-147, -2658, -259], page }, signal)
    current(sample.revision, signal)
    const wanted = new Set(['K III', 'D', 'NS', 'Pulsar', 'BH'])
    const candidates = sample.stars
      .filter((star) => wanted.delete(star.spectralClass))
      .map((star) =>
        Object.freeze({ locator: locator(star.id), spectralClass: star.spectralClass }),
      )
    return Object.freeze({
      page,
      pages: sample.pages,
      coverage: sample.coverage,
      candidates: Object.freeze(candidates),
    })
  }

  async function select(key: Locator, time: number, signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (atlas.stats().disposed) throw new DOMException('Routes closed', 'AbortError')
    const { id } = key
    if (
      key.seed !== seed ||
      key.mode !== mode ||
      key.generatorVersion !== generatorVersion ||
      typeof id !== 'string' ||
      Object.keys(key).length !== 4
    )
      throw new RangeError('Expected a matching route locator')
    if (!(Number.isFinite(time) && time + 1 / 60 > time && time - 1 / 60 < time))
      throw new RangeError('Unusable arrival epoch')
    const pending = atlas.select(id, signal)
    const revision = atlas.stats().revision
    const destination = await pending
    current(revision, signal)
    if (!destination || destination.available || !id.startsWith('gen/1/')) return
    const { star } = destination
    if (star.id !== id) throw new RangeError('Mismatched destination')
    // Voyage.system verifies object ownership before trying ordinary
    // formation. A copied seven-field Star fails with plain RangeError.
    try {
      voyage.system(star)
      return
    } catch (error) {
      if (!(error instanceof UnsupportedPrimary)) throw error
    }
    const model = formExceptional(star, random)
    const observation = site(model, time)
    selected++
    if (!observation) refused++
    return Object.freeze({
      locator: locator(id),
      time,
      progression: false,
      system: model.system,
      profile: model.profile,
      standOff: model.standOff,
      blocked: model.blocked,
      arrival: model.arrival,
      risk: model.system.bodies[0]!.features,
      observation,
    })
  }
  return {
    examples: Object.freeze(examples(seed).map((key) => locator('gen/1/' + key))),
    locate,
    select,
    stats: () => ({ ...atlas.stats(), selected, refused }),
    dispose: atlas.dispose,
  }
}
