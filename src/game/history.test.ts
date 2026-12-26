import { expect, it, vi } from 'vitest'
import type { Mode, Save } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { indexRecords } from './codex'
import { complete } from './guide'
import { advanceHistory, readHistory } from './history'
import { createProgression } from './index'

const sol = solarSystem()
const other = 'hyg/1234'
const planet = other + '/disk/p1'
const signal = new AbortController().signal
const authority = {
  mode: 'sol' as Mode,
  seed: 3,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id: string) => (id === 'sun' ? sol.star : null),
  bodies: async (ids: readonly string[]) =>
    ids.map((id) => {
      const systemId = id === other || id === planet ? other : 'sun'
      if (systemId === 'sun' && !sol.bodies.some((b) => b.id === id)) return null
      return { id, systemId, landable: ['earth', 'moon', planet].includes(id) }
    }),
}

function save() {
  return {
    version: 1,
    generatorVersion: 1,
    system: structuredClone(sol.star),
    ship: createShip('earth', {
      position: { x: 6800000, y: -0, z: 0 },
      velocity: { x: 0, y: 7600, z: 0 },
    }),
    time: 0,
    targetId: 'moon',
    nodes: [{ time: 1000, prograde: 3, normal: 0, radial: -1 }],
    journal: {
      ...createProgression('sol', 3).journal,
      visited: ['earth', 'moon'],
      discoveries: [
        { bodyId: 'earth', time: -10, name: 'Café', first: true },
        { bodyId: 'moon', time: -2, name: 'Luna', first: true },
      ],
      sampled: ['earth', 'moon'],
      data: 8,
      resources: 3,
      upgrades: { engine: 0, scanner: 0, shield: 0, jump: 1 },
      objective: complete,
    },
  } satisfies Save
}

type Event = Parameters<typeof advanceHistory>[2][number]
function event(
  sequence: number,
  time: number,
  kind: Event['kind'],
  bodyId: string,
  systemId = 'sun',
) {
  return { sequence, time, kind, systemId, bodyId }
}

function trip() {
  const snapshot = save()
  snapshot.time = 500
  const j = snapshot.journal
  j.visited.push(other, planet, 'sun')
  j.discoveries.push({ bodyId: planet, time: 90, first: true, name: 'Haven' })
  j.data += 4
  const events = [
    event(1, 1, 'arrival', other, other),
    event(2, 80, 'primary', planet, other),
    event(3, 90, 'discovery', planet, other),
    event(4, 90, 'landing', planet, other),
    event(5, 100, 'arrival', 'sun'),
    event(6, 250, 'arrival', other, other),
    event(7, 400, 'arrival', 'sun'),
  ]
  const prefix = {
    source: 'v1' as const,
    time: 0,
    systemId: 'sun',
    landedOn: null,
    visits: 2,
    discoveries: 2,
    completed: true,
  }
  return { version: 2 as const, snapshot, prefix, events }
}

it('keeps every v1 field, with unknown arrivals, touchdown history and return epoch', async () => {
  const input = save()
  input.ship.landed = true
  const original = structuredClone(input)
  const pending = readHistory(input, authority, signal)
  input.journal.discoveries[0]!.name = 'Later'
  const result = await pending
  expect(result.record.snapshot).toStrictEqual(original)
  expect(result.record.snapshot.ship.position.y).toBe(-0)
  expect(Object.isFrozen(result.record.snapshot.journal.discoveries[0])).toBe(true)
  expect(result.record.events).toEqual([])
  expect(result.completion).toEqual({ source: 'v1', time: null })
  expect(result.system('sun')).toEqual({ source: 'v1', time: null })
  expect(result.system('earth')).toBeNull()
  expect(result.firstRecordedLanding('earth')).toBeNull()
  expect(result.discovery('earth')).toEqual({
    ...original.journal.discoveries[0],
    source: 'v1',
    systemId: 'sun',
    sampled: true,
  })
  expect(
    (await readHistory(structuredClone(result.record), authority, signal)).record,
  ).toStrictEqual(result.record)
})

