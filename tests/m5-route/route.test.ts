import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AtlasQuery, AtlasSample, Dispatch, Job } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { createAtlasRoute } from '../../src/flight/atlasRoute'
import { survey } from '../../src/flight/atlasRouteStars'
import { sample } from '../../src/render/precision/route'
import { createAtlas } from '../../src/ui'
import { solarSystem } from '../../src/universe'
import { starsJob } from '../../src/universe/stars.worker'

vi.mock('../../src/ui', () => ({ createAtlas: vi.fn() }))

const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
const signal = new AbortController().signal
const primary = 'gen/1/0,10,0/1'
const jobs = { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose() {} }
const wait = { interval: 5, timeout: 3000 }

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response(catalogue))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function setup() {
  let view: AtlasSample
  let send: Dispatch
  vi.mocked(createAtlas).mockImplementation((_, dispatch) => {
    send = dispatch
    return {
      update(value) {
        view = value
      },
      refresh() {},
      stats: () => ({}),
      dispose() {},
    }
  })
  const dispatch = vi.fn()
  const { flight: f, journal: j } = sample(400_000).session
  const journal = { ...j, seed: 0, upgrades: { ...j.upgrades, jump: 3 } }
  const flight = { ...f, paused: false, ship: { ...f.ship, frameId: 'earth', fuel: 18000 } }
  const restriction = vi.fn<() => string | null>(() => null)
  const prepare = vi.fn(() => Object.assign(flight, { paused: false, warp: 1, rails: false }))
  const route = createAtlasRoute(
    {} as HTMLElement,
    dispatch,
    solarSystem().star,
    journal,
    createRandom(0),
    jobs,
    () => flight,
    restriction,
    prepare,
  )
  route.visible(true)
  await vi.waitFor(() => expect(view.inspect).toBeDefined(), wait)
  async function browse(query: AtlasQuery) {
    view.browse!.request(query)
    await vi.waitFor(() => expect(view.browse?.busy).toBe(false), wait)
    return view
  }
  function jump(id: string) {
    send({ type: 'jump', star: view.stars!.find((s) => s.id === id)! })
  }
  return { route, read: () => view, browse, jump, dispatch, flight, journal, restriction, prepare }
}

it('matches the resolver for every local catalogue star and generated star', async () => {
  const { route, read, browse } = await setup()
  try {
    const view = read()
    for (const star of view.stars!) {
      const { destination } = await view.inspect!(star.id, signal)
      expect(view.canVisit!(star), star.name).toBe(destination.available)
    }
    const ran = view.stars!.find((s) => s.id === 'hyg/16496')!
    expect(view.canVisit!(ran)).toBe(true)
    expect(view.canVisit!({ ...ran })).toBe(false)
    expect(view.canVisit!(view.stars!.find((s) => s.id === 'hyg/32263')!)).toBe(false)
    const visits = await browse({ kind: 'visits', page: 0 })
    expect(visits.canVisit!(visits.stars![0]!)).toBe(true)
  } finally {
    route.dispose()
  }
})

it.each([
  { paused: true, warp: 1, rails: false },
  { paused: true, warp: 1, rails: true },
  { paused: false, warp: 2, rails: false },
  { paused: true, warp: 1000, rails: true },
])('prepares only the reviewed star at $warp× (paused $paused)', async (clock) => {
  const { route, read, jump, dispatch, flight, prepare } = await setup()
  try {
    Object.assign(flight, clock)
    const view = read()
    await vi.waitFor(() => expect(view.quote(primary)?.preparation).toContain('1×'), wait)
    expect(view.quote(primary)?.blocked).toBeNull()
    view.prepareJump!('sun')
    jump(primary)
    expect(dispatch).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(flight).toMatchObject(clock)
    view.prepareJump!(primary)
    view.prepareJump!(primary)
    expect(prepare).toHaveBeenCalledTimes(1)
    expect(view.quote(primary)).toMatchObject({ fuelKg: 500 / 3, blocked: null })
    expect(view.quote(primary)?.preparation).toBeUndefined()
    expect(dispatch).not.toHaveBeenCalled()
    jump(primary)
    expect(route.confirmed(primary)).toBe(true)
    flight.warp = 2
    expect(route.confirmed(primary)).toBe(false)
    expect(prepare).toHaveBeenCalledTimes(1)
  } finally {
    route.dispose()
  }
})

