import { expect, it } from 'vitest'
import type { Flight, Frame, Journal, Save, Ship } from '../core/contracts'
import { portPose } from '../core/ports'
import { solarSystem } from '../universe'
import { createProgression, createSaveStore, quoteJump } from './index'
import { validateSave } from './validation'

const sol = solarSystem()
const star = { ...sol.star, id: 'cell/-1,0,0/3', name: 'Haven' }
const spectrometer = { finish: 'cobalt', payload: 'spectrometer' } as const
const relay = { finish: 'graphite', payload: 'relay' } as const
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

it('applies the spectrometer to live scan range and speed without changing the survey ledger', () => {
  const p = survey()
  expect(p.act({ type: 'upgrade', item: 'scanner' }, flight()).accepted).toBe(true)
  const edge = { ...flight(moon, 3_000_000), outfit: spectrometer }
  const far = { ...flight(moon, 3_000_001), outfit: spectrometer }
  const scan = { type: 'scan' } as const
  expect(p.act(scan, far).message).toBe('Approach within 3000 km of Moon')
  expect(p.act(scan, { ...edge, outfit: relay }).message).toBe('Approach within 2000 km of Moon')
  for (const next of [far, { ...edge, outfit: relay }]) {
    expect(p.act(scan, edge).accepted).toBe(true)
    p.advance(edge, 0.5)
    expect(p.scanProgress).toBe(0.375)
    p.advance(next, 1)
    expect(p.scanProgress).toBe(0)
    expect(p.journal.data).toBe(2)
  }
  expect(p.act(scan, edge).accepted).toBe(true)
  p.advance(edge, 4 / 3)
  expect(p.journal).toMatchObject({
    upgrades: { scanner: 1 },
    data: 8,
    resources: 2,
    sampled: ['earth'],
  })
  expect(p.act(scan, edge).accepted).toBe(false)
  const collect = { type: 'collect' } as const
  expect(p.act(collect, { ...flight(moon, 500_001), outfit: spectrometer }).accepted).toBe(false)
  expect(p.act(collect, { ...flight(moon, 500_000), outfit: spectrometer }).accepted).toBe(true)
  expect(p.journal.resources).toBe(4)
  expect(createProgression('sol', 42, p.journal).journal.upgrades.scanner).toBe(1)
})

