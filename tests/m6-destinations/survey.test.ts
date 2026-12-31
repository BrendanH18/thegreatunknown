import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Job, MissionScene, Voyage } from '../../src/core/contracts'
import { emptyShipLog } from '../../src/core/ports'
import { createRandom } from '../../src/core/random'
import { arrivalTime } from '../../src/flight/arrival'
import { survey } from '../../src/flight/atlasRouteStars'
import { insertion } from '../../src/flight/journeyOrbit'
import { surveyDestinations } from '../../src/flight/surveyDestinations'
import { createProgression, quoteJump } from '../../src/game'
import { milestone } from '../../src/game/guide'
import { returnWarning } from '../../src/game/missionLaunch'
import { missionOffers } from '../../src/game/missionOffers'
import { dustRange, scanRange } from '../../src/game/payload'
import { createEphemeris } from '../../src/physics'
import { flightReliefBound } from '../../src/planet/flightGround'
import { starsJob } from '../../src/universe/stars.worker'
import { reading } from '../fixtures/telemetry'

const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
const jobs = { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose() {} }
const signal = new AbortController().signal
const time = arrivalTime + 901.25

beforeEach(() => vi.stubGlobal('fetch', async () => new Response(catalogue)))
afterEach(() => vi.unstubAllGlobals())

const discovery = { bodyId: 'gen/1/0,10,0/0/disk/p0', name: 'World 1', first: true, time: 0 }
const drive = { engine: 0, scanner: 0, shield: 0, jump: 1 }

async function park(voyage: Voyage, id: string) {
  const destination = (await voyage.resolve(id, signal))!
  const system = voyage.system(destination.star)
  const ship = insertion(system, destination, time)
  return reading(system, ship, time, ship.frameId)
}

const voyages = [
  ['unknown', 42, 'gen/1/0,10,0/0', 'TGU 0,10,0 0'],
  ['sandbox', 0, 'gen/1/10,0,0/0', 'TGU 10,0,0 0'],
] as const

it.each(voyages)('%s offers reachable, unpaid survey leads', async (mode, seed, id, name) => {
  const game = createProgression(mode, seed)
  const { journal } = game
  const result = await survey(journal, createRandom(seed), jobs, signal)
  const { voyage } = result
  const home = voyage.home.id
  const start = await park(voyage, home)
  game.advance(start, 0)
  let chart = result.open(home, journal.visited)
  try {
    const before = structuredClone(journal)
    const page = await chart.surveys(time, signal)
    expect(page.focusId).toBe(id)
    expect(page.stars[0]).toMatchObject({ id, name })
    expect(new Set(page.stars.map((s) => s.id)).size).toBe(6)
    expect((await chart.surveys(time, signal)).stars).toEqual(page.stars)
    for (const star of page.stars) {
      expect(star.id).not.toBe(home)
      expect(await voyage.authority.star(star.id, signal)).toEqual(star)
      const arrival = await park(voyage, star.id)
      expect(arrival.primary.body.parentId).toBe(star.id)
      expect(arrival.primary.body.kind).not.toBe('star')
      expect(arrival.altitude).toBeGreaterThan(0)
      expect(arrival.altitude).toBeLessThanOrEqual(dustRange(arrival.primary.body))
      expect(arrival.altitude).toBeLessThanOrEqual(scanRange(journal.upgrades.scanner))
    }
    expect(journal).toEqual(before)
    const star = page.stars[0]!
    if (mode === 'unknown') {
      expect(quoteJump(star, journal, start).blocked).toMatch(/Unlock/)
      expect(game.act({ type: 'scan' }, start).accepted).toBe(true)
      game.advance(start, 4)
      expect(game.act({ type: 'collect' }, start).accepted).toBe(true)
      expect(game.act({ type: 'upgrade', item: 'jump' }, start).accepted).toBe(true)
    }
    const fare = quoteJump(star, journal, start)
    expect(fare.blocked).toBeNull()
    expect(game.act({ type: 'jump', star }, start)).toMatchObject({
      accepted: true,
      jump: { fuelKg: fare.fuelKg, cooldownSeconds: fare.afterJumpSeconds },
    })
    chart.dispose()
    chart = result.open(star.id, journal.visited)
    const arrival = await park(voyage, star.id)
    expect(arrival.primary.body).toMatchObject({ id: id + '/disk/p0', name: 'World 1' })
    expect((await chart.surveys(time, signal)).stars).not.toContainEqual(star)
    expect(quoteJump(page.stars[1]!, journal, arrival).blocked).toMatch(/cooling/)
    const { resources, data } = journal
    expect(game.act({ type: 'scan' }, arrival).accepted).toBe(true)
    game.advance(arrival, 4)
    expect(game.act({ type: 'collect' }, arrival).accepted).toBe(true)
    expect(game.act({ type: 'collect' }, arrival).accepted).toBe(false)
    expect(journal).toMatchObject({ resources: resources + 2, data: data + 4 })
    chart.dispose()
    chart = result.open(home, journal.visited)
    expect((await chart.surveys(time, signal)).stars).not.toContainEqual(star)
  } finally {
    chart.dispose()
    voyage.dispose()
    game.dispose()
  }
})

