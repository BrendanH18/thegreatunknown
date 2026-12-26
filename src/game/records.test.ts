import { expect, expectTypeOf, it, vi } from 'vitest'
import type {
  Authority,
  Flight,
  HistoryEvent,
  Journal,
  JumpQuote,
  Save,
  SaveStore,
  Star,
  VoyageRecord,
} from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import {
  advanceHistory,
  createProgression,
  createSaveStore,
  loadRecords,
  quoteJump,
  readHistory,
} from './index'
import { prepareSnapshot } from './storage'

const sol = solarSystem()
const other = 'hyg/1234'
const planet = other + '/disk/p1'
const systems = new Map(sol.bodies.map(({ id }) => [id, 'sun']))
systems.set(other, other)
systems.set(planet, other)

it('exposes the A016 signatures from the game index', () => {
  type Index = Awaited<ReturnType<typeof readHistory>>
  expectTypeOf(quoteJump).toEqualTypeOf<
    (star: Star, journal: Journal, flight: Flight) => JumpQuote
  >()
  expectTypeOf(loadRecords).toEqualTypeOf<
    (store: SaveStore, authority: Authority, signal: AbortSignal) => Promise<Save | null>
  >()
  expectTypeOf(readHistory).toExtend<
    (input: Save | VoyageRecord, authority: Authority, signal: AbortSignal) => Promise<Index>
  >()
  expectTypeOf<Index['record']>().toExtend<VoyageRecord>()
  expectTypeOf(advanceHistory).toExtend<
    (
      previous: Index,
      snapshot: Save,
      events: readonly HistoryEvent[],
      authority: Authority,
      signal: AbortSignal,
    ) => Promise<Index>
  >()
})

const lookup = {
  mode: 'sol' as const,
  seed: 7,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id: string) => (id === 'sun' ? { ...sol.star, extra: 'catalogue only' } : null),
  bodies: async (ids: readonly string[]) =>
    ids.map((id) => {
      const systemId = systems.get(id)
      return systemId ? { id, systemId, landable: ['earth', 'moon', planet].includes(id) } : null
    }),
}

function fixture() {
  const save = {
    version: 1,
    generatorVersion: 1,
    time: 9,
    system: structuredClone(sol.star),
    targetId: 'moon',
    ship: createShip('earth', {
      position: { x: 6800000, y: 0, z: 0 },
      velocity: { x: 0, y: 7600, z: 0 },
    }),
    journal: {
      ...createProgression('sol', 7).journal,
      discoveries: ['earth', planet].map((bodyId, time) => ({
        bodyId,
        time,
        name: 'World ' + time,
        first: true,
      })),
      visited: ['earth', other, 'sun'],
      sampled: ['earth', planet],
      data: 2,
      resources: 1,
      upgrades: { engine: 0, scanner: 0, shield: 0, jump: 2 },
      cooldown: 55,
    },
    nodes: [],
  } satisfies Save
  const controller = new AbortController()
  const { signal } = controller
  // Same detached validation and freeze as an IndexedDB read.
  const store = { ...createSaveStore(), load: () => prepareSnapshot(structuredClone(save), signal) }
  const read = (authority: Parameters<typeof loadRecords>[1] = lookup) =>
    loadRecords(store, authority, signal)
  return { save, controller, read, store }
}

it('recovers cross-system samples, player aliases and cooldown after a drive upgrade', async () => {
  const { save, read } = fixture()
  const result = await read()
  expect(result).toEqual(save)
  expect(Object.isFrozen(result!.journal.discoveries[1])).toBe(true)
  // Drive II does not shorten a running Drive I cooldown.
  expect(createProgression('sol', 7, result!.journal).journal.cooldown).toBe(55)
  save.journal.cooldown = 0
  save.journal.visited = [other]
  save.system = { ...sol.star, id: other }
  save.ship.frameId = planet
  save.targetId = other
  await expect(read({ ...lookup, star: async () => save.system })).resolves.toEqual(save)
})

it('restores ordered batches and preserves legacy provenance across failed advances', async () => {
  const {
    save,
    store,
    controller: { signal },
  } = fixture()
  const extra = Array.from({ length: 257 }, (_, i) => 'world/' + i)
  save.journal.visited.push(...extra)
  const calls: string[][] = []
  const authority: Authority = {
    ...lookup,
    async bodies(ids, cancellation) {
      expect(cancellation).toBe(signal)
      calls.push([...ids])
      const rows = await lookup.bodies(ids)
      return rows.map((row, i) => row ?? { id: ids[i]!, systemId: 'sun', landable: false })
    },
  }
  const saved = await loadRecords(store, authority, signal)
  const { visited } = save.journal
  expect(calls).toEqual([
    ['sun', 'earth', 'moon'],
    visited.slice(0, 256),
    visited.slice(256),
    ['earth', planet],
  ])
  const previous = await readHistory(saved!, authority, signal)
  expect(previous.system(other)).toEqual({ source: 'v1', time: null })
  expect(previous.discovery(planet)).toMatchObject({ sampled: true, source: 'v1' })
  expect(previous.firstRecordedLanding('earth')).toBeNull()
  const before = structuredClone(previous.record)
  await expect(
    advanceHistory(previous, save, [], { ...authority, generatorVersion: 2 }, signal),
  ).rejects.toThrow(/universe/)
  const corrupted = { ...before, prefix: { ...before.prefix, visits: 1 } }
  await expect(readHistory(corrupted, authority, signal)).rejects.toThrow()
  expect(previous.record).toEqual(before)
  expect((await readHistory(before, authority, signal)).record).toEqual(before)
})

