import { expect, it } from 'vitest'
import type { Authority, Journal, Save, VoyageRecord } from '../core/contracts'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { complete } from './guide'
import { createEventLog, createProgression, quoteJump, readHistory } from './index'
import { journalLimit as limit, validateJournal } from './validation'

const sol = solarSystem()
const signal = new AbortController().signal
const star = { ...sol.star, id: 'hyg/16496' }
const authority: Authority = {
  mode: 'sol',
  seed: 42,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? sol.star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: id === star.id ? star.id : 'sun',
      landable: id === 'earth' || id === 'moon',
    })),
}

function orbit(id = 'earth') {
  const tree = createEphemeris(sol)
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const r = body.radius + 400000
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
  return { ...telemetry(tree, nav, ship).read(ship, limit + 1), ship }
}

const earth = orbit()
function save(journal: Journal, f = earth): Save {
  return {
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    ship: f.ship,
    time: f.time,
    targetId: f.target?.body.id ?? null,
    nodes: [],
    journal,
  }
}
const discovery = (bodyId: string) => ({ bodyId, time: 0, name: bodyId, first: true })
function legacy(overrides: Partial<Journal> = {}): Journal {
  return {
    ...createProgression('sol', 42).journal,
    visited: ['sun', star.id],
    discoveries: [discovery('mars')],
    sampled: ['mars'],
    upgrades: { jump: 1, engine: 0, shield: 0, scanner: 0 },
    data: 2,
    resources: 1,
    ...overrides,
  }
}

// End on Sol with any number of real arrival rows. Legacy visits and
// surveys consume their own limits independently of the recorded suffix.
function history(j: Journal, rows: number): VoyageRecord {
  const at = (i: number) => ((rows - i) % 2 ? star.id : 'sun')
  return {
    version: 2,
    snapshot: save(j),
    prefix: {
      source: 'v1',
      time: 0,
      systemId: at(0),
      visits: j.visited.length,
      discoveries: j.discoveries.length,
      landedOn: null,
      completed: false,
    },
    events: Array.from({ length: rows }, (_, i) => ({
      sequence: i + 1,
      time: i + 1,
      kind: 'arrival',
      systemId: at(i + 1),
      bodyId: at(i + 1),
    })),
  }
}
function resume(record: VoyageRecord) {
  const game = createProgression('sol', 42, record.snapshot.journal)
  const log = createEventLog(record)
  const j = game.journal
  const observe = (f = earth) => log.observe('sun', f, j)
  const step = (seconds = 0, f = earth) => {
    game.advance(f, seconds)
    observe(f)
  }
  const snapshot = (f = earth) => log.snapshot(save(j, f))
  return { game, log, j, step, observe, snapshot }
}
const visits = Array.from({ length: limit - 1 }, (_, i) =>
  i === 0 ? 'sun' : i === 1 ? star.id : 'id' + i,
)

it('keeps the last visit and independent surveys, samples and upgrades when further visits cannot fit', async () => {
  const { game, j, step, log, snapshot, observe } = resume(
    history(legacy({ visited: visits, cooldown: 4 }), 0),
  )
  step(1)
  const full = j.visited
  expect(full.length).toBe(limit)
  expect(full.at(-1)).toBe('earth')
  const moon = orbit('moon')
  step(2, moon)
  step(1)
  step(0, moon)
  expect(j.visited).toBe(full)
  expect(j.cooldown).toBe(0)
  expect(game.stats().journalProblem).toMatch(/Visit journal full/)
  expect(game.act({ type: 'scan' }, moon).accepted).toBe(true)
  step(4, moon)
  expect(game.act({ type: 'collect' }, moon).accepted).toBe(true)
  observe(moon)
  expect(game.act({ type: 'upgrade', item: 'engine' }, moon).accepted).toBe(true)
  observe(moon)
  expect(j.data).toBe(5)
  expect(j.resources).toBe(2)
  const fresh = { ...star, id: 'hyg/12' }
  expect(game.act({ type: 'jump', star: fresh }, moon).accepted).toBe(false)
  expect(j.cooldown).toBe(0)
  expect(quoteJump(star, j, moon).blocked).toBeNull()
  expect(log.stats().events).toBe(2)
  const verified = await readHistory(snapshot(moon), authority, signal)
  expect(verified.discovery('moon')?.sampled).toBe(true)
  expect(game.act({ type: 'jump', star }, moon)).toMatchObject({
    accepted: true,
    jump: { fuelKg: 500 },
  })
  expect(j.visited).toBe(full)
  expect(j.cooldown).toBe(60)
}, 20000)

