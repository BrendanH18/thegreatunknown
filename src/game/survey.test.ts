import { expect, it, vi } from 'vitest'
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
    expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
    p.advance(f, 1)
    expect(p.scanProgress).toBe(0.25)
    if (next === f) p.act({ type: 'scan' }, f)
    p.advance(next, 10)
    expect(p.scanProgress).toBe(0)
    expect(p.journal.data).toBe(0)
  }
})

it('uses fresh committed readings without paying for a discovery or dust twice', () => {
  const scan = { type: 'scan' } as const
  const collect = { type: 'collect' } as const
  const finishReading = vi.fn((f: Flight) => 'Reading at ' + f.time)
  const requestReading = vi.fn((f: Flight) =>
    f.target?.body.id === 'earth' && finishReading.mock.calls.length < 2 ? '' : null,
  )
  const p = createProgression('sol', 42, undefined, { requestReading, finishReading })
  const f = { ...flight(), time: -100 }
  expect(p.act(scan, f).accepted).toBe(true)
  p.advance(f, 4)
  expect(requestReading).not.toHaveBeenCalled()
  expect(finishReading).not.toHaveBeenCalled()
  p.act({ type: 'rename', id: 'earth', name: 'Blue' }, f)
  const discovered = structuredClone(p.journal)
  expect(p.act(scan, f).message).toContain('Blue · orbital reading')
  expect(p.stats()).toMatchObject({ scanning: 'earth', reading: true })
  p.advance({ ...f, time: -60 }, 0)
  expect(p.scanProgress).toBe(0)
  expect(p.act(collect, f).accepted).toBe(false)
  p.advance({ ...f, time: -59 }, 3.99)
  expect(finishReading).not.toHaveBeenCalled()
  const final = { ...flight(earth, 401_000), time: -58 }
  p.advance(final, 0.01)
  expect(finishReading).toHaveBeenCalledExactlyOnceWith(final)
  expect(p.readingFeedback).toBe('Reading at -58')
  expect(p.journal).toEqual(discovered)
  expect(p.stats()).toMatchObject({ scanning: '', reading: false, progress: 0 })
  p.advance(final, 10)
  expect(p.readingFeedback).toBeUndefined()
  expect(finishReading).toHaveBeenCalledTimes(1)
  expect(p.act(collect, final).accepted).toBe(true)
  const sampled = structuredClone(p.journal)
  expect(p.act(scan, final).accepted).toBe(true)
  p.advance({ ...final, time: -10 }, 4)
  expect(finishReading).toHaveBeenCalledTimes(2)
  expect(p.act(scan, final)).toMatchObject({
    accepted: false,
    message: expect.stringMatching(/already surveyed/),
  })
  expect(p.act(collect, final).accepted).toBe(false)
  expect(p.journal).toEqual(sampled)
  expect(p.journal).toMatchObject({ data: 4, resources: 2, sampled: ['earth'] })
})

it('retires repeat scans on interruptions and never converts them into discoveries', () => {
  const f = flight()
  const scan = { type: 'scan' } as const
  let requested = true
  const finishReading = vi.fn(() => 'Recorded')
  const p = createProgression('sol', 42, survey().journal, {
    requestReading: (flight) => (!requested ? null : flight.warp !== 1 ? 'Return to 1×' : ''),
    finishReading,
  })
  const warped = { ...f, warp: 10 }
  expect(p.act(scan, warped)).toEqual({ accepted: false, message: 'Return to 1×' })
  for (const interrupt of [
    () => p.advance({ ...f, paused: true }, 10),
    () => p.act({ type: 'pause' }, f),
    () => p.act({ type: 'target', id: 'moon' }, f),
    () => p.advance({ ...f, target: null }, 10),
    () => p.advance({ ...f, target: moon }, 10),
    () => p.advance({ ...f, time: NaN }, 10),
    () => p.advance(flight(earth, 1_000_001), 10),
    () => p.act(scan, f),
    () => {
      p.advance(warped, 10)
      expect(p.readingFeedback).toBe('Return to 1×')
    },
    () => {
      requested = false
      p.advance(f, 10)
      requested = true
    },
    () => p.dispose(),
  ]) {
    expect(p.act(scan, f).accepted).toBe(true)
    p.advance(f, 1)
    expect(p.scanProgress).toBe(0.25)
    interrupt()
    expect(p.scanProgress).toBe(0)
    p.advance(f, 10)
    expect(p.readingFeedback).toBeUndefined()
    expect(finishReading).not.toHaveBeenCalled()
    expect(p.journal).toMatchObject({ data: 4, resources: 2, sampled: ['earth'] })
    expect(p.journal.discoveries).toHaveLength(1)
  }
  expect(p.act(scan, f).accepted).toBe(false)
})