it('uses the verified starting system in all modes without granting a discovery or completion', async () => {
  for (const mode of ['sol', 'sandbox', 'unknown'] as const) {
    const input = { ...save(), journal: createProgression(mode, 3).journal }
    const world = { ...authority, mode }
    if (mode === 'unknown') {
      const homeId = 'gen/1/10,-1,1/0'
      const star = { ...sol.star, id: homeId }
      Object.assign(input, { system: star, targetId: null })
      input.ship.frameId = homeId + '/start/p0'
      Object.assign(world, {
        homeId,
        star: async () => star,
        bodies: async (ids: readonly string[]) =>
          ids.map((id) => ({ id, systemId: homeId, landable: id !== homeId })),
      })
    }
    const result = await readHistory(input, world, signal)
    expect(result.system(world.homeId)).toEqual({ source: 'v1', time: null })
    if (mode === 'unknown') expect(result.system('sun')).toBeNull()
    expect(result.stats()).toEqual({
      systems: 1,
      discoveries: 0,
      landings: 0,
      legacy: true,
      events: 0,
    })
    expect(result.discovery('earth')).toBeNull()
    expect(result.completion).toBeNull()
  }
})

it('projects real repeat arrivals, a first recorded landing and a rename through restore', async () => {
  const before = await readHistory(save(), authority, signal)
  const { snapshot, events } = trip()
  const name = indexRecords(snapshot.journal).proposedName(planet, '  Cafe\u0301 II  ')
  snapshot.journal.discoveries[2]!.name = name!
  const staged = await advanceHistory(before, snapshot, events, authority, signal)
  const restored = await readHistory(structuredClone(staged.record), authority, signal)
  expect(restored.stats()).toEqual({
    systems: 2,
    discoveries: 3,
    landings: 1,
    legacy: true,
    events: 7,
  })
  expect(restored.record.events.filter((e) => e.kind === 'arrival')).toHaveLength(4)
  expect(restored.system(other)).toEqual({ source: 'event', time: 1 })
  expect(restored.firstRecordedLanding(planet)).toEqual(events[3])
  expect(restored.discovery(planet)).toMatchObject({
    name: 'Café II',
    source: 'event',
    sampled: false,
  })
  expect(before.system(other)).toBeNull()
  expect(Object.isFrozen(restored.record.events[0])).toBe(true)
  await expect(advanceHistory(restored, snapshot, events, authority, signal)).rejects.toThrow()
})

it('records a new campaign in sequence, including a cross-SOI scan and confirmed completion', async () => {
  const input = {
    version: 2 as const,
    snapshot: save(),
    prefix: {
      source: 'new' as const,
      time: -20,
      systemId: 'sun',
      landedOn: null,
      visits: 0,
      discoveries: 0,
      completed: false,
    },
    events: [
      event(1, -15, 'primary', 'earth'),
      event(2, -10, 'discovery', 'earth'),
      event(3, -2, 'discovery', 'moon'),
      event(4, -1, 'primary', 'moon'),
      event(5, 0, 'complete', 'earth'),
    ],
  }
  const result = await readHistory(input, authority, signal)
  expect(result.completion).toEqual({ source: 'event', time: 0 })
  expect(result.system('sun')).toEqual({ source: 'new', time: -20 })
  input.snapshot.ship.landed = true
  await expect(readHistory(input, authority, signal)).rejects.toThrow()
  input.snapshot.ship.landed = false
  input.events.pop()
  await expect(readHistory(input, authority, signal)).rejects.toThrow()
})

