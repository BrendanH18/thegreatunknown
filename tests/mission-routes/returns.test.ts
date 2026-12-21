import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { JobPool, Journal, Voyage } from '../../src/core/contracts'
import { emptyMissions } from '../../src/core/missions'
import { emptyShipLog } from '../../src/core/ports'
import { createRandom } from '../../src/core/random'
import { resolveReturns } from '../../src/flight/missionRoutes'
import { createProgression } from '../../src/game'
import { missionOffers } from '../../src/game/missionOffers'
import { dataAward, journalLimit } from '../../src/game/validation'
import { sample } from '../../src/render/precision/route'
import { createVoyage } from '../../src/universe'
import { starsJob } from '../../src/universe/stars.worker'

const signal = new AbortController().signal
const ran = 'hyg/16496'
const pair = 'gen/1/11,0,1/1'
const moon = pair + '/disk/p0/m0'
const jobs: JobPool = { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} }
const voyages: Voyage[] = []
async function open(mode: Journal['mode'] = 'sandbox', pool = jobs) {
  const voyage = await createVoyage(mode, 0, createRandom(0), pool, signal)
  voyages.push(voyage)
  return voyage
}
afterEach(() => {
  for (const voyage of voyages.splice(0)) voyage.dispose()
  vi.unstubAllGlobals()
})

function log(visited: string[], ids: string[]) {
  return {
    ...sample(400_000).session.journal,
    seed: 0,
    objective: 'Survey',
    upgrades: { jump: 3, engine: 3, shield: 3, scanner: 3 },
    visited,
    discoveries: ids.map((bodyId, i) => ({
      bodyId,
      name: 'Survey ' + i,
      time: i - 5,
      first: true,
    })),
    data: ids.reduce((sum, id) => sum + dataAward(id), 0),
  }
}

it('keeps the latest aliases, signed discovery order and verified Sol, HYG and generated addresses', async () => {
  const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
  vi.stubGlobal('fetch', async () => new Response(catalogue))
  const voyage = await open()
  const world = ran + '/disk/p0'
  const gas = pair + '/disk/p5'
  const companion = pair + '/binary/b'
  const j = log(
    ['earth', 'moon', 'mars', ran, world, pair, moon, gas, companion],
    ['earth', 'moon', 'jupiter', world, pair, moon, gas, companion],
  )
  const game = createProgression('sandbox', 0, j)
  try {
    const { flight } = sample(400_000).session
    const before = await resolveReturns(voyage, game.journal, signal)
    // This alias coincides with another body's canonical name.
    expect(game.act({ type: 'rename', id: moon, name: 'Earth' }, flight).accepted).toBe(true)
    const snapshot = structuredClone(game.journal)
    const targets = await resolveReturns(voyage, game.journal, signal)
    expect(targets).toEqual([
      {
        bodyId: gas,
        systemId: pair,
        name: 'Survey 6',
        catalogueName: 'World 6',
        system: 'TGU 11,0,1 1',
      },
      {
        bodyId: moon,
        systemId: pair,
        name: 'Earth',
        catalogueName: 'World 1 a',
        system: 'TGU 11,0,1 1',
      },
      { bodyId: world, systemId: ran, name: 'Survey 3', catalogueName: 'World 1', system: 'Ran' },
      { bodyId: 'moon', systemId: 'sun', name: 'Survey 1', catalogueName: 'Moon', system: 'Sol' },
      { bodyId: 'earth', systemId: 'sun', name: 'Survey 0', catalogueName: 'Earth', system: 'Sol' },
    ])
    expect(before[1]?.name).toBe('Survey 5')
    expect(game.journal).toEqual(snapshot)
    const scene = {
      flight: { ...flight, ship: { ...flight.ship, frameId: 'earth' } },
      journal: game.journal,
      merit: 0,
      ledger: emptyMissions(),
      samples: [],
      shipLog: emptyShipLog(),
    }
    expect(missionOffers(scene, targets).returns.map((row) => row.bodyId)).toEqual([
      gas,
      moon,
      world,
      'moon',
    ])
  } finally {
    game.dispose()
  }
})

it('resolves a visited assignment without a scan and keeps discovery aliases authoritative', async () => {
  const voyage = await open()
  const order = { kind: 'field', bodyId: 'earth', systemId: 'sun' } as const
  const journal = log(['earth'], [])
  const snapshot = structuredClone(journal)
  const target = { bodyId: 'earth', systemId: 'sun', name: 'Earth', system: 'Sol' }
  expect(await resolveReturns(voyage, journal, signal, order)).toEqual([target])
  expect(await resolveReturns(voyage, journal, signal)).toEqual([])
  expect(journal).toEqual(snapshot)
  expect(await resolveReturns(voyage, journal, signal, { ...order, bodyId: 'moon' })).toEqual([])
  expect(
    await resolveReturns(voyage, log(['earth', ran], []), signal, { ...order, systemId: ran }),
  ).toEqual([])
  const renamed = log(['earth'], ['earth'])
  expect(await resolveReturns(voyage, renamed, signal, order)).toEqual([
    { ...target, name: 'Survey 0', catalogueName: 'Earth' },
  ])
})