it('reviews a temporary 1× tick before the next automatic coast can accelerate', async () => {
  const { route, read, flight, prepare, dispatch, jump } = await setup()
  try {
    const clock = Object.assign(flight, { warp: 1, autopilotCap: 100_000 })
    prepare.mockImplementation(() => Object.assign(clock, { autopilotCap: 1 }))
    const view = read()
    await vi.waitFor(() => expect(view.quote(primary)?.preparation).toContain('Autopilot'), wait)
    expect(prepare).not.toHaveBeenCalled()
    view.prepareJump!(primary)
    expect(prepare).toHaveBeenCalledOnce()
    expect(view.quote(primary)?.blocked).toBeNull()
    expect(view.quote(primary)?.preparation).toBeUndefined()
    expect(dispatch).not.toHaveBeenCalled()
    clock.autopilotCap = 2
    jump(primary)
    expect(dispatch).not.toHaveBeenCalled()
    expect(view.quote(primary)?.blocked).toContain('Flight changed')
  } finally {
    route.dispose()
  }
})

it('keeps pause and warp when blocked, superseded or no longer safe at review', async () => {
  const { route, read, browse, flight, journal, prepare, restriction } = await setup()
  try {
    flight.paused = true
    flight.warp = 2
    const original = read()
    await vi.waitFor(() => expect(original.quote(primary)?.preparation).toBeTruthy(), wait)
    const lookup = async () => {
      const view = await browse({ kind: 'local' })
      await vi.waitFor(() => expect(view.quote(primary)).toBeTruthy(), wait)
      return view
    }
    const current = await lookup()
    original.prepareJump!(primary)
    restriction.mockReturnValue('Abort the active burn first')
    current.prepareJump!(primary)
    expect(current.quote(primary)?.blocked).toMatch(/Abort/)
    restriction.mockReturnValue(null)
    async function refuses(reason: RegExp) {
      const view = await lookup()
      expect(view.quote(primary)?.blocked).toMatch(reason)
      view.prepareJump!(primary)
    }
    flight.ship.landed = true
    await refuses(/Take off/)
    flight.ship.landed = false
    flight.ship.fuel = 0
    await refuses(/Need/)
    journal.cooldown = 10
    await refuses(/cooling/)
    expect(prepare).not.toHaveBeenCalled()
    expect(flight).toMatchObject({ paused: true, warp: 2 })
  } finally {
    route.dispose()
  }
})

it('keeps the signed cell and slot order across reopen and authenticates each system', async () => {
  const { route, read, browse, dispatch } = await setup()
  try {
    expect(read().description).toBe('4049 local · 27 modelled in 18 cells')
    expect(read().stars).toHaveLength(4076)
    const first = await browse({ kind: 'binaries' })
    expect(first.browse?.focusId).toBe(primary)
    const ids = first.stars!.map((s) => s.id)
    expect(ids).toEqual([
      primary,
      'gen/1/0,0,10/0',
      'gen/1/0,0,10/1',
      'gen/1/0,-11,0/0',
      'gen/1/11,0,1/1',
      'gen/1/0,1,11/1',
      'gen/1/0,1,11/2',
      'gen/1/-1,-12,0/0',
    ])
    for (const id of ids) {
      const { destination, system } = await first.inspect!(id, signal)
      expect(destination.available).toBe(true)
      expect(system?.star.id).toBe(id)
      expect(system?.companions.map((s) => s.id)).toEqual([id + '/binary/b'])
    }
    await expect(first.inspect!(primary + '/binary/b', signal)).rejects.toThrow()
    const pending = first.inspect!(primary, signal)
    route.visible(false)
    route.visible(true)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(first.inspect!(primary, signal)).rejects.toMatchObject({ name: 'AbortError' })
    first.browse!.request({ kind: 'regions' })
    expect(read().browse?.query.kind).toBe('local')
    expect(first.quote(primary)).toBeNull()
    const next = await browse({ kind: 'binaries' })
    expect(next.stars).toEqual(first.stars)
    expect(dispatch).not.toHaveBeenCalled()
  } finally {
    route.dispose()
  }
})

