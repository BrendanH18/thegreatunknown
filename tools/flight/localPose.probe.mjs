// Node 24. Use --drift, or run with --expose-gc --trace-gc-nvp [--whole].
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { performance } from 'node:perf_hooks'
import { argv, memoryUsage, version } from 'node:process'
import { createLocalPose } from '../../src/core/localPose.ts'

const v = (x = 0, y = 0, z = 0) => ({ x, y, z })
const body = {
  id: 'earth',
  radius: 6371008.4,
  pole: v(0, 0.3977771559319137, 0.9174820620691818),
  primeMeridian: 4.89030712060971,
  spinRate: 7.292115373194001e-5,
}
const parent = { id: body.id, parent: null, position: v(), velocity: v() }
const start = 21_074_220
const pose = () => ({
  position: v(0, 0, 8),
  velocity: v(),
  attitude: { x: 1, y: 0, z: 0, w: 0 },
  angularVelocity: v(),
})
const ship = { frameId: body.id, ...pose() }

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function errors(reference) {
  const peak = { metres: 0, mps: 0, radians: 0, radps: 0 }
  function record(p) {
    peak.metres = Math.max(peak.metres, distance(p.position, reference.position))
    peak.mps = Math.max(peak.mps, distance(p.velocity, reference.velocity))
    peak.radps = Math.max(peak.radps, distance(p.angularVelocity, reference.angularVelocity))
    // Relative to a half turn about X, stable near either quaternion sign.
    const { y, z, w } = p.attitude
    peak.radians = Math.max(peak.radians, 2 * Math.asin(Math.hypot(y, z, w)))
  }
  function report(name, count) {
    log(name, count, peak)
    assert.ok(peak.metres < 1e-4)
    assert.ok(peak.mps < 1e-7)
    assert.ok(peak.radians < 1e-8)
    assert.ok(peak.radps < 1e-10)
  }
  return { record, report }
}

// Feed each result into the next sample. No pose resets or contact correction.
function stationary() {
  const lander = pose()
  const patch = createLocalPose(body, parent, 0, v(0.6, 0, 0.8), 0, start)
  const drift = errors(pose())
  const ticks = 86400 * 60
  for (let i = 1; i <= ticks; i++) {
    patch.sample(start + i / 60)
    patch.toInertial(lander, ship)
    patch.toLocal(ship, lander)
    drift.record(lander)
  }
  drift.report('24 hours, 60 Hz round trips', ticks)
}

// Walk east on the equator at 1.5 m/s. Turn about north by the arc angle
// and add the exact chord in the outgoing patch. Carry all residuals into
// the next patch through the instantaneous body-relative inertial state.
function walk() {
  const radius = body.radius + 8
  const speed = 1.5
  const stride = 16
  const angle = stride / radius
  const s = Math.sin(angle / 2)
  const c = Math.cos(angle / 2)
  const walker = pose()
  walker.velocity.x = speed
  walker.angularVelocity.y = speed / radius
  const drift = errors(globalThis.structuredClone(walker))
  function anchor(i, time) {
    const longitude = i * angle
    const direction = v(Math.cos(longitude), Math.sin(longitude))
    return createLocalPose(body, parent, i, direction, 0, time)
  }
  let patch = anchor(0, start)
  const count = 100_000
  for (let i = 1; i <= count; i++) {
    const time = start + (i * stride) / speed
    patch.sample(time)
    const next = anchor(i, time)
    walker.position.x += radius * Math.sin(angle)
    walker.position.z -= 2 * radius * s * s
    walker.velocity.x -= 2 * speed * s * s
    walker.velocity.z -= speed * Math.sin(angle)
    const { x, y, z, w } = walker.attitude
    walker.attitude.x = c * x + s * z
    walker.attitude.y = c * y + s * w
    walker.attitude.z = c * z - s * x
    walker.attitude.w = c * w - s * y
    patch.toInertial(walker, ship)
    next.toLocal(ship, walker)
    drift.record(walker)
    patch = next
  }
  drift.report('16 m walking rebases', count)
}

function benchmark() {
  const { gc } = globalThis
  assert.ok(gc, 'Run with --expose-gc')
  const whole = argv.includes('--whole')
  const patch = createLocalPose(body, parent, 0, v(0.6, 0, 0.8), 0, start)
  const local = pose()
  local.velocity = v(1, 0.2, -5)
  local.angularVelocity = v(0.2, 0.3, 0.4)
  const out = pose()
  const impulse = v(2, 5, 150)
  const rotated = v()
  function run(count) {
    let sum = 0
    for (let i = 0; i < count; i++) {
      patch.sample(start + (whole ? i : i / 60))
      patch.toInertial(local, ship)
      patch.toLocal(ship, out)
      patch.impulseToInertial(impulse, rotated)
      sum = (sum + ship.position.x + out.position.z + out.angularVelocity.z + rotated.x) | 0
    }
    return sum
  }
  const iterations = 1_000_000
  const times = new Float64Array(9)
  const heap = new Float64Array(times.length)
  let checksum = 0
  for (let i = 0; i < 5; i++) {
    run(100_000)
    memoryUsage()
    performance.now()
  }
  log('warmup complete', version, whole ? 'whole seconds' : '60 Hz')
  gc()
  for (let i = 0; i < times.length; i++) {
    const before = memoryUsage().heapUsed
    const t = performance.now()
    checksum += run(iterations)
    times[i] = ((performance.now() - t) * 1e6) / iterations
    heap[i] = memoryUsage().heapUsed - before
  }
  gc()
  log('measurement complete', {
    iterations,
    nsPerSampleRoundTripAndImpulse: times,
    medianNs: times.slice().sort()[4],
    heapDeltaBytes: heap,
    checksum,
  })
  assert.notEqual(checksum, 0)
  assert.ok(distance(out.position, local.position) < 2e-9)
  assert.ok(distance(out.angularVelocity, local.angularVelocity) < 1e-15)
}

if (argv.includes('--drift')) {
  stationary()
  walk()
} else benchmark()