it('reads on past the first 32 stars once a pilot has used them', async () => {
  const game = createProgression('unknown', 42)
  const journal = { ...game.journal, visited: [] as string[] }
  const { voyage, open, stars } = await survey(journal, createRandom(42), jobs, signal)
  const chart = open(voyage.home.id, [])
  try {
    const modelled = stars.filter((s) => s.id.startsWith('gen/')).map((s) => s.id)
    const order: string[] = []
    let page = await chart.surveys(time, signal)
    for (; page.stars.length && order.length < 100; page = await chart.surveys(time, signal)) {
      for (const { id } of page.stars) order.push(id)
      journal.visited = [...order]
    }
    const places = order.map((id) => modelled.indexOf(id))
    expect(places).toEqual(places.toSorted((a, b) => a - b))
    expect(places.some((i) => i >= 32)).toBe(true)
    expect(page.description).toBe('No new targets left · Try Regions')
    // The objective names Regions well before the list can run out.
    expect(milestone({ ...journal, discoveries: [discovery], upgrades: drive })).toBe(
      'Maps → Galaxy → Browse stars → Survey targets or Regions',
    )
  } finally {
    chart.dispose()
    voyage.dispose()
    game.dispose()
  }
})

it('leaves out fieldwork where no ship could land and take off again', async () => {
  const game = createProgression('unknown', 42)
  const { voyage } = await survey(game.journal, createRandom(42), jobs, signal)
  try {
    const flight = await park(voyage, voyage.home.id)
    const system = voyage.system(voyage.home)
    const tree = createEphemeris(system)
    tree.sample(time)
    const offers = (name: string, mode: 'unknown' | 'sandbox', jump: number) => {
      const primary = tree.sources.find((s) => s.body.name === name)!
      const { id } = primary.body
      const ship = { ...flight.ship, frameId: id, fuel: 18_000 }
      const scene: MissionScene = {
        flight: {
          ...flight,
          sources: tree.sources,
          primary,
          ship,
          reliefBound: flightReliefBound(primary.body),
        },
        journal: {
          ...game.journal,
          mode,
          visited: [id],
          discoveries: [{ ...discovery, bodyId: id }],
          upgrades: { ...drive, jump },
        },
        shipLog: emptyShipLog(),
        samples: [],
        merit: 0,
        ledger: { active: null, reports: [] },
      }
      const { local } = missionOffers(scene, [])
      return local.some((o) => o.kind === 'field') && (returnWarning(scene) || 'offered')
    }
    // To orbit can manage neither world. Upgrades and two short jumps get
    // a ship off the lighter one. Say so before the pilot accepts.
    expect(offers('World 2', 'unknown', 0)).toContain('Fit Engine 2 and Jump drive 3')
    expect(offers('World 6', 'unknown', 0)).toBe(false)
    expect(offers('World 6', 'unknown', 3)).toBe(false)
  } finally {
    voyage.dispose()
    game.dispose()
  }
})

