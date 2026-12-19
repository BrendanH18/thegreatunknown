// Node 24 in Boat. Measure CPU work from player controls through presentation.
import { deepStrictEqual, equal } from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { pair } from './load.mjs'

const [{ cockpit: before }, { cockpit: after }] = await pair('tests/autopilot/flight.ts')
const ticks = 3000

function run(cockpit, mode, interpolation) {
  const c = cockpit()
  const fuel = c.ship.fuel
  const starts = c.now()
  if (mode === 'powered') c.dispatch({ type: 'control', axis: 'throttle', value: 0.3 })
  if (mode === 'warp') equal(c.t.warp(1000), true)
  let checksum = 0
  const start = performance.now()
  for (let i = 0; i < ticks; i++) {
    if (mode === 'powered' && i % 360 === 0) {
      c.dispatch({ type: 'control', axis: 'yaw', value: i % 720 === 0 ? 0.02 : -0.02 })
    }
    c.play.step(1 / 60)
    const alpha = interpolation === 'fractional' ? ((i % 59) + 1) / 60 : 1
    const { flight } = c.play.present(alpha, 1 / 60)
    checksum += flight.time + flight.orbit.periapsis
  }
  const ms = performance.now() - start
  const result = {
    starts,
    ends: c.now(),
    ship: globalThis.structuredClone(c.ship),
    stats: { ...c.t.stats() },
    warp: c.t.nav.warp,
    checksum,
  }
  equal(Number.isFinite(checksum), true)
  equal(result.stats.ticks, ticks)
  equal(c.t.destroyed, false)
  equal(c.t.contact, false)
  if (mode === 'powered') equal(fuel > c.ship.fuel, true)
  c.play.dispose()
  return { ms, result }
}

const count = 11
for (const [mode, interpolation] of [
  ['coast', 'fractional'],
  ['powered', 'fractional'],
  ['warp', 'fractional'],
  ['coast', 'endpoint'],
]) {
  const samples = []
  for (let i = -3; i < count; i++) {
    const a = run(i % 2 ? after : before, mode, interpolation)
    const b = run(i % 2 ? before : after, mode, interpolation)
    deepStrictEqual(a.result, b.result)
    if (i >= 0) samples.push({ before: i % 2 ? b.ms : a.ms, after: i % 2 ? a.ms : b.ms })
  }
  const median = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[Math.floor(count / 2)]
  const beforeMs = median('before')
  const afterMs = median('after')
  log(
    JSON.stringify({
      mode,
      interpolation,
      ticks,
      count,
      beforeMs,
      afterMs,
      speedup: beforeMs / afterMs,
      samples,
    }),
  )
}
