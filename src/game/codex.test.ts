import { expect, it } from 'vitest'
import type { Flight, Journal } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { createProgression, indexRecords } from './index'

const sol = solarSystem()
const earth = sol.bodies.find((body) => body.id === 'earth')!
const moon = sol.bodies.find((body) => body.id === 'moon')!
const vector = (x = 0, y = 0) => ({ x, y, z: 0 })

function orbit(body = earth, time = 0) {
  const frame = { id: body.id, parent: null, position: vector(), velocity: vector() }
  const primary = { body, frame, soi: Infinity }
  const altitude = 400_000
  const r = body.radius + altitude
  const speed = Math.sqrt(body.mu / r)
  return {
    time,
    warp: 1,
    paused: false,
    rails: false,
    primary,
    target: primary,
    sources: [primary],
    ship: createShip(body.id, { position: vector(r), velocity: vector(0, speed) }),
    controls: { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 },
    orbit: {
      periapsis: r,
      apoapsis: r,
      energy: -body.mu / (2 * r),
      period: (2 * Math.PI * r) / speed,
      eccentricity: 0,
    },
    altitude,
    density: 0,
    trajectory: null,
    nodes: [],
  } satisfies Flight
}

function journal(...ids: string[]): Journal {
  return {
    ...createProgression('unknown', 42).journal,
    discoveries: ids.map((bodyId, i) => ({ bodyId, time: i, first: true, name: 'World ' + i })),
    data: ids.length * 4,
  }
}

it('preserves all 33 Sol models, first survey times, signed spins and one reward per ID', () => {
  const p = createProgression('sol', 42)
  expect(sol.bodies).toHaveLength(33)
  for (const [i, body] of sol.bodies.entries()) {
    const f = orbit(body, i - 16)
    expect(p.act({ type: 'scan' }, f).accepted).toBe(true)
    p.advance(f, 4)
    expect(p.act({ type: 'collect' }, f).accepted).toBe(true)
    p.advance(f, 1)
    for (const type of ['scan', 'collect'] as const) expect(p.act({ type }, f).accepted).toBe(false)
  }
  const before = structuredClone(p.journal)
  const records = indexRecords(p.journal)
  const ids = sol.bodies.map((body) => body.id)
  expect(records).toMatchObject({ discoveredIds: ids, visitedIds: ids, data: 134, resources: 66 })
  for (const [i, body] of sol.bodies.entries()) {
    const discovery = records.entry(body.id, { body, star: sol.star })!.discovery!
    expect(discovery).toMatchObject({
      first: true,
      timeTdbSeconds: i - 16,
      name: body.name,
      dataAward: body === moon ? 6 : 4,
      sampled: true,
      body: {
        source: 'simulation model',
        radiusM: body.radius,
        muM3PerS2: body.mu,
        spinRadPerS: body.spinRate,
        composition: body.composition,
        estimated: { massKg: body.mass, temperatureK: body.temperature },
        atmosphere: body.atmosphere
          ? { pressurePa: body.atmosphere.pressure, composition: body.atmosphere.composition }
          : null,
      },
    })
    if (body.id === 'sun') expect(discovery.star?.catalogue.source).toBe('Sol reference')
    else expect(discovery.star).toBeNull()
  }
  const surface = records.entry('earth', { body: earth })!.discovery!.body!.atMeanRadius
  expect(surface.gravityMPerS2).toBeCloseTo(9.82, 2)
  expect(surface.escapeSpeedMPerS).toBeCloseTo(11186, -1)
  expect(p.journal).toEqual(before)
})

it('reveals no facts from visits, targets or partial scans and only reports live landings', () => {
  const p = createProgression('sol', 42)
  const flight = orbit()
  p.act({ type: 'scan' }, flight)
  p.advance(flight, 2)
  const records = indexRecords(p.journal)
  expect(records.discoveredIds).toEqual([])
  expect(records.entry('moon', { body: moon, flight })).toBeNull()
  expect(records.proposedName('earth', 'Home')).toBeNull()
  expect(records.entry('earth', { body: earth, flight })).toEqual({
    id: 'earth',
    recordedVisit: true,
    landedNow: false,
    discovery: null,
  })
  flight.ship.landed = true
  expect(records.entry('earth', { flight })?.landedNow).toBe(true)
  expect(records.entry('earth', { flight: { ...flight, time: NaN } })?.landedNow).toBeNull()
  expect(records.entry('earth')?.landedNow).toBeNull()
  expect(records.entry('earth', { flight: orbit(moon) })?.landedNow).toBeNull()
  flight.ship.frameId = 'moon'
  expect(records.entry('earth', { flight })?.landedNow).toBeNull()
  const survey = indexRecords(journal('earth')).entry('earth')
  expect(survey).toMatchObject({
    recordedVisit: false,
    landedNow: null,
    discovery: { sampled: false },
  })
})

