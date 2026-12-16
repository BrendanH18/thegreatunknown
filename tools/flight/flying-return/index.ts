import { coast } from '../return-coast/terrain'
import { holdCatalogue } from '../../universe/return-catalogue/hold'
import { arrive, arrivalTime } from '../../../src/flight/arrival'
import { createTicks } from '../../../src/flight/ticks'
import { zeroControls } from '../../../src/flight/telemetry'
import { createForecast, createOrbitStepper } from '../../../src/physics'
import { surface } from '../../../src/planet'
import { createPilot } from '../../../src/ship'
import { solarSystem } from '../../../src/universe/sol'
import { check, same } from '../earth-support/rig'
import type { AirborneGate, Waypoints } from '../earth-link/waypoints'
import type { ReturnSample } from '../return-guidance'
import * as gates from '../return-guidance'
import * as guides from '../earth-waypoints'

const dt = 1 / 60
function insertion() {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const { ship, time: epoch } = arrive(earth, false)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const pilot = createPilot()
  const t = createTicks(
    ship,
    epoch,
    dynamics,
    createOrbitStepper(system, surface),
    pilot,
    0,
    beginPrediction,
  )
  return { earth, ship, epoch, pilot, t, dynamics }
}
export type Live = ReturnType<typeof insertion>
type Prepare = (input: Uint8Array) => Promise<(live: Live) => AirborneGate>
type Guide = (gate: AirborneGate, expected: ReturnSample) => Waypoints
// The two private exports exist only with the pinned build transform.
// No fallback to the factory which creates another orbit.
const { prepareHeld } = gates as typeof gates & { prepareHeld?: Prepare }
const { guideHeld } = guides as typeof guides & { guideHeld?: Guide }

function freeze<T>(x: T): T {
  if (x && typeof x === 'object') {
    for (const value of Object.values(x)) freeze(value)
    Object.freeze(x)
  }
  return x
}

