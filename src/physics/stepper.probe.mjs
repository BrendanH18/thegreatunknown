// Node 24 --expose-gc --trace-gc. No renderer, single advancing Earth orbit.
import console from 'node:console'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { load } from './load.probe.mjs'

const { createOrbitStepper, system } = await load('src/physics/index.ts')
const stepper = createOrbitStepper(system, { height: () => 0 })
const earth = stepper.sources.find((s) => s.body.id === 'earth').body
const idle = {
  active: false,
  accelerationAt() {
    throw new Error('unexpected burn')
  },
}
const result = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
console.log(process.version, process.platform, process.arch, { bodies: system.bodies.length })
const radius = earth.radius + 400000
const speed = Math.sqrt(earth.mu / radius)
function run(warp, count, rails = warp === 100000) {
  const ship = { position: { x: radius, y: 0, z: 0 }, velocity: { x: 0, y: speed, z: 0 } }
  const dt = warp / 60
  for (let i = 0; i < count; i++) {
    stepper.advance(ship, 'earth', idle, i * dt, dt, rails, result)
    if (result.reason !== 'normal' || result.rails !== rails || result.seconds !== dt)
      throw new Error(JSON.stringify({ i, result }))
  }
  return ship
}
for (const warp of [1, 1000, 100000]) {
  const count = 10000
  run(warp, 2000)
  run(warp, 2000)
  globalThis.gc()
  console.log('begin', warp)
  const before = process.memoryUsage().heapUsed
  const start = performance.now()
  const checksum = run(warp, count).position.x
  const usPerTick = (1000 * (performance.now() - start)) / count
  const heapDeltaBytes = process.memoryUsage().heapUsed - before
  console.log('end', warp, { count, usPerTick, heapDeltaBytes, checksum, last: stepper.stats() })
}
const coast = run(100000, 1)
const numeric = run(100000, 1, false)
function difference(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
console.log('one J2000 tick, analytic vs all-body numerical', {
  metres: difference(coast.position, numeric.position),
  metresPerSecond: difference(coast.velocity, numeric.velocity),
  numeric: stepper.stats(),
})
stepper.dispose()
