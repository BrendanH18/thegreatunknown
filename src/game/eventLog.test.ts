import { expect, it } from 'vitest'
import type { Authority, Discovery, Journal, Save, VoyageRecord } from '../core/contracts'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { complete } from './guide'
import { advanceHistory, createEventLog, createProgression, readHistory } from './index'
import { journalLimit } from './validation'

const sol = solarSystem()
const signal = new AbortController().signal
const other = 'hyg/16496'
const authority: Authority = {
  mode: 'sol',
  seed: 42,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? sol.star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: id === other ? other : 'sun',
      landable: id === 'earth' || id === 'moon',
    })),
}
const start = { time: -1, systemId: 'sun' }
function orbit(id = 'earth', time = 0) {
  const tree = createEphemeris(sol)
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const r = body.radius + 400_000
  const ship = createShip(id, {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(body.mu / r), z: 0 },
  })
  const nav = {
    controls: zeroControls(),
    target: id,
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  const f = { ...telemetry(tree, nav, ship).read(ship, time), ship }
  const save = (journal: Journal): Save => ({
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    ship,
    time: f.time,
    targetId: id,
    nodes: [],
    journal,
  })
  return { f, save }
}

it('times real surveys at the committed epoch and records the Sol return only once', async () => {
  const log = createEventLog(start)
  const game = createProgression('sol', 42)
  const j = game.journal
  const initial = await readHistory(log.snapshot(orbit('earth', -1).save(j)), authority, signal)
  for (const { f } of [orbit('earth', 1.25), orbit('moon', 8.125)]) {
    expect(game.act({ type: 'scan' }, f).accepted).toBe(true)
    log.observe('sun', f, j)
    f.time += 4
    game.advance(f, 4)
    log.observe('sun', f, j)
    expect(game.act({ type: 'collect' }, f).accepted).toBe(true)
    log.observe('sun', f, j)
  }
  const { f, save } = orbit('earth', 20)
  game.advance(f, 0)
  expect(j.objective).toBe(complete)
  log.observe('sun', f, j)
  expect(game.act({ type: 'rename', id: 'earth', name: 'Terra' }, f).accepted).toBe(true)
  log.observe('sun', f, j)
  const record = log.snapshot(save(j))
  expect(record.events.map((e) => [e.sequence, e.time, e.kind, e.bodyId])).toEqual([
    [1, 5.25, 'primary', 'earth'],
    [2, 5.25, 'discovery', 'earth'],
    [3, 12.125, 'primary', 'moon'],
    [4, 12.125, 'discovery', 'moon'],
    [5, 20, 'complete', 'earth'],
  ])
  const verified = await advanceHistory(initial, record.snapshot, record.events, authority, signal)
  expect(verified.discovery('earth')).toMatchObject({ name: 'Terra', time: 5.25 })
  expect(verified.completion).toEqual({ source: 'event', time: 20 })
  expect(() => log.snapshot(save({ ...j, visited: ['moon', 'earth'] }))).toThrow()
  expect(() => log.snapshot(save({ ...j, sampled: ['moon', 'earth'] }))).toThrow()
  expect(() => log.observe('sun', f, { ...j, objective: 'Survey' })).toThrow()
  const legacy = await readHistory(record.snapshot, authority, signal)
  const resumed = createEventLog(legacy.record)
  resumed.observe('sun', f, j)
  expect(resumed.snapshot(save(j))).toEqual(legacy.record)
})