it('separates a pending fare from details, cancellation and the accepted departure', async () => {
  const { route, read, flight, jump, dispatch } = await setup()
  try {
    const view = read()
    expect(view.seed).toBe(0)
    expect(view.time).toBe(flight.time)
    expect(view.quote(primary)).toBeNull()
    const old = view.inspect!(primary, signal)
    const next = view.inspect!('sun', signal)
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    expect((await next).system?.star.id).toBe('sun')
    expect(view.quote(primary)).toMatchObject({ blocked: null, fuelKg: 500 / 3 })
    jump('sun')
    expect(dispatch).not.toHaveBeenCalled()
    jump(primary)
    jump(primary)
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(route.confirmed(primary)).toBe(true)
    flight.ship.fuel -= 1
    expect(route.confirmed(primary)).toBe(false)
  } finally {
    route.dispose()
  }
})

it('shows the home star in badges and visits without changing the saved journal', async () => {
  const { route, read, browse, journal } = await setup()
  try {
    const before = [...journal.visited]
    expect(read().visited.has('sun')).toBe(true)
    const visits = await browse({ kind: 'visits', page: 0 })
    expect(visits.stars!.map((star) => star.id)).toEqual(['sun'])
    expect(journal.visited).toEqual(before)
  } finally {
    route.dispose()
  }
})

it('allows exact observation, switches regions and rejects changed departure conditions', async () => {
  const { route, read, browse, flight, journal, jump, dispatch } = await setup()
  try {
    const exact = await browse({ kind: 'exact', id: 'hyg/71456' })
    expect(exact.browse?.focusId).toBe('hyg/71456')
    const result = await exact.inspect!('hyg/71456', signal)
    expect(result.destination.available).toBe(false)
    expect(result.system).toBeUndefined()
    expect((await browse({ kind: 'regions' })).description).toContain('sampled regions')
    for (const change of [
      () => flight.time++,
      () => flight.ship.fuel--,
      () => journal.upgrades.jump--,
      () => flight.warp++,
      () => journal.cooldown++,
    ]) {
      flight.warp = 1
      route.visible(false)
      route.visible(true)
      const view = read()
      await vi.waitFor(() => expect(view.quote(primary)?.blocked).toBeNull(), wait)
      change()
      jump(primary)
      expect(view.quote(primary)?.blocked).toContain('Reopen')
    }
    expect(dispatch).not.toHaveBeenCalled()
  } finally {
    route.dispose()
  }
})

it('drains a held fallback before the next reader across close, even at Unknown home', async () => {
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const submit = vi.fn(async (job: Job) => {
    if (job.key === '11,0,1') await held
    return starsJob(job)
  })
  const journal = { ...sample(400_000).session.journal, seed: 0, mode: 'unknown' as const }
  const result = await survey(journal, createRandom(0), { ...jobs, submit }, signal)
  const home = result.voyage.home.id
  const chart = result.open(home, [home, home])
  try {
    expect(chart.visits()).toEqual([home])
    expect(home).not.toBe('sun')
    const started = () => submit.mock.calls.some(([job]) => job.key === '11,0,1')
    expect(started()).toBe(false)
    const pending = chart.binaries(signal)
    await vi.waitFor(() => expect(started()).toBe(true), wait)
    chart.dispose()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    const next = result.open(home, [])
    const controller = new AbortController()
    const cancelled = next.inspect(home, controller.signal)
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    const lookup = next.inspect(home, signal)
    expect(next.stats()).toMatchObject({ reading: true, queued: true })
    release()
    expect((await lookup).system?.star.id).toBe(home)
    expect(next.stats()).toMatchObject({ reading: false, queued: false })
    next.dispose()
  } finally {
    release()
    chart.dispose()
    result.voyage.dispose()
  }
})