it('resolves only full surveyed IDs, retaining aliases when a catalogue entry is unavailable', () => {
  const id = 'hyg/123'
  const star = { ...sol.star, id, name: 'Double', spectralClass: 'M3V?', position: vector(-4e16) }
  const records = indexRecords(journal(id, 'hyg/1234', 'gen/1/-1,22,3/2'))
  expect(records.entry('hyg/1234', { star, body: earth })?.discovery).toMatchObject({
    name: 'World 1',
    body: null,
    star: null,
  })
  expect(records.entry(id)?.discovery?.star).toBeNull()
  const view = records.entry(id, { star })!.discovery!.star!
  expect(view).toEqual({
    label: 'Double',
    catalogue: {
      source: 'HYG observations',
      spectralClass: 'M3V?',
      absoluteMagnitude: star.absoluteMagnitude,
      positionM: star.position,
    },
    estimated: { massKg: star.mass, temperatureK: star.temperature },
  })
  star.position.x = 0
  expect(view.catalogue.positionM?.x).toBe(-4e16)
  const unknown = { ...star, spectralClass: 'Unknown' }
  expect(records.entry(id, { star: unknown })?.discovery?.star?.catalogue.spectralClass).toBeNull()
  const bad = { ...star, name: '<b>', spectralClass: 'M\u202e3V', position: vector(NaN) }
  expect(records.entry(id, { star: bad })?.discovery?.star).toMatchObject({
    label: null,
    catalogue: { spectralClass: null, positionM: null },
  })
  const bh = {
    ...star,
    id: 'gen/1/-1,22,3/2',
    spectralClass: 'BH',
    temperature: 0,
    absoluteMagnitude: 99,
  }
  expect(records.entry(bh.id, { star: bh })?.discovery?.star).toMatchObject({
    catalogue: { source: 'generated', absoluteMagnitude: null },
    estimated: { temperatureK: null },
  })
})

it('rejects corrupt journals and omits unsafe catalogue strings and unavailable numbers', () => {
  const j = journal('earth')
  const records = indexRecords({ ...j, objective: '<img>' })
  expect(records.objective).not.toContain('<img>')
  for (const name of ['<img>', 'A\u202eB', '\ud800', 'a\nb', 'a'.repeat(513)]) {
    expect(() => indexRecords({ ...j, discoveries: [{ ...j.discoveries[0]!, name }] })).toThrow()
    const body = {
      ...earth,
      name,
      composition: name,
      radius: 0,
      mass: Infinity,
      mu: NaN,
      spinRate: -Infinity,
      atmosphere: { ...earth.atmosphere!, composition: name, pressure: -1 },
    }
    expect(records.entry('earth', { body })?.discovery?.body).toMatchObject({
      label: null,
      composition: null,
      radiusM: null,
      muM3PerS2: null,
      spinRadPerS: null,
      estimated: { massKg: null },
      atMeanRadius: { gravityMPerS2: null, escapeSpeedMPerS: null },
      atmosphere: { composition: null, pressurePa: null },
    })
  }
  expect(() => indexRecords({ ...j, visited: ['__proto__'] })).toThrow()
  expect(() => indexRecords({ ...j, data: 99 })).toThrow()
  expect(() => indexRecords(journal('earth', 'earth'))).toThrow()
})

it('previews NFC, uniqueness and length exactly like rename and detaches from borrowed records', () => {
  const j = journal('earth', 'mars')
  const records = indexRecords(j)
  const flight = orbit()
  for (const name of [
    "  Cafe\u0301 地球's  ",
    'WORLD 0',
    'world 1',
    '𐐀'.repeat(48),
    '𐐀'.repeat(49),
    '',
    '<b>',
    'A\u0000B',
  ]) {
    const p = createProgression('unknown', j.seed, j)
    const accepted = p.act({ type: 'rename', id: 'earth', name }, flight).accepted
    expect(records.proposedName('earth', name)).toBe(
      accepted ? p.journal.discoveries[0]!.name : null,
    )
  }
  Object.assign(j.discoveries[0]!, { name: '<script>' })
  expect(records.entry('earth')?.discovery?.name).toBe('World 0')
})