it('keeps unknown landings unknown through restore until an explicit new settlement', async () => {
  const { f, save } = orbit()
  const j = { ...createProgression('sol', 42).journal, visited: ['earth'] }
  f.ship.landed = true
  const old = await readHistory(save(j), authority, signal)
  const log = createEventLog(old.record)
  log.observe('sun', f, j)
  expect(log.snapshot(save(j))).toEqual(old.record)
  f.altitude = 0
  for (const landed of [false, false, true, true, false, true]) {
    f.time++
    f.ship.landed = landed
    log.observe('sun', f, j)
  }
  const record = log.snapshot(save(j))
  expect(record.prefix).toEqual(old.record.prefix)
  expect(record.events).toEqual([
    { sequence: 1, time: 3, kind: 'landing', systemId: 'sun', bodyId: 'earth' },
  ])
  const verified = await readHistory(record, authority, signal)
  expect(verified.firstRecordedLanding('earth')?.time).toBe(3)
  const fork = createEventLog(record)
  Object.assign(record.events[0]!, { time: 0 })
  Object.assign(record.prefix, { visits: 0 })
  record.snapshot.ship.frameId = 'moon'
  j.visited[0] = 'moon'
  expect(log.snapshot(verified.record.snapshot)).toEqual(verified.record)
  expect(fork.snapshot(verified.record.snapshot)).toEqual(verified.record)
  fork.dispose()
  fork.dispose()
  expect(fork.stats()).toMatchObject({ disposed: true, events: 0, visits: 0, landings: 0 })
  expect(() => fork.snapshot(verified.record.snapshot)).toThrow()
  expect(() => fork.observe('sun', f, j)).toThrow()
})

it('distinguishes a survey across the SOI from a primary visit and rejects inconsistent deltas atomically', async () => {
  const { f, save } = orbit()
  f.target = f.sources.find((s) => s.body.id === 'moon')!
  const log = createEventLog(start)
  const j = {
    ...createProgression('sol', 42).journal,
    visited: ['earth'],
    discoveries: [{ time: 0, bodyId: 'moon', first: true, name: 'Luna' }],
    data: 6,
  }
  for (const bad of [
    { ...j, visited: ['moon'] },
    { ...j, visited: ['earth', 'moon'] },
    { ...j, discoveries: [{ ...j.discoveries[0]!, time: -1 }] },
    { ...j, discoveries: [{ ...j.discoveries[0]!, bodyId: 'earth' }] },
    { ...j, objective: complete },
    { ...j, sampled: ['moon'] },
  ])
    expect(() => log.observe('sun', f, bad)).toThrow()
  expect(() => log.observe(other, f, j)).toThrow()
  expect(() => log.observe('sun', { ...f, time: Infinity }, j)).toThrow()
  expect(() => log.observe('sun', { ...f, ship: { ...f.ship, frameId: 'moon' } }, j)).toThrow()
  expect(log.stats().events).toBe(0)
  log.observe('sun', f, j)
  for (const bad of [
    { ...j, seed: 1 },
    { ...j, visited: [] },
    { ...j, discoveries: [] },
    { ...j, visited: ['moon'] },
  ])
    expect(() => log.observe('sun', f, bad)).toThrow()
  expect(() => log.observe('sun', { ...f, time: -1 }, j)).toThrow()
  const history = await readHistory(
    log.snapshot({ ...save(j), targetId: 'moon' }),
    authority,
    signal,
  )
  expect(history.record.events.map((e) => e.bodyId)).toEqual(['earth', 'moon'])
  expect(history.record.snapshot.journal.visited).toEqual(['earth'])
  const gas = orbit('jupiter').f
  gas.ship.landed = true
  expect(() => log.observe('sun', gas, { ...j, visited: ['earth', 'jupiter'] })).toThrow()
})

