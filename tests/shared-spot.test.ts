import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { createRandom } from '../src/core'
import type { Job, Voyage } from '../src/core/contracts'
import { starterLayout } from '../src/core/spot'
import { canShareOrbit, checkOrbit, flightSurface, spotOrbit } from '../src/flight/journeyOrbit'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { createTicks } from '../src/flight/ticks'
import { createEventLog, createProgression, readHistory } from '../src/game'
import { createOrbitStepper } from '../src/physics'
import { createPilot } from '../src/ship'
import { createVoyage } from '../src/universe'
import { starsJob } from '../src/universe/stars.worker'

const signal = new AbortController().signal
const active: Voyage[] = []
const seed = 42
const home = 'gen/1/10,-1,1/0'
async function world(starter = false) {
  vi.stubGlobal('fetch', async (path: string) => new Response(readFileSync('public' + path)))
  const voyage = await createVoyage(
    'sandbox',
    seed,
    createRandom(seed),
    {
      submit: async (job: Job) => starsJob(job),
      stats: () => ({}),
      dispose() {},
    },
    signal,
    starter,
  )
  active.push(voyage)
  return voyage
}

afterEach(() => {
  for (const voyage of active.splice(0)) voyage.dispose()
  vi.unstubAllGlobals()
})

it('provides circular parking orbits above air and clear of child spheres', async () => {
  const voyage = await world()
  const sol = voyage.sol
  const destination = (await voyage.resolve('sun'))!
  for (const body of sol.bodies) {
    expect(canShareOrbit(sol, body.id)).toBe(!['phobos', 'deimos'].includes(body.id))
    if (!canShareOrbit(sol, body.id)) continue
    const { ship, time } = spotOrbit(sol, body.id, destination)
    expect(ship.frameId).toBe(body.id)
    checkOrbit(sol, ship, time)
    const r = Math.hypot(ship.position.x, ship.position.y, ship.position.z)
    const speed = Math.hypot(ship.velocity.x, ship.velocity.y, ship.velocity.z)
    expect((speed * speed * r) / body.mu).toBeCloseTo(1, 10)
    if (body.rings) expect(r < body.rings[0] || r > body.rings[1]).toBe(true)
  }
  for (const id of ['phobos', 'deimos', 'missing'])
    expect(() => spotOrbit(sol, id, destination)).toThrow()
})

it.each([true, false])(
  'verifies a remote Sandbox arrival against another layout, assisted %s',
  async (starter) => {
    const live = await world(starter)
    const remote = (await live.resolve(home))!
    const system = live.system(remote.star)
    const body = system.bodies[1]!.id
    expect(body).toContain(starter ? '/start/' : '/disk/')
    expect(live.home.id).toBe('sun')
    const { ship, time } = spotOrbit(system, body, remote)
    const surface = flightSurface(seed)
    const game = createProgression('sandbox', seed, undefined, undefined, home)
    const log = createEventLog({ systemId: 'sun', time })
    const ticks = createTicks(
      ship,
      time,
      createOrbitStepper(system, surface),
      createOrbitStepper(system, surface),
      createPilot(),
      3,
      undefined,
      undefined,
      surface,
    )
    try {
      game.advance(ticks.current(), 0)
      log.observe(home, ticks.current(), game.journal)
      const save = log.snapshot({
        version: 1,
        generatorVersion: 1,
        time,
        system: system.star,
        ship,
        journal: game.journal,
        targetId: body,
        nodes: [],
      })
      expect(game.journal.visited).toEqual([home, body])
      expect(starterLayout(game.journal)).toBe(starter)
      expect(save.events.map((event) => event.kind)).toEqual(['arrival', 'primary'])
      const other = await world(!starter)
      await expect(readHistory(save, other.authority, signal)).resolves.toMatchObject({
        record: save,
      })
      expect(await other.body(body, signal)).toBeNull()
      const wrong = other.system((await other.resolve(home))!.star).bodies[1]!
      await expect(
        readHistory(
          { ...save, snapshot: { ...save.snapshot, targetId: wrong.id } },
          other.authority,
          signal,
        ),
      ).rejects.toThrow()
      expect(await live.body(body, signal)).toEqual(system.bodies[1])
    } finally {
      ticks.dispose()
      game.dispose()
      log.dispose()
    }
  },
)

it('only accepts the actual assisted home, and prepares a dry approach above rotating terrain', async () => {
  const voyage = await world(true)
  const bodyId = home + '/start/p0'
  const [match, forged, mismatched] = await voyage.authority.bodies(
    [bodyId, 'gen/1/11,-1,1/0/start/p0', home + '/disk/p0'],
    signal,
  )
  expect(match).toMatchObject({ id: bodyId, systemId: home, landable: true })
  expect(forged).toBeNull()
  expect(mismatched).toBeNull()
  const system = voyage.system((await voyage.resolve(home))!.star)
  const body = system.bodies[1]!
  // At 2° E the centre reads clear, but a foot reaches rough ground as
  // the skiff tilts. An actual 0.5 m/s descent failed 17 cm from centre.
  const edge = { latitude: 0, longitude: 2 }
  await expect(
    nearSurfaceStart(system, seed, { bodyId, site: edge }, undefined, signal),
  ).rejects.toThrow(/Uneven ground/)
  const site = { latitude: 0, longitude: 3 }
  const start = await nearSurfaceStart(system, seed, { bodyId, site }, undefined, signal)
  try {
    expect(start.map.inspect(body, edge).hazard).toBe('')
    expect(start.map.read(body, start.ship, start.time)).toMatchObject({
      hazard: '',
      eligible: true,
      gap: expect.closeTo(25, 5),
      latitude: expect.closeTo(site.latitude, 7),
      longitude: expect.closeTo(site.longitude, 7),
    })
  } finally {
    start.map.dispose()
  }
})