function inspect(live: Live) {
  const { t, ship, pilot, dynamics, earth, epoch } = live
  const f = t.current(),
    shown = t.present(1)
  check(
    f.ship === ship &&
      ship === t.ship &&
      shown.ship !== ship &&
      same(shown.ship, ship) &&
      shown.time === f.time &&
      shown.paused &&
      f.paused &&
      same(f.primary.body, earth) &&
      same(shown.primary.body, earth) &&
      f.primary.frame === dynamics.frame('earth') &&
      shown.primary.frame === dynamics.presentation.frame('earth') &&
      f.sources === dynamics.sources &&
      shown.sources === dynamics.presentation.sources &&
      same(f.primary.frame.position, shown.primary.frame.position) &&
      same(f.primary.frame.velocity, shown.primary.frame.velocity) &&
      f.controls === t.nav.controls &&
      shown.controls === f.controls &&
      f.altitude === shown.altitude &&
      f.target?.frame.id === shown.target?.frame.id,
    'Unpublished orbit',
  )
  check(
    !t.contact &&
      !t.destroyed &&
      !t.nav.trajectory &&
      !t.nav.nodes.length &&
      !t.planning.display.guidance &&
      t.planning.display.state === 'idle',
    'Active plan or contact',
  )
  return freeze(
    structuredClone({
      epoch,
      time: f.time,
      ...t.stats(),
      ship,
      controls: f.controls,
      warp: f.warp,
      rails: f.rails,
      target: t.nav.target,
      altitude: f.altitude,
      density: f.density,
      orbit: f.orbit,
      radius: earth.radius,
      shield: t.entry.read(),
      air: t.entry.sample(),
      pilot: pilot.stats(),
      frame: { position: f.primary.frame.position, velocity: f.primary.frame.velocity },
    }),
  )
}
export type Publication = ReturnType<typeof inspect>
export function eligible(x: Publication) {
  const { ship: s, shield: h, orbit: o, air, pilot, ticks } = x
  const w = s.angularVelocity
  return (
    same(x, x) &&
    Number.isSafeInteger(ticks) &&
    ticks >= 0 &&
    ticks <= 3600 &&
    x.epoch === arrivalTime &&
    x.time === arrivalTime + ticks / 60 &&
    x.accepted === (ticks ? dt : 0) &&
    x.reason === 'normal' &&
    x.warp === 1 &&
    !x.rails &&
    x.target === 'earth' &&
    s.frameId === 'earth' &&
    !s.landed &&
    s.hold === 'manual' &&
    s.integrity === 1 &&
    s.heat === h.heat &&
    h.shieldKg === 24 &&
    s.dryMass === 5976 + h.shieldKg &&
    h.integrity === 1 &&
    h.damage === 0 &&
    s.fuel >= 17900 &&
    s.fuel <= 18000 &&
    x.density === 0 &&
    air.bodyId === null &&
    pilot.engineLevel === 0 &&
    same(x.controls, zeroControls()) &&
    Math.hypot(w.x, w.y, w.z) <= 0.05 &&
    x.altitude >= 390000 &&
    x.altitude <= 410000 &&
    o.energy < 0 &&
    o.eccentricity < 0.01 &&
    o.periapsis > x.radius + 350000
  )
}
function matches(x: Publication, s: ReturnSample) {
  return (
    s.phase === 'ready' &&
    s.bodyId === 'earth' &&
    s.tick === x.ticks &&
    s.time === x.time &&
    s.elapsed === x.time - x.epoch &&
    s.accepted === x.accepted &&
    s.altitude === x.altitude &&
    same(s.ship, x.ship) &&
    s.fuel === x.ship.fuel &&
    same(s.shield, x.shield) &&
    same(s.air, x.air) &&
    same(s.controls, x.controls) &&
    s.warp === x.warp &&
    same(s.actions, ['begin'])
  )
}
type Ticket = Readonly<{ publication: Publication }>
let serial = 0
// This root owns the command surface. No caller supplies a ship or clock.
export function createOrbit() {
  const live = insertion()
  const { t, pilot } = live
  const generation = ++serial
  let disposed = false,
    hidden = false,
    committed = false
  let held: Publication | undefined, prepared: Ticket | undefined
  let pending: object | undefined
  let opener: Awaited<ReturnType<Prepare>> | undefined
  let cancellation: AbortSignal | undefined
  let claimedSignal: AbortSignal | undefined
  let flight: AirborneGate | undefined, guide: Waypoints | undefined
  function clear() {
    pending = undefined
    prepared = undefined
    opener = undefined
    cancellation = undefined
  }
  function retire() {
    if (disposed) return
    disposed = true
    claimedSignal?.removeEventListener('abort', retire)
    claimedSignal = undefined
    clear()
    held = undefined
    guide?.dispose()
    if (flight) flight.dispose()
    else t.dispose()
  }
  function active() {
    return !committed && !disposed && !hidden
  }
  function current(x: Publication) {
    return active() && x === held && !!held && eligible(held) && same(held, inspect(live))
  }
  function hold() {
    check(active(), 'Inactive source')
    clear()
    Object.assign(t.nav.controls, zeroControls())
    t.pause(true)
    held = inspect(live)
    return held
  }
  function resume() {
    if (!active() || !held) return false
    held = undefined
    clear()
    t.pause(false)
    return true
  }
  function advance(throttle = 0, pitch = 0) {
    if (!active() || held || t.nav.paused) return false
    check(
      Number.isFinite(throttle) &&
        throttle >= 0 &&
        throttle <= 1 &&
        Number.isFinite(pitch) &&
        Math.abs(pitch) <= 1,
      'Controls',
    )
    const n = t.stats().ticks
    Object.assign(t.nav.controls, { throttle, pitch })
    t.tick(dt, 0, 0)
    check(t.stats().ticks === n + 1, 'Stalled ordinary tick')
    return true
  }
  function telemetry() {
    check(!disposed, 'Retired flight')
    const f = t.current()
    return structuredClone({
      generation,
      ...t.stats(),
      time: f.time,
      ship: t.ship,
      controls: t.nav.controls,
      target: t.nav.target,
      paused: t.nav.paused,
      warp: t.nav.warp,
      shield: t.entry.read(),
      air: t.entry.sample(),
      pilot: pilot.stats(),
      nodes: t.nav.nodes,
      guidance: t.planning.display.guidance,
      projections: t.planning.stats.projections,
    })
  }
  function visibility(value: boolean) {
    if (disposed || hidden === value) return
    hidden = value
    clear()
    held = undefined
    if (committed) retire()
    else t.pause(true)
  }
  async function prepare(x: Publication, bits: Uint8Array, signal: AbortSignal) {
    check(
      typeof prepareHeld === 'function' && typeof guideHeld === 'function',
      'Missing private binding',
    )
    check(current(x) && !pending && !prepared, 'Unavailable hold')
    const token = {}
    pending = token
    try {
      const stop = AbortSignal.any([signal])
      stop.throwIfAborted()
      const start = await prepareHeld(bits)
      stop.throwIfAborted()
      check(token === pending && current(x), 'Withdrawn hold')
      opener = start
      cancellation = stop
      prepared = Object.freeze({ publication: x })
      return prepared
    } finally {
      if (token === pending) pending = undefined
    }
  }
  function claim(ticket: Ticket, x: Publication, legacyControl = false) {
    check(
      typeof guideHeld === 'function' &&
        prepared &&
        ticket === prepared &&
        opener &&
        cancellation &&
        current(x) &&
        ticket.publication === x,
      'Invalid claim',
    )
    const open = opener,
      stop = cancellation
    clear()
    stop.throwIfAborted()
    // One synchronous, irreversible transfer. A failed receiver retires
    // the source. No pre-claim work can install the pilot/force observers.
    committed = true
    held = undefined
    try {
      flight = open(live)
      const initial = flight.sample()
      check(
        matches(x, initial) && same(x, inspect(live)) && flight.owner.sample === flight.sample,
        'Changed opening',
      )
      guide = legacyControl ? guides.guideReturn(flight) : guideHeld(flight, initial)
      claimedSignal = stop
      stop.addEventListener('abort', retire, { once: true })
      check(!stop.aborted && same(guide.sample(), initial), 'Stale opening')
      return Object.freeze({ owner: flight.owner, guide, telemetry, dispose: retire })
    } catch (error) {
      retire()
      throw error
    }
  }
  return Object.freeze({
    advance,
    hold,
    resume,
    prepare,
    claim,
    telemetry,
    visibility,
    dispose: retire,
  })
}