it('uses the equipped scanner and rank for repeats across restore and jump boundaries', () => {
  const scan = { type: 'scan' } as const
  const jump = { type: 'jump', star } as const
  const finishReading = vi.fn(() => 'Coast farther before the next reading')
  const scans = { requestReading: () => '', finishReading }
  const saved = survey()
  for (const item of ['scanner', 'jump'] as const)
    expect(saved.act({ type: 'upgrade', item }, flight()).accepted).toBe(true)
  const p = createProgression('sol', 42, saved.journal, scans)
  const edge = { ...flight(earth, 3_450_000), outfit: spectrometer, merit: 5 }
  const far = { ...flight(earth, 3_450_001), outfit: spectrometer, merit: 5 }
  expect(p.act(scan, far).message).toBe('Approach within 3450 km of Earth')
  for (const next of [far, { ...edge, merit: 0 }, { ...edge, outfit: relay }]) {
    expect(p.act(scan, edge).accepted).toBe(true)
    p.advance(edge, 0.5)
    expect(p.scanProgress).toBe(3.45 / 8)
    p.advance(next, 5)
    expect(p.scanProgress).toBe(0)
  }
  expect(p.act(scan, edge).accepted).toBe(true)
  p.advance(edge, 4 / 3.45)
  expect(p.readingFeedback).toBe('Coast farther before the next reading')
  expect(p.scanProgress).toBe(0)
  expect(p.act(scan, edge).accepted).toBe(true)
  p.advance(edge, 0.5)
  const restored = createProgression('sol', 42, p.journal, scans)
  restored.advance(edge, 5)
  expect(restored.scanProgress).toBe(0)
  expect(restored.readingFeedback).toBeUndefined()
  expect(p.act(jump, { ...edge, warp: 2 }).accepted).toBe(false)
  expect(p.scanProgress).toBe(3.45 / 8)
  expect(p.act(jump, edge).accepted).toBe(true)
  p.advance(edge, 5)
  expect(finishReading).toHaveBeenCalledTimes(1)
  expect(p.journal.discoveries).toEqual(saved.journal.discoveries)
  expect(p.journal.upgrades).toEqual(saved.journal.upgrades)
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
    blocked: `Drive cooling · Return to flight for ${cooldownSeconds} s unpaused`,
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

it.each([
  [1, 1, 400, 48],
  [2, 2, 200, 24],
  [5, 1, 360, 43.2],
  [10, 2, 180, 21.6],
  [17, 3, 120, 14.4],
  [18, 1, 320, 38.4],
  [29, 2, 160, 19.2],
  [30, 3, 320 / 3, 12.8],
])(
  'combines %i merit with a relay and drive %i exactly once',
  (merit, level, fuelKg, cooldownSeconds) => {
    const p = drive(level)
    const f = { ...flight(), merit, outfit: relay }
    const action = { type: 'jump', star } as const
    f.ship.fuel = fuelKg
    const quote = quoteJump(star, p.journal, f)
    expect(quote).toMatchObject({ fuelKg, afterJumpSeconds: cooldownSeconds, blocked: null })
    const before = structuredClone(p.journal)
    f.ship.fuel -= 2 ** (Math.floor(Math.log2(fuelKg)) - 52)
    expect(quoteJump(star, p.journal, f).blocked).toMatch(/^Need /)
    expect(p.act(action, f).accepted).toBe(false)
    f.ship.fuel = fuelKg
    expect(p.act(action, { ...f, outfit: spectrometer }).accepted).toBe(false)
    if (merit >= 5) expect(p.act(action, { ...f, merit: 0 }).accepted).toBe(false)
    expect(p.journal).toEqual(before)
    expect(p.act(action, f)).toMatchObject({
      accepted: true,
      jump: { fuelKg: quote.fuelKg, cooldownSeconds: quote.afterJumpSeconds },
    })
    expect(f.ship.fuel).toBe(fuelKg)
    const restored = createProgression('sol', 42, p.journal)
    restored.advance({ ...f, merit: 30, paused: true }, 60)
    expect(restored.journal.cooldown).toBe(cooldownSeconds)
    expect(restored.journal.upgrades).toEqual(before.upgrades)
    expect(quoteJump(star, restored.journal, flight())).toMatchObject({
      fuelKg: 500 / level,
      afterJumpSeconds: 60 / level,
      cooldownSeconds,
    })
  },
)

it('keeps the drive locked even at top rank with a relay', () => {
  const p = createProgression('unknown', 7)
  const f = { ...flight(), merit: 30, outfit: relay }
  expect(quoteJump(star, p.journal, f)).toMatchObject({
    fuelKg: 0,
    afterJumpSeconds: 0,
    blocked: 'Unlock the jump drive first · Flights → Upgrades',
  })
  expect(p.act({ type: 'jump', star }, f).accepted).toBe(false)
  expect(p.journal.upgrades.jump).toBe(0)
  expect(p.journal.cooldown).toBe(0)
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
    blocked: 'Drive cooling · Return to flight for 60 s unpaused',
  })
  expect(restored.act(action, f)).toEqual({ accepted: false, message: quote.blocked })
  expect(restored.journal.cooldown).toBe(59.875)
})

it('identifies the action needed for each unsafe departure', () => {
  const { journal } = createProgression('sandbox', 7)
  const f = flight()
  const refusal = (patch: Partial<Flight>) => quoteJump(star, journal, { ...f, ...patch }).blocked
  expect(refusal({ paused: true })).toMatch(/Resume flight/)
  expect(refusal({ warp: 2 })).toMatch(/Reduce time warp to 1×/)
  expect(refusal({ rails: true })).toMatch(/Coast briefly at 1×/)
  expect(refusal({ ship: { ...f.ship, landed: true } })).toMatch(/Take off/)
  expect(refusal({ density: 0.01 })).toMatch(/Leave the atmosphere/)
  expect(refusal({ altitude: 0 })).toMatch(/Climb clear/)
  expect(refusal({ ship: { ...f.ship, heat: 1 } })).toMatch(/cool/)
  expect(refusal({ ship: { ...f.ship, integrity: 0 } })).toMatch(/Hull.*Load/)
  expect(refusal({ ship: { ...f.ship, frameId: 'moon' } })).toMatch(/change of primary/)
  expect(refusal({ controls: { ...f.controls, throttle: 1 } })).toMatch(/Cut thrust/)
  expect(refusal({ controls: { ...f.controls, yaw: 0.5 } })).toMatch(/Release.*controls/)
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