it('checks imported v1 data before lookup and detaches mutable store results', async () => {
  const {
    save,
    store,
    controller: { signal },
  } = fixture()
  const input = Object.freeze(save)
  const external = { ...store, load: async () => input, save: vi.fn(store.save) }
  const authority = { ...lookup, star: vi.fn(lookup.star) }
  input.journal.data++
  await expect(loadRecords(external, authority, signal)).rejects.toThrow(/Invalid/)
  expect(authority.star).not.toHaveBeenCalled()
  input.journal.data--
  const result = await loadRecords(external, authority, signal)
  input.journal.visited.pop()
  expect(result!.journal.visited).toEqual(['earth', other, 'sun'])
  expect(Object.isFrozen(result!.journal.visited)).toBe(true)
  const error = Error('storage denied')
  await expect(
    loadRecords(
      {
        ...external,
        load: async () => {
          throw error
        },
      },
      authority,
      signal,
    ),
  ).rejects.toBe(error)
  expect(external.save).not.toHaveBeenCalled()
})

it('rejects an impossible landing without inferring one from a visit', async () => {
  const { save, read } = fixture()
  save.ship.landed = true
  await expect(read()).resolves.toEqual(save)
  save.ship.frameId = 'jupiter'
  await expect(read()).rejects.toThrow(/universe/)
  save.ship.landed = false
  await expect(read()).resolves.toEqual(save)
})

it('rejects stale universe selections before lookup', async () => {
  const { read } = fixture()
  const star = vi.fn(lookup.star)
  for (const patch of [
    { seed: 6 },
    { mode: 'unknown' as const },
    { generatorVersion: 2 },
    { homeId: other },
  ])
    await expect(read({ ...lookup, ...patch, star })).rejects.toThrow(/universe/)
  expect(star).not.toHaveBeenCalled()
})

it('compares every stored stellar field exactly and refuses missing or stale catalogue data', async () => {
  const { read } = fixture()
  const s = sol.star
  for (const patch of [
    { id: other },
    { name: 'SUN' },
    { spectralClass: 'G2' },
    { mass: s.mass * 1.01 },
    { temperature: s.temperature + 1 },
    { absoluteMagnitude: s.absoluteMagnitude + 1e-10 },
    ...['x', 'y', 'z'].map((axis) => ({ position: { ...s.position, [axis]: 1 } })),
  ])
    await expect(read({ ...lookup, star: async () => ({ ...s, ...patch }) })).rejects.toThrow(
      /universe/,
    )
  await expect(read({ ...lookup, star: async () => null })).rejects.toThrow(/universe/)
})

it('rejects cross-system frames and targets, unreachable history, and mismatched batches', async () => {
  for (const change of [
    'frame',
    'target',
    'discovery',
    'visit',
    'destination',
    'return',
    'order',
  ]) {
    const { save, read } = fixture()
    const j = save.journal
    if (change === 'frame') save.ship.frameId = planet
    if (change === 'target') save.targetId = other
    if (change === 'discovery') {
      j.discoveries[1]!.bodyId = 'hyg/1234/disk/p9'
      j.sampled[1] = j.discoveries[1]!.bodyId
    }
    if (change === 'visit') j.visited.push('stale')
    if (change === 'destination') j.visited.splice(1, 1)
    if (change === 'return') j.visited.pop()
    if (change === 'order') j.visited.unshift(planet)
    await expect(read(), change).rejects.toThrow(/universe/)
  }
  const { read } = fixture()
  await expect(read({ ...lookup, bodies: async () => [] })).rejects.toThrow(/universe/)
  await expect(
    read({ ...lookup, bodies: async (ids) => (await lookup.bodies(ids)).reverse() }),
  ).rejects.toThrow(/universe/)
})

it('allows a drive cooldown only after a journey outside the home system', async () => {
  const { read, save } = fixture()
  const j = save.journal
  j.visited = ['earth', 'sun']
  j.discoveries[1]!.bodyId = j.sampled[1] = 'moon'
  Object.assign(j, { data: 4, cooldown: 0 })
  await expect(read()).resolves.toEqual(save)
  j.cooldown = 55
  await expect(read()).rejects.toThrow(/universe/)
})