it('refuses invalid prefixes, gaps, replay, impossible locations, event kinds, times and order', async () => {
  for (const patch of [
    { sequence: 1 },
    { time: 89 },
    { time: 501 },
    { time: NaN },
    { time: Infinity },
    { systemId: 'sun' },
    { bodyId: other },
    { bodyId: 'local/earth/2' },
    { kind: 'arrival' },
    { kind: 'complete' },
    { kind: 'primary' },
    { kind: 'discovery' },
    { kind: 'future' },
    { extra: 'hidden' },
  ]) {
    const input = trip()
    Object.assign(input.events[3]!, patch)
    await expect(readHistory(input, authority, signal)).rejects.toThrow()
  }
  for (const patch of [
    { time: 2 },
    { visits: 3 },
    { discoveries: -1 },
    { completed: false },
    { systemId: other },
  ]) {
    const input = trip()
    Object.assign(input.prefix, patch)
    await expect(readHistory(input, authority, signal)).rejects.toThrow()
  }
  const input = trip()
  input.prefix.systemId = 'earth'
  await expect(readHistory(input, authority, signal)).rejects.toThrow()
  input.prefix.systemId = 'sun'
  input.events[5] = event(6, 250, 'arrival', 'sun')
  await expect(readHistory(input, authority, signal)).rejects.toThrow()
  input.events = [event(1, 1, 'landing', 'earth'), event(2, 1, 'landing', 'earth')]
  input.snapshot = save()
  input.snapshot.time = 2
  await expect(readHistory(input, authority, signal)).rejects.toThrow()
})

it('blocks future schema and generator versions, oversized or sparse data and invalid ledgers before lookup', async () => {
  const star = vi.fn(authority.star)
  const ownKeys = vi.fn(Reflect.ownKeys)
  const oversized = new Proxy(Array(65537), { ownKeys })
  for (const patch of [{ version: 3 }, { events: oversized }, { events: Array(3) }]) {
    const input = Object.assign(trip(), patch)
    await expect(readHistory(input, { ...authority, star }, signal)).rejects.toThrow()
  }
  // Refuse by length before listing the keys of an unbounded array.
  expect(ownKeys).not.toHaveBeenCalled()
  for (const patch of [{ version: 2 }, { generatorVersion: 2 }, { time: -3 }]) {
    const input = trip()
    Object.assign(input.snapshot, patch)
    await expect(readHistory(input, { ...authority, star }, signal)).rejects.toThrow()
  }
  for (const name of ['CAFÉ', 'Cafe\u0301', ' Ice', '<script>', 'a'.repeat(49)]) {
    const input = save()
    input.journal.discoveries[1]!.name = name
    await expect(readHistory(input, { ...authority, star }, signal)).rejects.toThrow()
  }
  expect(star).not.toHaveBeenCalled()
})

it('rejects rollback between snapshots, backdated events and rewrites of the legacy prefix', async () => {
  const input = trip()
  const previous = await readHistory(input, authority, signal)
  input.snapshot.ship.landed = true
  await expect(advanceHistory(previous, input.snapshot, [], authority, signal)).rejects.toThrow()
  input.snapshot.ship.landed = false
  input.snapshot.time = 499
  await expect(advanceHistory(previous, input.snapshot, [], authority, signal)).rejects.toThrow()
  input.snapshot.time = 501
  const added = [event(8, 499, 'landing', 'earth')]
  const pending = advanceHistory(previous, input.snapshot, added, authority, signal)
  added.length = 0
  await expect(pending).rejects.toThrow()
  input.snapshot.journal.discoveries[0]!.time--
  await expect(advanceHistory(previous, input.snapshot, [], authority, signal)).rejects.toThrow()
  expect(previous.record).toEqual(trip())
})

it('preserves both inputs across migration and restore failures, cancellation and retry', async () => {
  const denied = {
    ...authority,
    bodies: async () => {
      throw Error('offline')
    },
  }
  const stale = {
    ...authority,
    bodies: async (ids: readonly string[]) =>
      (await authority.bodies(ids)).map((row) => row && { ...row, landable: false }),
  }
  const old = save()
  const input = trip()
  await expect(readHistory(old, denied, signal)).rejects.toThrow('offline')
  await expect(readHistory(input, stale, signal)).rejects.toThrow()
  await expect(readHistory(input, { ...authority, seed: 4 }, signal)).rejects.toThrow()
  const controller = new AbortController()
  const star = async () => {
    controller.abort()
    return new Promise<never>(() => {})
  }
  await expect(readHistory(input, { ...authority, star }, controller.signal)).rejects.toMatchObject(
    { name: 'AbortError' },
  )
  expect(old).toStrictEqual(save())
  expect(input).toStrictEqual(trip())
  expect((await readHistory(input, authority, signal)).record).toStrictEqual(input)
})
