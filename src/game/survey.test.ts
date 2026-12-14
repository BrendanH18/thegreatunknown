import { expect, it } from 'vitest'
import type { Flight, Frame, Journal, Save, Ship } from '../core/contracts'
import { solarSystem } from '../universe'
import { createProgression, createSaveStore } from './index'
import { validateSave } from './validation'

const sol = solarSystem()
const star = { ...sol.star, id: 'cell/-1,0,0/3', name: 'Haven' }
const vector = (x = 0) => ({ x, y: 0, z: 0 })
function source(id: string, parent: Frame | null, x: number) {
  const body = sol.bodies.find((b) => b.id === id)!
  return { body, frame: { id, parent, position: vector(x), velocity: vector() }, soi: Infinity }
}
const sun = source('sun', null, 1e21)
const earth = source('earth', sun.frame, 1.5e11)
const moon = source('moon', earth.frame, 384400000)

function flight(primary = earth, altitude = 400000) {
  const ship: Ship = {
    position: vector(primary.body.radius + altitude),
    velocity: vector(),
    frameId: primary.body.id,
    attitude: { ...vector(), w: 1 },
    angularVelocity: vector(),
    hold: 'manual',
    dryMass: 1000,
    fuel: 500,
    heat: 0,
    integrity: 1,
    deltaV: 2000,
    landed: false,
  }
  return {
    time: 10,
    warp: 1,
    paused: false,
    rails: false,
    ship,
    primary,
    target: primary,
    controls: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
    sources: [sun, earth, moon],
    altitude,
    density: 0,
    nodes: [],
    trajectory: null,
    orbit: { periapsis: 1, apoapsis: null, period: null, eccentricity: 1, energy: 0 },
  } satisfies Flight
}

function survey(p = createProgression('sol', 42), f = flight()) {
  expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
  p.advance(f, 4)
  expect(p.act({ type: 'collect' }, f).accepted).toBe(true)
  return p
}

it('surveys Earth from 400 km, records facts and permits one orbital sample', () => {
  const f = flight()
  const p = createProgression('sol', 42)
  expect(p.journal.objective).toBe('Scan Earth')
  expect(p.act({ type: 'collect' }, f).accepted).toBe(false)
  expect(p.act({ type: 'scan' }, f).message).toContain('Earth')
  p.advance({ ...f, warp: 100000 }, 2)
  expect(p.scanProgress).toBe(0.5)
  p.advance(f, 2)
  expect(p.journal.discoveries).toEqual([{ bodyId: 'earth', name: 'Earth', time: 10, first: true }])
  expect(p.journal.objective).toBe('Collect Earth dust')
  expect(p.act({ type: 'collect' }, flight(earth, 500001)).accepted).toBe(false)
  expect(p.act({ type: 'collect' }, f).message).toContain('water oceans')
  expect(p.journal.objective).toContain('Moon')
  const saved = structuredClone(p.journal)
  const restored = createProgression('sol', 42, saved)
  Object.assign(saved.discoveries[0]!, { name: 'Forgery' })
  Object.assign(saved.upgrades, { scanner: 3 })
  for (const type of ['scan', 'collect'] as const)
    expect(restored.act({ type }, f).accepted).toBe(false)
  expect(restored.journal).toEqual(p.journal)
})

it('cancels partial scans without rewards or stale progress', () => {
  const f = flight()
  const p = createProgression('unknown', 0)
  for (const next of [
    { ...f, paused: true },
    { ...f, target: null },
    { ...f, target: moon },
    flight(earth, 1000001),
    f,
  ]) {
    p.act({ type: 'scan' }, f)
    p.advance(f, 1)
    if (next === f) p.act({ type: 'scan' }, f)
    p.advance(next, 10)
    expect(p.scanProgress).toBe(0)
    expect(p.journal.data).toBe(0)
  }
})

it('extends range across frames, speeds up scans and enforces normalized unique names', () => {
  const p = survey()
  const f = flight()
  f.target = moon
  f.ship.position.x = moon.frame.position.x - moon.body.radius - 1500000
  expect(p.act({ type: 'scan' }, f).accepted).toBe(false)
  expect(p.act({ type: 'upgrade', item: 'scanner' }, f).accepted).toBe(true)
  expect(p.act({ type: 'upgrade', item: 'scanner' }, f).accepted).toBe(false)
  expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
  p.advance(f, 2)
  expect(p.journal.discoveries).toHaveLength(2)
  expect(p.journal.visited).toEqual(['earth'])
  const rename = (id: string, name: string) => p.act({ type: 'rename', id, name }, f).accepted
  expect(rename('moon', 'Cafe\u0301')).toBe(true)
  expect(rename('earth', 'CAFÉ')).toBe(false)
  expect(rename('moon', '<script>')).toBe(false)
  expect(p.journal.discoveries[1]).toMatchObject({ bodyId: 'moon', name: 'Café' })
})