it('stops corrupt ledgers before requesting any identities', async () => {
  const star = vi.fn(lookup.star)
  for (const patch of [
    { seed: -1 },
    { mode: 'other' },
    { cooldown: 60.001 },
    { cooldown: NaN },
    { visited: ['earth', 'earth'] },
    { data: 3 },
    { resources: -1 },
    { upgrades: { engine: 0, scanner: 0, shield: 0, jump: 4 } },
    { discoveries: fixture().save.journal.discoveries.map((d) => ({ ...d, name: 'Same' })) },
  ]) {
    const { save, read } = fixture()
    Object.assign(save.journal, patch)
    await expect(read({ ...lookup, star })).rejects.toThrow(/Invalid/)
  }
  expect(star).not.toHaveBeenCalled()
})

it('stops pre-aborted reads and observes late resolver rejection after immediate cancellation', async () => {
  const { controller, read, store } = fixture()
  let start!: () => void
  let fail!: (reason: Error) => void
  const started = new Promise<void>((resolve) => {
    start = resolve
  })
  const pending = new Promise<never>((_, reject) => {
    fail = reject
  })
  const bodies = vi.fn(async () => {
    start()
    return pending
  })
  const off = vi.spyOn(controller.signal, 'removeEventListener')
  const result = read({ ...lookup, bodies })
  await started
  controller.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(off).toHaveBeenCalledOnce()
  fail(Error('late failure'))
  const load = vi.spyOn(store, 'load')
  await expect(read()).rejects.toMatchObject({ name: 'AbortError' })
  expect(load).not.toHaveBeenCalled()
  expect(bodies).toHaveBeenCalledOnce()
})

it('yields across bounded cached batches and aborts before the next request', async () => {
  const { controller, save, read } = fixture()
  save.journal.visited.push(...Array.from({ length: 600 }, (_, i) => 'world/' + i))
  const sizes: number[] = []
  const bodies = async (ids: readonly string[]) => {
    sizes.push(ids.length)
    if (ids.length === 256) setTimeout(() => controller.abort(), 0)
    return ids.map((id) => ({ id, systemId: id === other ? other : 'sun', landable: false }))
  }
  await expect(read({ ...lookup, bodies })).rejects.toMatchObject({ name: 'AbortError' })
  expect(sizes).toEqual([3, 256])
})

it('propagates lookup failure unchanged, leaves the snapshot intact and allows retry', async () => {
  const { read, save } = fixture()
  const failure = Error('catalogue unavailable')
  await expect(
    read({
      ...lookup,
      bodies: async () => {
        throw failure
      },
    }),
  ).rejects.toBe(failure)
  await expect(read()).resolves.toEqual(save)
})

it('allows an unvisited Unknown start and constrains Sandbox to its fixed drive', async () => {
  for (const mode of ['unknown', 'sandbox'] as const) {
    const { read, save } = fixture()
    Object.assign(save, { journal: createProgression(mode, 7).journal, targetId: null })
    const authority = { ...lookup, mode }
    await expect(read(authority)).resolves.toEqual(save)
    save.journal.visited = [other, 'sun']
    save.journal.cooldown = 20
    if (mode === 'sandbox') {
      await expect(read(authority)).resolves.toEqual(save)
      save.journal.cooldown = 20.01
    }
    await expect(read(authority)).rejects.toThrow(/Invalid/)
  }
})

it('refuses a remote visit or a remote primary without a drive', async () => {
  const { read, save } = fixture()
  const j = save.journal
  const undriven = { upgrades: { ...j.upgrades, jump: 0 }, data: 8, resources: 4, cooldown: 0 }
  const driven = { ...j, cooldown: 0 }
  Object.assign(j, undriven)
  await expect(read()).rejects.toThrow(/universe/)
  Object.assign(save, { system: { ...sol.star, id: other }, targetId: other })
  save.ship.frameId = planet
  const bodies = vi.fn(lookup.bodies)
  const away = { ...lookup, bodies, star: async () => save.system }
  Object.assign(j, driven, { visited: [other] })
  await expect(read(away)).resolves.toEqual(save)
  bodies.mockClear()
  Object.assign(j, undriven)
  await expect(read(away)).rejects.toThrow(/universe/)
  // The current location alone is enough to refuse, before any visit.
  expect(bodies).toHaveBeenCalledOnce()
})

it('catches damage beyond the first validation slice and cancels before freezing', async () => {
  const { read, save, controller } = fixture()
  save.journal.visited.push(...Array.from({ length: 2048 }, (_, i) => 'world/' + i), 'earth')
  await expect(read()).rejects.toThrow(/Invalid/)
  const pending = read()
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})