it('checks both survey ranges on arrival and rejects stellar parking and unavailable stars', async () => {
  const game = createProgression('sandbox', 0)
  const { voyage } = await survey(game.journal, createRandom(0), jobs, signal)
  try {
    const destination = (await voyage.resolve(voyages[1][2]))!
    const { star } = destination
    const { bodies } = voyage.system(star)
    const host = bodies[0]!
    const planet = {
      ...bodies[1]!,
      atmosphere: {
        top: 550_100,
        density: 1,
        scaleHeight: 50_000,
        pressure: 100_000,
        composition: 'Test',
      },
    }
    const empty = { star, companions: [], bodies: [host] }
    const high = { ...empty, bodies: [host, planet] }
    expect(insertion(empty, destination, time).frameId).toBe(star.id)
    expect(insertion(high, destination, time).frameId).toBe(planet.id)
    const stock = createProgression('sol', 0)
    const find = (override: Partial<Voyage>, journal = game.journal) =>
      surveyDestinations({ ...voyage, ...override }, [star], 'sun', journal, time, signal)
    expect(await find({ system: () => empty })).toEqual([])
    expect(dustRange(planet)).toBe(651_000)
    expect(await find({ system: () => high }, stock.journal)).toEqual([star])
    const deep = { ...planet, atmosphere: { ...planet.atmosphere, top: 960_100 } }
    const system = () => ({ ...empty, bodies: [host, deep] })
    expect(await find({ system }, stock.journal)).toEqual([])
    expect(await find({ system })).toEqual([star])
    stock.dispose()
    expect(await find({ resolve: async () => ({ ...destination, available: false }) })).toEqual([])
    const missing = { ...destination, startId: 'missing' }
    expect(await find({ resolve: async () => missing })).toEqual([])
    const offline = () => Promise.reject(Error('offline'))
    await expect(find({ resolve: offline })).rejects.toThrow('offline')
  } finally {
    voyage.dispose()
    game.dispose()
  }
})

it('rechecks visits, scans and samples on the same atlas and rejects a changed read', async () => {
  const game = createProgression('sandbox', 0)
  const journal = { ...game.journal }
  const result = await survey(journal, createRandom(0), jobs, signal)
  const chart = result.open('sun', [])
  try {
    const { stars } = await chart.surveys(time, signal)
    const first = stars[0]!.id
    const bodyId = (await park(result.voyage, first)).ship.frameId
    const read = () => chart.surveys(time, signal)
    journal.visited = [first]
    expect((await read()).focusId).toBe(stars[1]!.id)
    journal.visited = []
    journal.discoveries = [{ bodyId, name: 'Renamed', time, first: true }]
    expect((await read()).stars).not.toContainEqual(stars[0])
    journal.discoveries = []
    journal.sampled = [bodyId]
    expect((await read()).stars).not.toContainEqual(stars[0])
    journal.sampled = []
    const stale = read()
    await Promise.resolve()
    journal.visited = [first]
    await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
    const refitting = read()
    await Promise.resolve()
    journal.upgrades = { ...journal.upgrades, scanner: 0 }
    await expect(refitting).rejects.toMatchObject({ name: 'AbortError' })
    const superseded = read()
    const active = read()
    await expect(superseded).rejects.toMatchObject({ name: 'AbortError' })
    expect((await active).focusId).toBe(stars[1]!.id)
    const closing = read()
    chart.dispose()
    await expect(closing).rejects.toMatchObject({ name: 'AbortError' })
    await expect(read()).rejects.toMatchObject({ name: 'AbortError' })
    expect(chart.stats()).toMatchObject({ disposed: true, pending: false, queued: false })
  } finally {
    chart.dispose()
    result.voyage.dispose()
    game.dispose()
  }
})