it('refreshes field guidance on a refit even when the target stays selected', () => {
  const p = createProgression('unknown', 7)
  const f = flight(earth, 1_200_000)
  p.advance(f, 0)
  expect(p.journal.objective).toBe('Check scanner range')
  p.advance({ ...f, outfit: spectrometer }, 0)
  expect(p.journal.objective).toBe('Scan your starting world')
  p.advance({ ...f, outfit: { finish: 'vermilion', payload: 'standard' } }, 0)
  expect(p.journal.objective).toBe('Check scanner range')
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

function drive(level: number) {
  const p = createProgression('sol', 42)
  for (const body of sol.bodies.slice(1, 4)) survey(p, flight(source(body.id, sun.frame, 0)))
  for (let i = 0; i < level; i++)
    expect(p.act({ type: 'upgrade', item: 'jump' }, flight()).accepted).toBe(true)
  return p
}

it.each([0, 1, 2, 3])('quotes and commits drive %i at the exact fuel boundary', (level) => {
  const p = drive(level)
  const f = flight()
  const act = () => p.act({ type: 'jump', star }, f)
  const quote = () => quoteJump(star, p.journal, f)
  const before = structuredClone(p.journal)
  if (!level) {
    expect(quote()).toEqual({
      fuelKg: 0,
      availableKg: 500,
      cooldownSeconds: 0,
      afterJumpSeconds: 0,
      blocked: 'Unlock the jump drive first',
    })
    expect(act()).toEqual({ accepted: false, message: quote().blocked })
    expect(p.journal).toEqual(before)
    return
  }
  const fuelKg = 500 / level
  const cooldownSeconds = 60 / level
  const label = ['500', '250', '166.67'][level - 1]
  f.ship.fuel = fuelKg
  const preview = quote()
  expect(preview).toEqual({
    fuelKg,
    availableKg: fuelKg,
    cooldownSeconds: 0,
    afterJumpSeconds: cooldownSeconds,
    blocked: null,
  })
  // Drop the balance by one representable step after preview. Rounded
  // display values still coincide, but the earlier quote grants nothing.
  f.ship.fuel -= 2 ** (Math.floor(Math.log2(fuelKg)) - 52)
  expect(quote().blocked).toBe(`Need ${label} kg of fuel`)
  expect(act()).toEqual({ accepted: false, message: quote().blocked })
  expect(f.ship.fuel).toBeLessThan(preview.availableKg)
  expect(p.journal).toEqual(before)
  f.ship.fuel = fuelKg
  expect(act()).toEqual({
    accepted: true,
    message: `Jump to Haven · ${label} kg`,
    jump: { fuelKg, cooldownSeconds },
  })
  expect(f.ship.fuel).toBe(fuelKg)
  const committed = structuredClone(p.journal)
  expect(committed.visited).toEqual([...before.visited, star.id])
  expect(quote().cooldownSeconds).toBe(cooldownSeconds)
  expect(act()).toEqual({ accepted: false, message: quote().blocked })
  expect(p.journal).toEqual(committed)
  p.advance(f, 0.25)
  expect(quote()).toEqual({
    ...preview,
    cooldownSeconds: cooldownSeconds - 0.25,
    blocked: `Drive cooling · ${cooldownSeconds} s`,
  })
})

it.each([1, 2, 3])('charges the exact relay fare and cooldown on drive %i', (level) => {
  const p = drive(level)
  const action = { type: 'jump', star } as const
  const f = { ...flight(), outfit: relay }
  const stock = quoteJump(star, p.journal, flight())
  expect(quoteJump(star, p.journal, { ...f, outfit: spectrometer })).toEqual(stock)
  const before = structuredClone(p.journal)
  const fuelKg = 400 / level
  const cooldownSeconds = 48 / level
  f.ship.fuel = fuelKg
  const quote = quoteJump(star, p.journal, f)
  expect(quote).toMatchObject({ blocked: null, fuelKg, afterJumpSeconds: cooldownSeconds })
  f.ship.fuel -= 2 ** (Math.floor(Math.log2(fuelKg)) - 52)
  expect(quoteJump(star, p.journal, f).blocked).toMatch(/^Need /)
  expect(p.act(action, f).accepted).toBe(false)
  f.ship.fuel = fuelKg
  expect(p.act(action, { ...f, outfit: spectrometer }).accepted).toBe(false)
  expect(p.journal).toEqual(before)
  expect(p.act(action, f)).toMatchObject({
    accepted: true,
    jump: { fuelKg: quote.fuelKg, cooldownSeconds: quote.afterJumpSeconds },
  })
  // Only the journey charges the tank. A refit cannot shorten an existing cooldown.
  expect(f.ship.fuel).toBe(fuelKg)
  p.advance({ ...f, paused: true }, 60)
  expect(p.journal.cooldown).toBe(cooldownSeconds)
  const restored = createProgression('sol', 42, p.journal)
  restored.advance(flight(), 0.5)
  expect(quoteJump(star, restored.journal, flight())).toMatchObject({
    fuelKg: stock.fuelKg,
    cooldownSeconds: cooldownSeconds - 0.5,
    afterJumpSeconds: stock.afterJumpSeconds,
  })
})

it('refuses station jumps without disturbing a scan and permits an unselected flyby', () => {
  const f = { ...flight(), outfit: relay }
  const action = { type: 'jump', star } as const
  expect(quoteJump(star, createProgression('sol', 42).journal, f).blocked).toMatch(/Unlock/)
  const p = createProgression('sandbox', 42)
  const station = {
    id: 'earth',
    pose: portPose(),
    range: 160,
    ready: false,
    selected: false,
    docked: false,
  } as const
  expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
  p.advance(f, 0.5)
  const before = structuredClone(p.journal)
  for (const state of [{ selected: true }, { docked: true }, { selected: true, docked: true }]) {
    const held = { ...f, station: { ...station, ...state } }
    const { blocked } = quoteJump(star, p.journal, held)
    expect(blocked).toMatch(/station/)
    expect(p.act(action, held)).toEqual({ accepted: false, message: blocked })
    expect(p.scanProgress).toBe(0.5)
    expect(p.journal).toEqual(before)
  }
  expect(quoteJump(star, p.journal, { ...f, station }).blocked).toBeNull()
  expect(p.act(action, { ...f, station }).accepted).toBe(true)
  expect(p.scanProgress).toBe(0)
})

it('keeps the previous remaining cooldown distinct from the upgraded drive interval', () => {
  const p = survey()
  const f = flight()
  survey(p, flight(moon))
  const upgrade = { type: 'upgrade', item: 'jump' } as const
  expect(p.act(upgrade, f).accepted).toBe(true)
  const action = { type: 'jump', star } as const
  expect(p.act(action, f).accepted).toBe(true)
  p.advance(f, 0.125)
  expect(p.act(upgrade, f).accepted).toBe(true)
  const restored = createProgression('sol', 42, p.journal)
  const quote = quoteJump(star, restored.journal, f)
  expect(quote).toEqual({
    fuelKg: 250,
    availableKg: 500,
    cooldownSeconds: 59.875,
    afterJumpSeconds: 30,
    blocked: 'Drive cooling · 60 s',
  })
  expect(restored.act(action, f)).toEqual({ accepted: false, message: quote.blocked })
  expect(restored.journal.cooldown).toBe(59.875)
})

it('leaves scans, visits and flight untouched on cancellation and every unsafe attempt', () => {
  const p = createProgression('sandbox', 7)
  const f = flight()
  p.act({ type: 'scan' }, f)
  p.advance(f, 0.5)
  const state = () => ({ journal: p.journal, stats: p.stats(), scan: p.scanProgress })
  const initial = structuredClone(state())
  const borrowed = structuredClone({ f, star })
  // Cancel preparation by discarding a successful preview without acting.
  expect(quoteJump(star, p.journal, f).blocked).toBeNull()
  function refused(attempt: Flight, destination = star) {
    const snapshot = structuredClone({ attempt, destination })
    const { blocked } = quoteJump(destination, p.journal, attempt)
    expect(blocked).toBeTruthy()
    expect(p.act({ type: 'jump', star: destination }, attempt)).toEqual({
      accepted: false,
      message: blocked,
    })
    expect({ attempt, destination }).toEqual(snapshot)
    expect(state()).toEqual(initial)
  }
  for (const patch of [
    { paused: true },
    { warp: 2 },
    { rails: true },
    { time: NaN },
    { altitude: 0 },
    { altitude: Infinity },
    { density: 1e-12 },
    { density: NaN },
    ...Object.keys(f.controls).map((axis) => ({ controls: { ...f.controls, [axis]: 0.01 } })),
    ...[
      { landed: true },
      { frameId: 'moon' },
      { heat: 1 },
      { heat: -1 },
      { heat: NaN },
      { integrity: 0 },
      { integrity: 2 },
      { integrity: NaN },
      { fuel: Infinity },
      { fuel: NaN },
      { fuel: -1 },
    ].map((ship) => ({ ship: { ...f.ship, ...ship } })),
  ])
    refused({ ...f, ...patch })
  for (const patch of [
    { id: 'sun' },
    { id: 'earth' },
    { id: 'local/fake' },
    { name: '' },
    { mass: NaN },
    { extra: true },
    { position: vector(Infinity) },
  ])
    refused(f, { ...star, ...patch })
  expect({ f, star }).toEqual(borrowed)
  expect(p.scanProgress).toBe(0.5)
  expect(p.act({ type: 'jump', star }, f).accepted).toBe(true)
  expect(p.scanProgress).toBe(0)
})

it('refuses a new destination that would overflow the v1 visit list', () => {
  const visited = Array.from({ length: 65_536 }, (_, i) => 'hyg/' + (i + 1))
  const p = createProgression('sandbox', 7, { ...createProgression('sandbox', 7).journal, visited })
  const f = flight()
  expect(quoteJump(star, p.journal, f).blocked).toMatch(/full/)
  expect(p.act({ type: 'jump', star }, f).accepted).toBe(false)
  expect(p.journal.cooldown).toBe(0)
  expect(p.journal.visited.length).toBe(65_536)
  const repeat = { ...star, id: 'hyg/1' }
  expect(quoteJump(repeat, p.journal, f).blocked).toBeNull()
  expect(p.act({ type: 'jump', star: repeat }, f).accepted).toBe(true)
  expect(p.journal.visited.length).toBe(65_536)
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