export function connect(live: Live) {
  const stars = holdCatalogue()
  const terrain = coast()
  const { t, pilot } = live
  const generation = ++serial
  let disposed = false,
    hidden = false,
    committed = false
  let held: Publication | undefined, prepared: Ticket | undefined
  let pending: object | undefined
  let opener: Awaited<ReturnType<Prepare>> | undefined
  let cancellation: AbortSignal | undefined
  let claimedSignal: AbortSignal | undefined
  let flight: AirborneGate | undefined, guide: Waypoints | undefined
  function clear() {
    pending = undefined
    prepared = undefined
    opener = undefined
    cancellation = undefined
  }
  function retire() {
    if (disposed) return
    disposed = true
    terrain.dispose()
    stars.dispose()
    claimedSignal?.removeEventListener('abort', retire)
    claimedSignal = undefined
    clear()
    held = undefined
    guide?.dispose()
    if (flight) flight.dispose()
    else t.dispose()
  }
  function active() {
    return !committed && !disposed && !hidden
  }
  function current(x: Publication) {
    return active() && x === held && !!held && eligible(held) && same(held, inspect(live))
  }
  function hold() {
    check(active(), 'Inactive source')
    clear()
    check(t.nav.paused && same(t.nav.controls, zeroControls()), 'Changed controls')
    held = inspect(live)
    return held
  }
  function resume() {
    if (!active() || !held) return false
    held = undefined
    clear()
    t.pause(false)
    return true
  }
  function advance(throttle = 0, pitch = 0) {
    if (!active() || held || t.nav.paused) return false
    check(
      Number.isFinite(throttle) &&
        throttle >= 0 &&
        throttle <= 1 &&
        Number.isFinite(pitch) &&
        Math.abs(pitch) <= 1,
      'Controls',
    )
    const n = t.stats().ticks
    Object.assign(t.nav.controls, { throttle, pitch })
    t.tick(dt, 0, 0)
    check(t.stats().ticks === n + 1, 'Stalled ordinary tick')
    return true
  }
  function telemetry() {
    check(!disposed, 'Retired flight')
    const f = t.current()
    return structuredClone({
      generation,
      ...t.stats(),
      time: f.time,
      ship: t.ship,
      controls: t.nav.controls,
      target: t.nav.target,
      paused: t.nav.paused,
      warp: t.nav.warp,
      shield: t.entry.read(),
      air: t.entry.sample(),
      pilot: pilot.stats(),
      nodes: t.nav.nodes,
      guidance: t.planning.display.guidance,
      projections: t.planning.stats.projections,
    })
  }
  function visibility(value: boolean) {
    if (disposed || hidden === value) return
    hidden = value
    clear()
    held = undefined
    if (committed) retire()
    else t.pause(true)
  }
  async function prepare(x: Publication, bits: Uint8Array, signal: AbortSignal) {
    check(
      typeof prepareHeld === 'function' && typeof guideHeld === 'function',
      'Missing private binding',
    )
    check(current(x) && !pending && !prepared, 'Unavailable hold')
    const token = {}
    pending = token
    try {
      const stop = AbortSignal.any([signal])
      stop.throwIfAborted()
      const start = await prepareHeld(bits)
      stop.throwIfAborted()
      check(token === pending && current(x), 'Withdrawn hold')
      opener = start
      cancellation = stop
      prepared = Object.freeze({ publication: x })
      return prepared
    } finally {
      if (token === pending) pending = undefined
    }
  }
  function claim(ticket: Ticket, x: Publication, legacyControl = false) {
    check(
      typeof guideHeld === 'function' &&
        prepared &&
        ticket === prepared &&
        opener &&
        cancellation &&
        current(x) &&
        ticket.publication === x,
      'Invalid claim',
    )
    const open = opener,
      stop = cancellation
    clear()
    stop.throwIfAborted()
    // One synchronous, irreversible transfer. A failed receiver retires
    // the source. No pre-claim work can install the pilot/force observers.
    committed = true
    held = undefined
    try {
      flight = open(live)
      const initial = flight.sample()
      check(
        matches(x, initial) && same(x, inspect(live)) && flight.owner.sample === flight.sample,
        'Changed opening',
      )
      guide = legacyControl ? guides.guideReturn(flight) : guideHeld(flight, initial)
      claimedSignal = stop
      stop.addEventListener('abort', retire, { once: true })
      check(!stop.aborted && same(guide.sample(), initial), 'Stale opening')
      return pair(
        flight,
        Object.freeze({
          loadCoast: terrain.claim(x),
          readStars: stars.claim(x),
          owner: flight.owner,
          guide,
          telemetry,
          dispose: retire,
        }),
      )
    } catch (error) {
      retire()
      throw error
    }
  }
  return Object.freeze({
    advance,
    hold,
    resume,
    async checkStars(x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(current(x), 'Stale star request')
      await stars.prepare(x, request, owner)
      check(current(x), 'Changed star request')
    },
    sealStars(ticket: Ticket, x: Publication, request: AbortSignal, owner: AbortSignal) {
      check(ticket === prepared && ticket.publication === x && current(x), 'Expired star offer')
      stars.seal(x, request, owner)
    },
    terrain(x: Publication, attempt: AbortSignal, owner: AbortSignal) {
      check(current(x), 'Unavailable terrain hold')
      return terrain.prepare(x, attempt, owner)
    },
    prepare,
    claim,
    telemetry,
    visibility,
    dispose: retire,
  })
}

import { pair } from '../orbital-descent/receiver.mjs'
