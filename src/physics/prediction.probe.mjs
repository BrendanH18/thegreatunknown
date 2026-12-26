// Node 24 --expose-gc. Impulsive transfer, followed by a separate CPU and heap run.
import assert from 'node:assert/strict'
import console from 'node:console'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { load } from './load.probe.mjs'
import { capture, departure, epoch } from './lunar.fixture.ts'

const { createDynamics, describe, system } = await load('src/physics/index.ts')
const dynamics = createDynamics(system, { height: () => 0 })
const moon = dynamics.sources.find((s) => s.body.id === 'moon')
const flyby = capture.slice(0, 2)
const predict = (nodes) => dynamics.predict(departure, 'earth', epoch, 'moon', nodes)
const idle = {
  active: false,
  accelerationAt() {
    throw new Error('Unexpected thrust')
  },
}
const values = ({ x, y, z }) => [x, y, z]
const norm = (v) => Math.hypot(...values(v))
const diff = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a]
}
function unit(a) {
  const scale = Math.hypot(...a)
  return a.map((x) => x / scale)
}
function burn(ship, node) {
  const v = values(ship.velocity),
    along = unit(v)
  const pole = unit(cross(values(ship.position), v))
  const radial = cross(along, pole)
  const [x, y, z] = v.map(
    (x, i) => x + node.prograde * along[i] + node.normal * pole[i] + node.radial * radial[i],
  )
  ship.velocity = { x, y, z }
}
function orbit(s) {
  const out = {}
  describe(s, moon.body.mu, out)
  return out
}
function compare(nodes) {
  const { points, closest } = predict(nodes)
  assert.equal(dynamics.stats().predictionEnd, 'horizon')
  const entry = points.find((p) => p.frameId === 'moon').time
  const final = points.at(-1).time
  const ship = globalThis.structuredClone(departure)
  const result = {}
  let id = 'earth',
    time = epoch,
    index = 0,
    entered,
    nearest = Infinity,
    nearTime
  // Sweep through capture or flyby. Sample at least every second around
  // lunar periapsis, every 120 s elsewhere near the Moon and every 12,000 s
  // near Earth. No rails or state corrections.
  while (time < final) {
    const node = nodes[index]
    const distance = id === 'moon' ? norm(ship.position) : Infinity
    if (distance < nearest) {
      nearest = distance
      nearTime = time
    }
    if (time === node?.time) {
      const predicted = points.find((p) => p.time === time)
      assert.equal(id, predicted.frameId)
      console.log('pre-burn discrepancy', time - epoch, id, {
        metres: diff(ship.position, predicted.position),
        metresPerSecond: diff(ship.velocity, predicted.velocity),
      })
      burn(ship, node)
      index++
      if (id === 'moon') {
        const numeric = orbit(ship)
        const patched = orbit(points.findLast((p) => p.time === time))
        console.log('capture', { patched, numeric })
        assert(
          numeric.periapsis > moon.body.radius && numeric.apoapsis && numeric.apoapsis < moon.soi,
        )
      }
    }
    const dt = Math.min(
      distance < 10e6 ? 1 : id === 'moon' ? 120 : 12000,
      (nodes[index]?.time ?? final) - time,
    )
    dynamics.advance(ship, id, idle, time, dt, false, result)
    assert(!result.rails && result.seconds > 0 && result.reason !== 'surface')
    time += result.seconds
    if (id !== result.frameId) {
      id = result.frameId
      if (id === 'moon') entered = time
      else break
    }
  }
  assert(entered && Number.isFinite(nearest) && index === nodes.length)
  if (nodes === capture) assert(time === final && id === 'moon' && orbit(ship).energy < 0)
  console.log('lunar comparison', {
    nodes: index,
    deltaV: nodes.reduce((total, b) => total + Math.hypot(b.prograde, b.radial, b.normal), 0),
    patchedEntry: entry - epoch,
    numericalEntry: entered - epoch,
    entryDelta: entered - entry,
    patchedClosest: [closest.time - epoch, closest.distance],
    numericalClosest: [nearTime - epoch, nearest],
    closestDelta: [nearTime - closest.time, nearest - closest.distance],
    elapsed: time - epoch,
  })
}

function measure(nodes) {
  const count = 64
  for (let i = 0; i < 16; i++) predict(nodes)
  globalThis.gc()
  const times = []
  const kept = []
  const before = process.memoryUsage().heapUsed
  for (let i = 0; i < count; i++) {
    const start = performance.now()
    const path = predict(nodes)
    times.push(performance.now() - start)
    kept.push(path)
  }
  const gross = process.memoryUsage().heapUsed - before
  globalThis.gc()
  const retained = process.memoryUsage().heapUsed - before
  times.sort((a, b) => a - b)
  console.log('predict', {
    nodes: nodes.length,
    count,
    msMedian: times[count / 2],
    msP95: times[Math.ceil(count * 0.95) - 1],
    msMax: times.at(-1),
    heapDeltaBytes: gross,
    retainedBytesPerResult: retained / count,
    points: kept.at(-1).points.length,
  })
}
console.log(process.version, process.platform, process.arch, {
  bodies: system.bodies.length,
  epoch,
  departure,
  capture,
})
compare(flyby)
compare(capture)
for (const nodes of [[], flyby, capture]) measure(nodes)
dynamics.dispose()