it('requires an ordered destination and rejects a second arrival at the same epoch across a fork', () => {
  const { f, save } = orbit()
  const j = createProgression('sandbox', 42).journal
  const log = createEventLog(start)
  const star = { ...sol.star, id: other }
  const planet = other + '/disk/p1'
  const root = f.sources[0]!
  const source = {
    ...root,
    body: { ...root.body, id: other },
    frame: { ...root.frame, id: other },
  }
  const primary = {
    ...f.primary,
    body: { ...f.primary.body, id: planet, parentId: other },
    frame: { ...f.primary.frame, id: planet, parent: source.frame },
  }
  const next = {
    ...f,
    sources: [source, primary],
    primary,
    target: primary,
    ship: { ...f.ship, frameId: planet },
  }
  const arrived = { ...j, visited: [other, planet], cooldown: 20 }
  for (const visited of [[], [planet], [planet, other], [other, other]]) {
    expect(() => log.observe(other, next, { ...arrived, visited })).toThrow()
  }
  expect(log.stats().events).toBe(0)
  log.observe(other, next, arrived)
  const record = log.snapshot({ ...save(arrived), system: star, targetId: planet, ship: next.ship })
  expect(record.events.map((e) => [e.kind, e.bodyId])).toEqual([
    ['arrival', other],
    ['primary', planet],
  ])
  const fork = createEventLog(record)
  const returned = { ...arrived, visited: [other, planet, 'sun'] }
  expect(() => fork.observe('sun', f, returned)).toThrow()
  expect(fork.snapshot(record.snapshot)).toEqual(record)
  f.time += 20
  fork.observe('sun', f, returned)
  expect(fork.snapshot(save(returned)).events.at(-1)).toMatchObject({
    sequence: 3,
    kind: 'arrival',
    time: 20,
  })
  expect(log.snapshot(record.snapshot)).toEqual(record)
})

it('rejects bad start epochs, an oversized journal and an invented visit while paused', () => {
  for (const time of [NaN, Infinity, Number.MAX_VALUE]) {
    expect(() => createEventLog({ ...start, time })).toThrow()
  }
  expect(() => createEventLog({ ...start, systemId: 'local/earth' })).toThrow()
  const { f, save } = orbit()
  const j = createProgression('sol', 42).journal
  const log = createEventLog(start)
  const paused = { ...f, paused: true }
  log.observe('sun', paused, j)
  expect(() => log.observe('sun', paused, { ...j, visited: ['earth'] })).toThrow()
  const rows: PropertyKey[] = []
  const discoveries = new Proxy(new Array<Discovery>(journalLimit + 1), {
    get(list, key) {
      if (/^\d+$/.test(String(key))) rows.push(key)
      return Reflect.get(list, key)
    },
  })
  expect(() => log.observe('sun', f, { ...j, discoveries })).toThrow()
  expect(rows).toEqual([])
  expect(log.snapshot(save(j)).events).toEqual([])
})

it('preflights the last slot and accepts unchanged ticks without walking the journal at capacity', async () => {
  const { f, save } = orbit('earth', journalLimit)
  const j = { ...createProgression('sandbox', 42).journal, visited: ['sun', other] }
  const input: VoyageRecord = {
    version: 2,
    snapshot: save(j),
    prefix: {
      ...start,
      source: 'new',
      visits: 0,
      discoveries: 0,
      landedOn: null,
      completed: false,
    },
    events: Array.from({ length: journalLimit - 1 }, (_, i) => {
      const systemId = i % 2 ? other : 'sun'
      return {
        sequence: i + 1,
        time: i,
        kind: i ? 'arrival' : 'primary',
        systemId,
        bodyId: systemId,
      }
    }),
  }
  const verified = await readHistory(input, { ...authority, mode: 'sandbox' }, signal)
  const log = createEventLog(verified.record)
  const next = { ...j, visited: [...j.visited, 'earth'] }
  f.ship.landed = true
  expect(() => log.observe('sun', f, next)).toThrow(/full/)
  expect(log.snapshot(verified.record.snapshot)).toEqual(verified.record)
  f.ship.landed = false
  log.observe('sun', f, next)
  const full = log.snapshot(save(next))
  expect(full.events.at(-1)).toMatchObject({ sequence: journalLimit, kind: 'primary' })
  const guarded = new Proxy(next.visited, {
    get(target, key) {
      if (key !== 'length' && key !== '2') throw Error('Journal walk')
      return Reflect.get(target, key)
    },
  })
  const stable = { ...next, visited: guarded }
  for (let i = 0; i < 1000; i++) log.observe('sun', f, stable)
  f.ship.landed = true
  expect(() => log.observe('sun', f, next)).toThrow(/full/)
  expect(log.stats()).toMatchObject({ remaining: 0, landings: 0 })
  expect(log.snapshot(full.snapshot).events.at(-1)).toEqual(full.events.at(-1))
}, 15000)
