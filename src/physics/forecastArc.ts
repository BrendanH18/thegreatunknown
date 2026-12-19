import type { Ephemeris, GravitySource, State, StepResult, Surface } from '../core/contracts'
import {
  createEncounterReader,
  owns,
  snapshot,
  terrainSpeed,
  terrainStride,
  type Snapshot,
} from './encounter'
import { switchFrame } from './ephemeris'
import { coast, empty } from './integration'
import { localPair } from './localCoast'
import { terrainProbeLimit } from './stepper'

function contact(s: Snapshot) {
  return s.clearance <= 8 * Number.EPSILON * s.distance
}

// Resumable counterpart of stepper.ts createPropagation in prediction mode
// only. Keep the same trial epochs, tie rules and operation order. No force
// integration, atmospheric warnings or repeated arcs within one advance.
export function createForecastArc(tree: Ephemeris, surface: Surface) {
  const byId = new Map(tree.sources.map((s) => [s.body.id, s]))
  const guards = tree.sources
    .map((source) => {
      let acceleration = 0
      let b = source.body
      while (b.orbit) {
        const parent = byId.get(b.parentId!)!.body
        acceleration += (b.mu + parent.mu) / b.orbit.periapsis ** 2
        b = parent
      }
      return { source, acceleration, left: snapshot(), right: snapshot() }
    })
    .sort(({ source: a }, { source: b }) =>
      a === b ? 0 : a.soi - b.soi || (a.body.id < b.body.id ? -1 : 1),
    )
  const read = createEncounterReader(surface)
  const endState = empty(),
    trial = empty()
  const probe = snapshot()

  function dominant(from: GravitySource, side: 'left' | 'right') {
    for (const g of guards) {
      const { source } = g
      if (source.soi === Infinity || owns(g[side], source.soi, source === from)) return source
    }
    throw new RangeError('Missing primary')
  }

  function event(i: number, rank: number, s: Snapshot): StepResult['reason'] {
    if (contact(s)) return 'surface'
    const { soi } = guards[i]!.source
    if (i <= rank && soi !== Infinity && owns(s, soi, i === rank) !== (i === rank))
      return 'approach'
    return 'normal'
  }

  return function* advance(
    ship: State,
    from: GravitySource,
    epoch: number,
    seconds: number,
    result: StepResult,
  ): Generator<string, void> {
    const rank = guards.findIndex((g) => g.source === from)
    const primary = guards[rank]!
    const mu = from.body.mu
    result.frameId = from.body.id
    result.seconds = 0
    result.reason = 'normal'
    result.rails = false
    yield 'start'
    tree.sample(epoch)
    for (const g of guards) {
      read(from, g.source, ship, epoch, g.left)
      if (contact(g.left)) {
        result.reason = 'surface'
        return
      }
    }
    const owner = dominant(from, 'left')
    if (owner !== from) {
      switchFrame(ship, from.frame, owner.frame, ship)
      result.frameId = owner.body.id
      result.reason = 'approach'
      return
    }

    let end = seconds
    const acceleration = mu / primary.left.distance ** 2
    for (const g of guards) {
      const d = g.left.distance
      const a = acceleration + (primary === g ? 0 : primary.acceleration + g.acceleration)
      end = Math.min(end, (0.35 * d) / Math.max(g.left.speed, Math.sqrt(d * a)))
      if (d < 2 * g.source.body.radius) {
        end = Math.min(end, 0.1 / Math.abs(g.source.body.spinRate))
        if (g.left.clearance < 0.02 * d) end = Math.min(end, (0.05 * d) / g.left.speed)
      }
    }
    if (!(end > 0)) throw new RangeError('Orbital step budget exhausted')
    yield 'end'
    const primaryReach = coast(ship, mu, end, endState)
    tree.sample(epoch + end)
    for (const g of guards) read(from, g.source, endState, epoch + end, g.right)

    let probes = 0
    let pair: ReturnType<typeof localPair> | undefined
    function at(g: (typeof guards)[number], t: number) {
      if (++probes > 16384) throw new RangeError('Encounter search budget exhausted')
      coast(ship, mu, t, trial)
      if (g === primary) read(from, from, trial, epoch + t, probe)
      else {
        // A crossing probes a single relative range. Leave the complete
        // forecast tree at the speculative end until acceptance.
        if (pair?.to.body !== g.source.body) pair = localPair(byId, from, g.source)
        pair.sample(epoch + t)
        read(pair.from, pair.to, trial, epoch + t, probe)
      }
    }

    let first = end
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      const { left, right, source } = g
      let hi = end
      let hit = event(i, rank, right)
      const reach = g === primary ? primaryReach : end * Math.max(left.speed, right.speed)
      const descending = left.radial < 0
      const nowDescending = right.radial < 0
      // A short arc can cross a boundary twice. Test its turning point
      // before bisecting the first event on the original conic.
      if (
        descending !== nowDescending &&
        (left.clearance <= reach || (i <= rank && Math.abs(left.distance - source.soi) <= reach))
      ) {
        let lo = 0,
          turn = end
        for (let j = 0; j < 48; j++) {
          const mid = lo + (turn - lo) / 2
          if (mid === lo || mid === turn) break
          yield 'turn'
          at(g, mid)
          const falling = probe.radial < 0
          if (falling === descending) lo = mid
          else turn = mid
        }
        yield 'turn'
        at(g, turn)
        const there = event(i, rank, probe)
        if (there !== 'normal') {
          hi = turn
          hit = there
        }
      }
      let lo = 0
      const speed = terrainSpeed(source.body, left, right, reach)
      if (speed) {
        for (let s = left; ; s = probe) {
          const t = lo + terrainStride(s, speed)
          if (!(t > lo && t < hi)) break
          yield 'terrain'
          at(g, t)
          const candidate = event(i, rank, probe)
          if (candidate !== 'normal') {
            hi = t
            hit = candidate
            break
          }
          lo = t
          if (probes >= terrainProbeLimit) {
            // Match the synchronous forecast. Resume on the next arc at
            // the last tested point, never at the speculative endpoint.
            if (lo < first) {
              first = lo
              result.reason = 'normal'
            }
            hit = 'normal'
            break
          }
        }
      }
      if (hit === 'normal') continue
      for (let j = 0; j < 56; j++) {
        const mid = lo + (hi - lo) / 2
        if (mid === lo || mid === hi) break
        yield 'crossing'
        at(g, mid)
        const candidate = event(i, rank, probe)
        if (candidate === 'normal') lo = mid
        else {
          hi = mid
          hit = candidate
        }
      }
      if (hi < first || (hi === first && (result.reason === 'normal' || hit === 'surface'))) {
        first = hi
        result.reason = hit
      }
    }

    if (result.reason !== 'normal' || first < end) {
      yield 'accepted'
      coast(ship, mu, first, endState)
      tree.sample(epoch + first)
      for (const g of guards) read(from, g.source, endState, epoch + first, g.right)
    } else if (probes) {
      yield 'restore'
      tree.sample(epoch + first)
    }
    const target = result.reason === 'surface' ? from : dominant(from, 'right')
    if (target !== from) {
      switchFrame(endState, from.frame, target.frame, ship)
      result.reason = 'approach'
    } else {
      Object.assign(ship.position, endState.position)
      Object.assign(ship.velocity, endState.velocity)
    }
    result.frameId = target.body.id
    result.seconds = first
    result.rails = first > 0
  }
}
