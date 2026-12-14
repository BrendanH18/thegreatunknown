// Node 24. Compare identical initial states. No renderer, UI or predictions.
import assert from 'node:assert/strict'
import console from 'node:console'
import { performance } from 'node:perf_hooks'
import { load } from './load.probe.mjs'

const { createOrbitStepper, system } = await load('src/physics/index.ts')
const sphere = { height: () => 0 }
const sol = createOrbitStepper(system, sphere)
const source = (id) => sol.sources.find((s) => s.body.id === id)
const idle = { active: false, accelerationAt() {} }
const result = {}
const dt = 1 / 60
const warp = 100000 * dt
const vector = (x, y = 0) => ({ x, y, z: 0 })
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function measure(label, initial, frame, seconds, allowRails, reason, rails) {
  const times = []
  for (let i = -16; i < 128; i++) {
    const ship = globalThis.structuredClone(initial)
    const start = performance.now()
    sol.advance(ship, frame, idle, 0, seconds, allowRails, result)
    const ms = performance.now() - start
    assert.equal(result.reason, reason)
    assert.equal(result.rails, rails)
    if (reason === 'normal') assert.equal(result.seconds, seconds)
    if (i >= 0) times.push(ms)
  }
  times.sort((a, b) => a - b)
  console.log(label, {
    p50ms: times[63],
    p95ms: times[121],
    maxMs: times[127],
    over3ms: times.filter((t) => t > 3).length,
    result,
    stats: sol.stats(),
  })
}

const moon = source('moon')
const shell = { position: { ...moon.frame.position }, velocity: { ...moon.frame.velocity } }
shell.position.x += 1.1 * moon.soi
shell.velocity.x += 3000
measure('outbound shell', shell, 'earth', warp, true, 'normal', false)
const entry = { position: { ...shell.position }, velocity: { ...shell.velocity } }
entry.position.x += 20 - 0.1 * moon.soi
entry.velocity.x -= 6000
measure('1x lunar entry', entry, 'earth', dt, false, 'approach', false)
measure(
  '1x lunar exit',
  { position: vector(moon.soi - 20), velocity: vector(3000) },
  'moon',
  dt,
  false,
  'approach',
  false,
)
measure(
  '100000x lunar exit',
  { position: vector(moon.soi - 30000), velocity: vector(3000) },
  'moon',
  warp,
  true,
  'approach',
  true,
)
const earth = source('earth').body
measure(
  '1x Earth atmosphere',
  { position: vector(earth.radius + earth.atmosphere.top + 20), velocity: vector(-3000) },
  'earth',
  dt,
  false,
  'atmosphere',
  false,
)

// Keep Io's exact orbit relative to Jupiter. Making Jupiter the fixed
// root isolates its differential acceleration in the translating Io frame.
const io = source('io').body
const radius = io.radius + 100000
const lowIo = { position: vector(radius), velocity: vector(0, Math.sqrt(io.mu / radius)) }
measure('100000x Io analytic', lowIo, 'io', warp, true, 'normal', true)
measure('100000x Io forced numerical', lowIo, 'io', warp, false, 'normal', false)
const jupiter = source('jupiter').body
const pair = createOrbitStepper(
  {
    star: { ...system.star, id: jupiter.id, mass: jupiter.mass },
    companions: [],
    bodies: [{ ...jupiter, kind: 'star', parentId: null, orbit: null }, io],
  },
  sphere,
)

function orbit(stepper, initial, rails) {
  const ship = globalThis.structuredClone(initial)
  for (let i = 0; i < 5; i++) {
    stepper.advance(ship, 'io', idle, i * warp, warp, rails, result)
    assert.equal(result.reason, 'normal')
    assert.equal(result.rails, rails)
    assert.equal(result.seconds, warp)
  }
  return ship.position
}

for (const altitude of [100000, 200000, 400000]) {
  const r = io.radius + altitude,
    speed = Math.sqrt(io.mu / r)
  const point = (a) => vector(r * Math.cos(a), r * Math.sin(a))
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    const initial = {
      position: point(angle),
      velocity: vector(-speed * Math.sin(angle), speed * Math.cos(angle)),
    }
    const coast = orbit(sol, initial, true)
    const numeric = orbit(sol, initial, false)
    const jupiterOnly = orbit(pair, initial, false)
    const exact = point(angle + (5 * warp * speed) / r)
    console.log('Io', {
      altitude,
      degrees: 45 * i,
      railsVsFullM: distance(coast, numeric),
      railsVsCircleM: distance(coast, exact),
      jupiterVsFullM: distance(jupiterOnly, numeric),
    })
  }
}
pair.dispose()
sol.dispose()
