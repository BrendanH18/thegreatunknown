import type { Burn, Orbit, Propulsion, State, StepResult, Vec3 } from '../../src/core/contracts'
import { arrive } from '../../src/flight/arrival'
import { zeroControls, vector } from '../../src/flight/telemetry'
import type { warpRates } from '../../src/flight/ticks'
import { createDynamics, describe } from '../../src/physics'
import { surface } from '../../src/planet'
import { createBurnGuidance } from '../../src/ship/guidance'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

const tick = 1 / 60
const idle = zeroControls()
const noTarget = vector()
type Warp = (typeof warpRates)[number]

export function difference(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

// Test-only driver. The live root does not yet execute manoeuvre nodes.
export function launch() {
  const dynamics = createDynamics(solarSystem(), surface)
  const moon = dynamics.sources.find((s) => s.body.id === 'moon')!
  const earth = dynamics.sources.find((s) => s.body.id === 'earth')!
  const { ship, time: epoch } = arrive(earth.body, false)
  const pilot = createPilot()
  const result: StepResult = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
  const events: { time: number; from: string; to: string; moonRange: number }[] = []
  const ticks = new Map<Warp, number>()
  let time = epoch,
    rounding = 0,
    drop = false
  let minimum = Infinity,
    nearestTime = 0
  dynamics.sample(time)

  function lunarOrbit(state: State = ship) {
    const orbit: Orbit = { periapsis: 0, apoapsis: null, eccentricity: 0, energy: 0, period: null }
    describe(state, moon.body.mu, orbit)
    return orbit
  }

  // Keep earlier forecasts reproducible at exactly the same requested node epoch.
  // These snapshots can only be fed to predict, never back into flight.
  function snapshot() {
    const state = { position: { ...ship.position }, velocity: { ...ship.velocity } }
    const at = time,
      frame = ship.frameId
    return (...nodes: Burn[]) => {
      const path = dynamics.predict(state, frame, at, 'moon', nodes)
      if (!path.closest || dynamics.stats().predictionBurns !== nodes.length)
        throw new Error('Incomplete forecast')
      return {
        points: path.points,
        closest: path.closest,
        end: dynamics.stats().predictionEnd,
        entry: path.points.find((p) => p.frameId === 'moon')?.time,
      }
    }
  }

  function predict(...nodes: Burn[]) {
    return snapshot()(...nodes)
  }

  function advance(
    profile: Propulsion,
    seconds: number,
    rate: Warp,
    guide?: ReturnType<typeof createBurnGuidance>,
  ) {
    if (profile.active && rate !== 1) throw new Error('Warp under power')
    const from = ship.frameId
    // Keep all 33 bodies even on the long coasts, including both sides of the
    // 1.25 SOI warning. Only the independent forecast uses patched conics.
    dynamics.advance(ship, from, profile, time, seconds, false, result)
    const dt = result.seconds
    if (
      !(dt > 0 && dt <= seconds) ||
      result.rails ||
      result.reason === 'surface' ||
      result.reason === 'atmosphere'
    )
      throw new Error('Unexpected trial ' + JSON.stringify(result))
    guide?.accept(profile, dt)
    pilot.commit(ship, dt)
    ship.frameId = result.frameId
    const corrected = dt - rounding
    const next = time + corrected
    rounding = next - time - corrected
    time = next
    dynamics.sample(time)
    ticks.set(rate, (ticks.get(rate) ?? 0) + 1)
    drop = result.reason === 'approach'
    if (ship.frameId !== 'moon' && ship.frameId !== 'earth')
      throw new Error('Left Earth-Moon system')
    const moonRange = difference(
      ship.position,
      ship.frameId === 'moon' ? noTarget : moon.frame.position,
    )
    if (drop) events.push({ time, from, to: ship.frameId, moonRange })
    if (moonRange < minimum) {
      minimum = moonRange
      nearestTime = time
    }
  }

  function coast(until: number, warp: Warp, stopAtMoon = false) {
    if (!(until > time && Number.isFinite(until))) throw new Error('Missed coast deadline')
    while (time < until) {
      // Discard the unused part of a boundary tick. Fly one tick at 1× before
      // requesting numerical warp again. Never repeat a refusal at zero time.
      const rate = drop ? 1 : warp
      const profile = pilot.plan(ship, idle, noTarget, 0, null)
      advance(profile, Math.min(until - time, rate * tick), rate)
      if (stopAtMoon && ship.frameId === 'moon') return
    }
  }

  function execute(node: Burn, abortAfter = Infinity) {
    const before = predict(node).points.find((p) => p.time === node.time)
    if (!before || before.frameId !== ship.frameId) throw new Error('No matching pre-burn point')
    const guide = createBurnGuidance(ship, node, before, 0)
    ship.hold = 'target'
    const start = time,
      fuel = ship.fuel
    let ignition: number | null = null,
      maxPointing = 0,
      maxSpin = 0
    let atNode: Vec3 | null = null
    for (;;) {
      // Split at the node solely for a simultaneous position comparison.
      const seconds = time < node.time ? Math.min(tick, node.time - time) : tick
      const trial = guide.plan(time, seconds, 0)
      if (!trial) break
      if (trial.controls.throttle > 0) {
        ignition ??= time
        maxPointing = Math.max(maxPointing, guide.stats().pointing)
        maxSpin = Math.max(maxSpin, guide.stats().spin)
      }
      const profile = pilot.plan(ship, trial.controls, trial.target, 0, node)
      advance(profile, trial.seconds, 1, guide)
      if (time === node.time) atNode = { ...ship.position }
      if (ignition !== null && time - ignition >= abortAfter) guide.cancel()
      if (time > node.time + 500) throw new Error('Guidance did not terminate')
    }
    ship.hold = 'manual'
    return {
      node,
      start,
      ignitionTime: ignition,
      cutoff: time,
      atNode,
      maxPointing,
      maxSpin,
      kg: fuel - ship.fuel,
      fuel: ship.fuel,
      ...guide.stats(),
    }
  }

  function report() {
    const wallSeconds = [...ticks.values()].reduce((a, b) => a + b, 0) * tick
    return {
      time,
      bodies: dynamics.sources.length,
      wallSeconds,
      clearance: minimum - moon.body.radius,
      nearestTime,
      events: [...events],
      ticks: Object.fromEntries(ticks),
    }
  }
  return {
    ship,
    moon,
    epoch,
    coast,
    execute,
    lunarOrbit,
    snapshot,
    predict,
    report,
    get time() {
      return time
    },
    dispose() {
      pilot.dispose()
      dynamics.dispose()
    },
  }
}