it('credits the final survey and sample once, then permits alias edits and a new primary', () => {
  const ids = Array.from({ length: limit - 1 }, (_, i) => 'body' + i)
  const { game, j, step, observe, snapshot } = resume(
    history(
      legacy({
        discoveries: ids.map(discovery),
        sampled: ids,
        data: 4 * ids.length - 2,
        resources: 2 * ids.length - 1,
      }),
      0,
    ),
  )
  expect(game.act({ type: 'scan' }, earth).accepted).toBe(true)
  step(4)
  expect(j.discoveries).toHaveLength(limit)
  expect(game.act({ type: 'collect' }, earth).accepted).toBe(true)
  observe()
  expect(game.act({ type: 'collect' }, earth).accepted).toBe(false)
  expect(j.sampled).toHaveLength(limit)
  const moon = orbit('moon')
  step(0, moon)
  expect(game.act({ type: 'scan' }, moon)).toEqual({
    accepted: false,
    message: 'Discovery journal full',
  })
  step(5, moon)
  expect(game.scanProgress).toBe(0)
  expect(j.visited.at(-1)).toBe('moon')
  expect(game.act({ type: 'rename', id: 'earth', name: 'Home' }, moon).accepted).toBe(true)
  observe(moon)
  expect(j.data).toBe(limit * 4 - 2)
  expect(j.resources).toBe(limit * 2 - 1)
  expect(snapshot(moon).snapshot.journal.discoveries.at(-1)?.name).toBe('Home')
  expect(() =>
    validateJournal({ ...j, discoveries: [...j.discoveries, discovery('moon')] }),
  ).toThrow()
}, 20000)

it('preflights a combined primary and discovery and spends the final event only in the winning fork', async () => {
  const { record } = await readHistory(history(legacy(), limit - 1), authority, signal)
  const parent = resume(record)
  expect(parent.game.act({ type: 'scan' }, earth).message).toMatch(/full/)
  expect(parent.j.data).toBe(2)
  const copy = parent.snapshot()
  const candidate = resume(copy)
  expect(candidate.game.act({ type: 'jump', star }, earth).accepted).toBe(true)
  expect(candidate.j.cooldown).toBe(60)
  expect(parent.j.cooldown).toBe(0)
  parent.step()
  const prior = parent.j.visited
  parent.step(1, orbit('moon'))
  parent.step()
  expect(parent.j.visited).toBe(prior)
  expect(parent.log.stats().remaining).toBe(0)
  const before = structuredClone(parent.j)
  expect(quoteJump(star, parent.j, earth).blocked).toMatch(/event log full/)
  expect(parent.game.act({ type: 'jump', star }, earth)).toEqual({
    accepted: false,
    message: 'Voyage event log full',
  })
  expect(parent.j).toEqual(before)
  const saved = parent.snapshot()
  expect(saved.events.at(-1)?.kind).toBe('primary')
  expect(quoteJump(star, saved.snapshot.journal, earth).blocked).toMatch(/full/)
  const loaded = await readHistory(saved, authority, signal)
  expect(quoteJump(star, loaded.record.snapshot.journal, earth).blocked).toMatch(/full/)
  expect(record.events.length).toBe(limit - 1)
}, 20000)