it('knows the Unknown start without a stellar visit and rejects invented slots and missing arrivals', async () => {
  const voyage = await open('unknown')
  const home = voyage.home.id
  const start = home + '/start/p0'
  const ids = [start, home + '/disk/p0', pair + '/disk/p8', 'earth']
  const j = { ...log([pair, ...ids], ids), mode: 'unknown' as const }
  expect(await resolveReturns(voyage, j, signal)).toEqual([
    {
      bodyId: start,
      systemId: home,
      name: 'Survey 0',
      catalogueName: 'World 1',
      system: voyage.home.name,
    },
  ])
  await expect(resolveReturns(voyage, { ...j, seed: 1 }, signal)).rejects.toThrow(RangeError)
  await expect(resolveReturns(voyage, { ...j, mode: 'sol' }, signal)).rejects.toThrow(RangeError)
})

it('rejects mismatched authorities and stale names without routing to another world', async () => {
  const v = await open()
  const j = log(['earth', 'moon', pair], ['earth', 'moon'])
  const bad = {
    ...v,
    authority: {
      ...v.authority,
      bodies: async () => [
        { id: 'earth', systemId: 'sun', landable: true },
        { id: 'earth', systemId: pair, landable: true },
      ],
    },
  }
  expect(await resolveReturns(bad, j, signal)).toEqual([])
  const pending = resolveReturns(v, j, signal)
  j.discoveries = j.discoveries.map((d) => ({ ...d, name: d.name + ' changed' }))
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect((await resolveReturns(v, j, signal))[0]?.name).toBe('Survey 1 changed')
})

it('batches only the intersection, checks each system once and preserves order across batches', async () => {
  const v = await open()
  const ids = Array.from({ length: 1024 }, (_, i) => 'survey/' + i)
  const visited = ids.filter((_, i) => i % 3)
  const earth = v.sol.bodies.find((b) => b.id === 'earth')!
  const system = vi.fn(() => ({ ...v.sol, bodies: ids.map((id) => ({ ...earth, id })) }))
  const bodies = vi.fn(async (keys: readonly string[], owner: AbortSignal) => {
    expect(owner).toBe(signal)
    expect(keys.length).toBeLessThanOrEqual(256)
    return keys.map((id) => ({ id, systemId: 'sun', landable: true }))
  })
  const voyage = { ...v, system, authority: { ...v.authority, bodies } }
  const result = await resolveReturns(voyage, log(visited, ids), signal)
  const expected = [...visited].reverse()
  expect(result.map((row) => row.bodyId)).toEqual(expected)
  expect(bodies.mock.calls.flatMap(([keys]) => keys)).toEqual(expected)
  expect(bodies.mock.calls.length).toBeLessThan(20)
  expect(system).toHaveBeenCalledOnce()
})

it('allows a close task to interrupt full journals, including sparse or fully cached scans', async () => {
  const v = await open()
  const ids = Array.from({ length: journalLimit }, (_, i) => 'survey/' + i)
  const j = log(ids, ids)
  const bodies = vi.fn(v.authority.bodies)
  const voyage = { ...v, authority: { ...v.authority, bodies } }
  for (const visited of [ids, ['moon'], ids.slice(-1024)]) {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 0)
    await expect(
      resolveReturns(voyage, { ...j, visited }, controller.signal),
    ).rejects.toMatchObject({
      name: 'AbortError',
    })
  }
  expect(bodies).toHaveBeenCalledOnce()
  await expect(resolveReturns(voyage, j, AbortSignal.abort())).rejects.toMatchObject({
    name: 'AbortError',
  })
  expect(bodies).toHaveBeenCalledOnce()
})

it('cancels a shared cell read and lets the next search use the same voyage', async () => {
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const submit = vi.fn<JobPool['submit']>(async (job) => {
    await held
    return starsJob(job)
  })
  const voyage = await open('sandbox', { ...jobs, submit })
  const j = log([pair, moon], [moon])
  const controller = new AbortController()
  try {
    const pending = resolveReturns(voyage, j, controller.signal)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  } finally {
    release()
  }
  expect((await resolveReturns(voyage, j, signal))[0]?.bodyId).toBe(moon)
  expect(submit).toHaveBeenCalledOnce()
})