it('unlocks every level from finite Sol rewards and can reload the ledger', () => {
  const p = createProgression('sol', 42)
  for (const b of sol.bodies.slice(1, 13)) survey(p, flight(source(b.id, sun.frame, 0)))
  for (const item of ['engine', 'scanner', 'shield', 'jump'] as const) {
    for (let i = 1; i <= 4; i++)
      expect(p.act({ type: 'upgrade', item }, flight()).accepted).toBe(i <= 3)
  }
  expect(createProgression('sol', 42, p.journal).journal.resources).toBe(0)
})

it('preflights jumps, pays only via the root and counts unpaused real ticks', () => {
  const f = flight()
  const p = survey()
  const jump = { type: 'jump', star } as const
  expect(p.act(jump, f).accepted).toBe(false)
  p.act({ type: 'upgrade', item: 'jump' }, f)
  expect(p.act({ ...jump, star: sol.star }, f).accepted).toBe(false)
  expect(p.act({ ...jump, star: { ...star, mass: NaN } }, f).accepted).toBe(false)
  expect(p.act(jump, { ...f, paused: true }).accepted).toBe(false)
  expect(p.act(jump, { ...f, ship: { ...f.ship, fuel: 499 } }).accepted).toBe(false)
  expect(p.journal.cooldown).toBe(0)
  const before = structuredClone(f)
  expect(p.act(jump, f)).toMatchObject({
    accepted: true,
    jump: { fuelKg: 500, cooldownSeconds: 60 },
  })
  expect(f).toEqual(before)
  expect(p.journal.visited).toContain(star.id)
  p.advance({ ...f, paused: true }, 60)
  expect(p.journal.cooldown).toBe(60)
  f.warp = 100000
  for (let i = 0; i < 3599; i++) p.advance(f, 1 / 60)
  expect(p.act(jump, flight()).accepted).toBe(false)
  p.advance(f, 1 / 60)
  expect(p.journal.cooldown).toBe(0)
  const sandbox = createProgression('sandbox', 0)
  sandbox.act({ type: 'scan' }, flight())
  sandbox.advance(f, 0.5)
  expect(sandbox.scanProgress).toBe(0.5)
  expect(sandbox.act(jump, flight())).toMatchObject({
    jump: { fuelKg: 500 / 3, cooldownSeconds: 20 },
  })
  expect(sandbox.scanProgress).toBe(0)
})

function save(): Save {
  return {
    version: 1,
    generatorVersion: 1,
    time: 20,
    system: sol.star,
    ship: flight().ship,
    journal: survey().journal,
    targetId: 'earth',
    nodes: [{ time: 30, prograde: 10, normal: 0, radial: 0 }],
  }
}

it('rejects invalid versions, nested state and inconsistent journals before touching storage', async () => {
  const s = save()
  validateSave(s)
  const n = s.nodes[0]!
  const j = s.journal
  for (const patch of [
    { version: 2 },
    { generatorVersion: 0 },
    { time: 9 },
    { targetId: 'local/earth/0' },
    { system: { ...s.system, position: vector(Infinity) } },
    { nodes: [n, n] },
    { nodes: [n, { ...n, time: 25 }] },
    { nodes: [{ ...n, normal: NaN }] },
    ...[{ fuel: -1 }, { integrity: 2 }, { attitude: vector() }, { velocity: vector(NaN) }].map(
      (p) => ({ ship: { ...s.ship, ...p } }),
    ),
  ])
    expect(() => validateSave({ ...s, ...patch } as Save)).toThrow()
  for (const patch of [
    { data: 100 },
    { resources: -1 },
    { sampled: ['sun'] },
    { sampled: ['earth', 'earth'] },
    { discoveries: [...j.discoveries, ...j.discoveries] },
    { seed: 43 },
    { cooldown: 1 },
    { upgrades: { ...j.upgrades, jump: 4 } },
    { visited: [''] },
    { mode: 'sandbox' },
  ])
    expect(() => createProgression('sol', 42, { ...j, ...patch } as Journal)).toThrow()
  const store = createSaveStore()
  await expect(store.save({ ...s, time: NaN })).rejects.toThrow(/Invalid/)
  await expect(store.load()).rejects.toThrow(/indexedDB/)
  store.dispose()
  await expect(store.load()).rejects.toThrow(/closed/)
})
