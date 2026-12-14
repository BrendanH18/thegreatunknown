import type { Burn, BurnGuidance, Orbit, StepResult, Vec3 } from '../../src/core/contracts'
import { arrive } from '../../src/flight/arrival'
import { createForecast, describe } from '../../src/physics'
import { surface } from '../../src/planet'
import { createBurnGuidance, createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'
import { difference } from './lunar'
import type { Marker } from './correction'

const idle = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const zero = { x: 0, y: 0, z: 0 }
const tick = 1 / 60
const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)

// Isolated replay of I107 cadence, including rails eligibility and the
// automatic stop 40 s before estimated ignition. Only W4 advances motion.
export function launch() {
  const { dynamics, beginPrediction } = createForecast(solarSystem(), surface)
  const pilot = createPilot()
  const moon = dynamics.sources.find((s) => s.body.id === 'moon')!
  const earth = dynamics.sources.find((s) => s.body.id === 'earth')!
  const { ship, time: epoch } = arrive(earth.body, false)
  const step: StepResult = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
  const burns: { node: Burn; fuel: number; cutoff: number; error: number }[] = []
  const events: { time: number; frame: string }[] = []
  let time = epoch,
    rounding = 0,
    ticks = 0,
    rails = 0,
    minimum = Infinity

  function advance(rate: number, limit = Infinity, guide?: BurnGuidance, node?: Burn) {
    if (++ticks > 40000) throw new Error('Flight tick limit')
    const trial = guide?.plan(time, tick, 0)
    if (guide && !trial) throw new Error(guide.stats().phase)
    const profile = pilot.plan(
      ship,
      trial?.controls ?? idle,
      trial?.target ?? zero,
      0,
      node ?? null,
    )
    const seconds = trial?.seconds ?? Math.min(rate * tick, limit)
    const allow = !profile.active && rate >= 1000
    dynamics.advance(ship, ship.frameId, profile, time, seconds, allow, step)
    if (
      !(step.seconds > 0 && step.seconds <= seconds && time + step.seconds > time) ||
      step.reason === 'surface' ||
      step.reason === 'atmosphere' ||
      (step.rails && !allow) ||
      (guide && step.frameId !== ship.frameId)
    )
      throw new Error('Rejected trial ' + JSON.stringify(step))
    guide?.accept(profile, step.seconds)
    pilot.commit(ship, step.seconds)
    ship.frameId = step.frameId
    const dt = step.seconds - rounding
    const next = time + dt
    rounding = next - time - dt
    time = next
    dynamics.sample(time)
    if (step.rails) rails++
    if (step.reason === 'approach') {
      events.push({ time, frame: ship.frameId })
      if (events.length > 4) throw new Error('Repeated warning')
    }
    if (ship.frameId === 'moon') minimum = Math.min(minimum, norm(ship.position))
    if (ship.frameId === 'earth')
      minimum = Math.min(minimum, difference(ship.position, moon.frame.position))
  }

  function chart(node?: Burn) {
    const request = beginPrediction(ship, ship.frameId, time, 'moon', node ? [node] : [])
    const path = request.step(65536)
    if (!path) {
      request.cancel()
      throw new Error('Forecast probe limit')
    }
    const stats = dynamics.stats()
    if (!path.closest || stats.predictionBurns !== Number(!!node))
      throw new Error('Missing marker or impulse')
    const marker: Marker = {
      km: Math.round(path.closest.distance / 1000),
      seconds: Math.round(path.closest.time - time),
      lunarLeg: path.points.some((p) => p.frameId === 'moon'),
      moonOnly: path.points.every((p) => p.frameId === 'moon'),
      horizon: stats.predictionEnd === 'horizon',
    }
    return { marker, points: path.points }
  }

  function guidance(node: Burn) {
    const { points, marker } = chart(node)
    const i = points.findIndex((p) => p.time === node.time)
    const before = points[i],
      after = points[i + 1]
    if (
      !before ||
      after?.time !== node.time ||
      before.frameId !== ship.frameId ||
      after.frameId !== ship.frameId ||
      !marker.horizon ||
      Math.hypot(node.prograde, node.normal, node.radial) > ship.deltaV
    )
      throw new Error('No executable projection')
    return { guide: createBurnGuidance(ship, node, before, 0), marker }
  }

  function execute(node: Burn, check?: (m: Marker) => boolean) {
    const { guide: initial } = guidance(node)
    const stop = initial.stats().ignition - 40
    initial.cancel()
    if (!(stop > time)) throw new Error('Too late')
    while (stop - time > 1e-6) advance(100000, stop - time)
    const { guide, marker } = guidance(node)
    if (check && !check(marker)) {
      guide.cancel()
      return false
    }
    ship.hold = 'target'
    while (guide.stats().phase !== 'complete') advance(1, tick, guide, node)
    ship.hold = 'manual'
    burns.push({ node, fuel: ship.fuel, cutoff: time, error: guide.stats().error })
    return true
  }

  function orbit() {
    if (ship.frameId !== 'moon') throw new Error('Not in lunar frame')
    const out: Orbit = { energy: 0, eccentricity: 0, period: null, periapsis: 0, apoapsis: null }
    describe(ship, moon.body.mu, out)
    return out
  }

  return {
    depart(node: Burn) {
      for (let i = 0; i < 6; i++) advance(1000)
      execute(node)
    },
    read: (node?: Burn) => chart(node).marker,
    execute,
    enter() {
      while (ship.frameId === 'earth' && time < epoch + 600000) advance(100000)
      return ship.frameId === 'moon'
    },
    readings() {
      const speed = norm(ship.velocity)
      return {
        reference: Math.floor(time),
        budget: Number(ship.deltaV.toFixed(1)),
        altitudeKm: Math.round((norm(ship.position) - moon.body.radius) / 1000),
        speed: speed < 1000 ? Number(speed.toFixed(1)) : Math.round(speed),
      }
    },
    verify() {
      const cutoff = orbit()
      if (
        !cutoff.period ||
        !cutoff.apoapsis ||
        cutoff.apoapsis >= moon.soi ||
        cutoff.periapsis <= moon.body.radius
      )
        return { cutoff }
      const predicted = chart().points.at(-1)!
      const stop = time + cutoff.period
      if (predicted.frameId !== 'moon' || Math.abs(predicted.time - stop) > 1e-5)
        throw new Error('Incomplete orbit')
      // Sample on the same epoch as the prediction. Clip only the last
      // verification tick, after all commands have finished.
      while (stop - time > 1e-6) advance(100000, stop - time)
      return { cutoff, terminal: orbit(), endError: difference(predicted.position, ship.position) }
    },
    report() {
      return {
        time,
        frame: ship.frameId,
        position: { ...ship.position },
        velocity: { ...ship.velocity },
        fuel: ship.fuel,
        ticks,
        rails,
        events,
        burns,
        minimumKm: Number.isFinite(minimum) ? minimum / 1000 : null,
      }
    },
    dispose() {
      pilot.dispose()
      dynamics.dispose()
    },
  }
}