it('separates data from resource shortfalls without spending either balance', () => {
  const f = orbit()
  const p = createProgression('unknown', 42)
  p.act({ type: 'scan' }, f)
  p.advance(f, 4)
  const before = indexRecords(p.journal)
  expect(before.upgrades.find((u) => u.item === 'jump')?.next).toEqual({
    level: 1,
    cost: { data: 2, resources: 1 },
    missing: { data: 0, resources: 1 },
    affordable: false,
  })
  expect(p.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(false)
  expect([p.journal.data, p.journal.resources]).toEqual([4, 0])
  expect(p.act({ type: 'upgrade', item: 'scanner' }, f).accepted).toBe(true)
  const after = indexRecords(p.journal)
  expect(after.upgrades.find((u) => u.item === 'scanner')?.next).toEqual({
    level: 2,
    cost: { data: 4, resources: 0 },
    missing: { data: 2, resources: 0 },
    affordable: false,
  })
  expect(before.data).toBe(4)
  expect(p.journal.data).toBe(2)
})

it.each(['sol', 'unknown'] as const)('limits the one-time drive trade in %s', (mode) => {
  const game = createProgression(mode, 42)
  const first = orbit()
  game.act({ type: 'scan' }, first)
  game.advance(first, 4)
  game.act({ type: 'collect' }, first)
  game.act({ type: 'upgrade', item: 'shield' }, first)
  const trade = { type: 'upgrade', item: 'jump', tradeIn: 'shield' } as const
  expect(indexRecords(game.journal).driveTrade?.item).toBe('shield')
  const second = orbit(moon, 5)
  game.act({ type: 'scan' }, second)
  game.advance(second, 4)
  const before = structuredClone(game.journal)
  expect(indexRecords(before).driveTrade).toBeNull()
  expect(game.act(trade, first).accepted).toBe(false)
  expect(game.journal).toEqual(before)
})

it.each(['engine', 'shield'] as const)(
  'trades a blocking first %s purchase at Venus once',
  (item) => {
    const game = createProgression('sol', 1)
    const f = orbit(sol.bodies.find((body) => body.id === 'venus')!)
    game.act({ type: 'scan' }, f)
    game.advance(f, 4)
    game.act({ type: 'collect' }, f)
    expect(game.act({ type: 'upgrade', item }, f).accepted).toBe(true)
    expect(game.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(false)
    const trade = { type: 'upgrade', item: 'jump', tradeIn: item } as const
    expect(game.act(trade, f).accepted).toBe(true)
    expect(game.journal).toMatchObject({
      data: 2,
      resources: 1,
      upgrades: { jump: 1, [item]: 0 },
    })
    expect(game.act(trade, f).accepted).toBe(false)
    expect(indexRecords(game.journal).driveTrade).toBeNull()
  },
)

it.each(['sol', 'unknown', 'sandbox'] as const)(
  'quotes actual purchases and caps in %s',
  (mode) => {
    const p = createProgression(mode, 42)
    const f = orbit()
    const opening = indexRecords(p.journal)
    const base = { engine: [3, 1], scanner: [2, 0], shield: [1, 2], jump: [2, 1] } as const
    const kinds = Object.keys(base)
    expect(opening.upgrades.map((u) => u.item)).toEqual(kinds)
    expect([opening.data, opening.resources]).toEqual([0, 0])
    expect(opening.objective).toBe(p.journal.objective)
    for (const { item, level, next } of opening.upgrades) {
      expect(level).toBe(mode === 'sandbox' ? 3 : 0)
      if (mode === 'sandbox') expect(next).toBeNull()
      else expect(next).toMatchObject({ affordable: false, missing: next!.cost })
      expect(p.act({ type: 'upgrade', item }, f).accepted).toBe(false)
      expect([p.journal.data, p.journal.resources]).toEqual([0, 0])
    }
    for (const body of sol.bodies.slice(0, 12)) {
      const local = orbit(body)
      p.act({ type: 'scan' }, local)
      p.advance(local, 4)
      p.act({ type: 'collect' }, local)
    }
    for (const { item } of opening.upgrades) {
      for (let level = 1; level <= 3 && mode !== 'sandbox'; level++) {
        const before = indexRecords(p.journal)
        const next = before.upgrades.find((u) => u.item === item)!.next!
        const [data, resources] = base[item]
        expect(next.cost).toEqual({ data: data * level, resources: resources * level })
        expect(next).toMatchObject({ level, affordable: true, missing: { resources: 0, data: 0 } })
        expect(p.act({ type: 'upgrade', item }, f).accepted).toBe(true)
        expect(before.data - p.journal.data).toBe(next.cost.data)
        expect(before.resources - p.journal.resources).toBe(next.cost.resources)
      }
      const capped = structuredClone(p.journal)
      expect(p.act({ type: 'upgrade', item }, f).accepted).toBe(false)
      expect(p.journal).toStrictEqual(capped)
    }
    expect(indexRecords(p.journal).upgrades).toEqual(
      kinds.map((item) => ({ item, level: 3, next: null })),
    )
  },
)