it('allows a last discovery, then a first sample, upgrade and reading at the event cap', () => {
  const { game, j, step, observe, snapshot } = resume(
    history(legacy({ visited: ['sun', star.id, 'earth'] }), limit - 1),
  )
  expect(game.act({ type: 'scan' }, earth).accepted).toBe(true)
  step(4)
  expect(game.act({ type: 'collect' }, earth).accepted).toBe(true)
  observe()
  expect(game.act({ type: 'upgrade', item: 'engine' }, earth).accepted).toBe(true)
  observe()
  expect(j.data).toBe(3)
  expect(j.resources).toBe(2)
  const record = snapshot()
  expect(record.events.at(-1)?.kind).toBe('discovery')
  const restored = createProgression('sol', 42, record.snapshot.journal, {
    requestReading: () => '',
    finishReading: () => 'Recorded',
  })
  expect(restored.stats().journalProblem).toMatch(/event log full/)
  expect(restored.act({ type: 'scan' }, earth).accepted).toBe(true)
  restored.advance(earth, 4)
  expect(restored.readingFeedback).toBe('Recorded')
  expect(restored.journal).toEqual(j)
  expect(restored.act({ type: 'scan' }, orbit('moon')).message).toMatch(/event log full/)
})

it('cancels an in-flight scan if a primary switch consumed its last row', () => {
  const { game, j, step, snapshot } = resume(
    history(legacy({ visited: ['sun', star.id, 'earth'] }), limit - 1),
  )
  expect(game.act({ type: 'scan' }, earth).accepted).toBe(true)
  step(2)
  expect(game.scanProgress).toBe(0.5)
  const f = orbit('moon')
  // Same survey target across an SOI crossing, still within range.
  f.target = {
    ...earth.primary,
    frame: {
      ...earth.primary.frame,
      parent: f.primary.frame,
      position: { x: f.ship.position.x - earth.primary.body.radius - 1, y: 0, z: 0 },
    },
  }
  step(2, f)
  expect(game.scanProgress).toBe(0)
  expect(j.data).toBe(2)
  expect(j.discoveries).toHaveLength(1)
  expect(snapshot(f).events.at(-1)?.bodyId).toBe('moon')
})

it.each([0, 1, 2])(
  'records a new settled primary atomically with %i events left and can save after liftoff',
  (left) => {
    const { step, j, snapshot, log } = resume(history(legacy(), limit - left))
    const settled = orbit()
    settled.ship.landed = true
    step(0, settled)
    step(1, settled)
    expect(j.visited.includes('earth')).toBe(left === 2)
    expect(log.stats().landings).toBe(left === 2 ? 1 : 0)
    if (left < 2) expect(() => snapshot(settled)).toThrow()
    else
      expect(
        snapshot(settled)
          .events.slice(-2)
          .map((e) => e.kind),
      ).toEqual(['primary', 'landing'])
    step()
    expect(snapshot().events.length).toBe(limit)
  },
)

it.each([0, 1])('only marks Sol complete when its event fits with %i slots left', (left) => {
  const j = legacy({
    visited: ['sun', star.id, 'earth'],
    discoveries: [discovery('earth'), discovery('moon')],
    sampled: ['earth', 'moon'],
    data: 8,
    resources: 3,
  })
  const run = resume(history(j, limit - left))
  run.step()
  run.step()
  const saved = run.snapshot()
  expect(saved.snapshot.journal.objective === complete).toBe(left === 1)
  expect(saved.events.at(-1)?.kind).toBe(left ? 'complete' : 'arrival')
  const again = resume(saved)
  again.step()
  expect(again.j.objective === complete).toBe(left === 1)
  expect(again.log.stats().remaining).toBe(0)
})

it('keeps raw overflow rejection and permits takeoff after a refused first landing on a known primary', () => {
  const { step, observe, snapshot, log } = resume(
    history(legacy({ visited: ['sun', star.id, 'earth'] }), limit),
  )
  const settled = orbit()
  settled.ship.landed = true
  expect(() => observe(settled)).toThrow(/full/)
  step(0, settled)
  expect(() => snapshot(settled)).toThrow()
  step()
  expect(log.stats().landings).toBe(0)
  expect(snapshot().events).toHaveLength(limit)
})

it('counts one settled landing only once and still admits the final survey row', () => {
  const { game, step, observe, snapshot } = resume(
    history(legacy({ visited: ['sun', star.id, 'earth'] }), limit - 2),
  )
  const settled = orbit()
  settled.ship.landed = true
  step(0, settled)
  expect(game.act({ type: 'scan' }, settled).accepted).toBe(true)
  observe(settled)
  step(4, settled)
  step(0, settled)
  expect(
    snapshot(settled)
      .events.slice(-2)
      .map((e) => e.kind),
  ).toEqual(['landing', 'discovery'])
})
