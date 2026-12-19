// Correctness check only. Supply exactly the same measured planner clock
// readings on both runs so a different amount of CPU time cannot move a burn.
import { deepStrictEqual, equal } from 'node:assert/strict'
import { log } from 'node:console'
import { pair } from './load.mjs'

function capture(source) {
  const call = 'const { message } = play.present(1, frame)'
  equal(source.includes(call), true)
  return source.replace(call, call + '\n      globalThis.captureTick(ship, t, message)')
}

const [{ sample: before }, { sample: after }] = await pair('tools/perf/autopilot50/run.ts', capture)
const clock = globalThis.performance
const now = clock.now
for (const route of ['moon', 'mars', 'venus', 'moon/earth']) {
  let queries = 0
  let ticks = 0
  const trace = []
  const time = []
  let replay = false
  globalThis.captureTick = (ship, t, message) => {
    const { attitude: a, position: p, velocity: v, angularVelocity: w } = ship
    const values = [
      t.current().time,
      t.nav.warp,
      t.nav.rails,
      t.stats().accepted,
      t.stats().reason,
      ship.frameId,
      ship.hold,
      ship.landed,
      ship.fuel,
      ship.dryMass,
      ship.deltaV,
      ship.heat,
      ship.integrity,
      p.x,
      p.y,
      p.z,
      v.x,
      v.y,
      v.z,
      a.x,
      a.y,
      a.z,
      a.w,
      w.x,
      w.y,
      w.z,
      message,
    ]
    if (replay) deepStrictEqual(values, trace[ticks++])
    else trace.push(values)
  }
  try {
    clock.now = () => {
      const value = now.call(clock)
      time.push(value)
      return value
    }
    const expected = before('journey', route)
    equal(expected.ticks, trace.length)
    replay = true
    clock.now = () => {
      if (queries >= time.length) throw Error('Extra clock query')
      return time[queries++]
    }
    const result = after('journey', route)
    deepStrictEqual(result, expected)
    equal(queries, time.length)
    equal(ticks, trace.length)
    log(
      JSON.stringify({
        route,
        ticks,
        queries,
        matched: true,
        burns: result.burns,
        message: result.message,
      }),
    )
  } finally {
    clock.now = now
    delete globalThis.captureTick
  }
}
