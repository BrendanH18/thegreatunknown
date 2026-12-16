import { expect, it } from 'vitest'
import { createRandom } from '../../src/core/random'
import { arrivalTime } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { telemetry, zeroControls } from '../../src/flight/telemetry'
import { createProgression, createSaveStore, loadRecords, quoteJump } from '../../src/game'
import { createEphemeris } from '../../src/physics'
import { proposeBinary, stabilityLimits } from '../../src/universe/companions'
import { flightBinary } from '../../src/universe/flightBinary'
import { formSystem, formUnknownStart } from '../../src/universe/formation'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

const id = 'gen/1/11,0,1/1'
const child = id + '/binary/b'
const signal = new AbortController().signal
function open(mode: 'sandbox' | 'unknown' = 'sandbox') {
  return createVoyage(
    mode,
    0,
    createRandom(0),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    signal,
  )
}

it('keeps the disk and the single catalogue address in either visit order', async () => {
  const first = await open()
  const second = await open()
  try {
    const cell = await first.cell(11, 0, 1)
    // A hypothetical observation for the adjacent dwarf grants no flight body.
    const single = cell.find((s) => s.id === 'gen/1/11,0,1/0')!
    const ordinary = formSystem(single, createRandom(0))
    const hypothetical = proposeBinary(ordinary, createRandom(0))
    expect(first.system(single)).toEqual(ordinary.system)
    expect(await first.body(hypothetical.secondary.id, signal)).toBeNull()
    const star = cell.find((s) => s.id === id)!
    const system = first.system(star)
    const disk = formSystem(star, createRandom(0))
    expect(disk.system.companions).toHaveLength(0)
    expect(system.star).toEqual(disk.system.star)
    expect(system.bodies.slice(0, -1)).toEqual(disk.system.bodies)
    expect(system.companions).toHaveLength(1)
    expect(system.companions[0]!.position).toBe(system.star.position)
    const companion = system.bodies.at(-1)!
    const pair = proposeBinary(disk, createRandom(0))
    expect(companion).toMatchObject({
      kind: 'star',
      parentId: id,
      id: child,
      mass: pair.secondary.mass,
      radius: pair.secondary.radius,
      temperature: pair.secondary.temperature,
      mu: pair.secondary.mu,
    })
    expect(Object.isFrozen(companion.orbit)).toBe(true)
    const orbit = companion.orbit!
    expect(orbit.inclination).toBe(0)
    expect(orbit.eccentricity).toBeLessThan(0.2)
    expect(orbit.meanAnomaly).toBe(pair.orbit.meanAnomaly)
    expect(orbit.periapsis).toBeGreaterThan(pair.orbit.periapsis)
    expect(orbit.periapsis).toBeGreaterThan(pair.primary.roche + pair.secondary.roche)
    const a = orbit.periapsis / (1 - orbit.eccentricity)
    const limit = a * stabilityLimits(pair.stats.massFraction, orbit.eccentricity).primary
    for (const body of disk.system.bodies.slice(1)) {
      const o = body.orbit!
      const far = (o.periapsis * (1 + o.eccentricity)) / (1 - o.eccentricity)
      expect(far).toBeLessThan(0.5 * limit)
    }
    const belt = { parentId: id, inner: a, outer: 2 * a, inclinationRms: 0 }
    const wider = flightBinary({ ...disk, system: { ...disk.system, belt } }, createRandom(0))
    expect(wider.system.bodies.at(-1)!.orbit!.periapsis).toBeGreaterThanOrEqual(20 * belt.outer)

    await second.cell(14, 0, 0)
    const dest = (await second.resolve(id))!
    expect(dest.available).toBe(true)
    expect(JSON.stringify(second.system(dest.star))).toBe(JSON.stringify(system))
    expect(await second.cell(11, 0, 1)).toEqual(cell)
    expect(cell.some((s) => s.id === child)).toBe(false)
    expect(() => second.system(star)).toThrow()
  } finally {
    first.dispose()
    second.dispose()
  }
})

it('authenticates the child as a body only and retires it with its voyage', async () => {
  const v = await open()
  try {
    const system = v.system((await v.resolve(id))!.star)
    expect(await v.body(child, signal)).toEqual(system.bodies.at(-1))
    expect(await v.authority.star(child, signal)).toBeNull()
    expect(await v.resolve(child)).toBeUndefined()
    expect(() => v.system(system.companions[0]!)).toThrow()
    const row = { id: child, systemId: id, landable: false }
    const ids = [child, id, 'sun/binary/b', 'hyg/1/binary/b', id + '/binary', child, child + '/x']
    expect(await v.authority.bodies(ids, signal)).toEqual([
      row,
      { id, systemId: id, landable: false },
      null,
      null,
      null,
      row,
      null,
    ])
    await expect(v.body(child, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  } finally {
    v.dispose()
  }
  await expect(v.body(child, signal)).rejects.toMatchObject({ name: 'AbortError' })
})

it('keeps Sol and the assisted Unknown home single', async () => {
  const v = await open('unknown')
  try {
    expect(v.system(v.sol.star).companions).toHaveLength(0)
    expect(v.system(v.home)).toEqual(formUnknownStart(v.home, createRandom(0)).system)
    expect(await v.body(v.home.id + '/binary/b', signal)).toBeNull()
  } finally {
    v.dispose()
  }
})

it('restores a primary-only disk jump and resolves a new secondary target on reload', async () => {
  const v = await open()
  const game = createProgression('sandbox', 0)
  try {
    const ship = insertion(v.sol, (await v.resolve('sun'))!)
    const tree = createEphemeris(v.sol)
    tree.sample(arrivalTime)
    const nav = {
      warp: 1,
      paused: false,
      rails: false,
      target: null,
      controls: zeroControls(),
      nodes: [],
      trajectory: null,
    }
    const source = telemetry(tree, nav, ship).read(ship, arrivalTime)
    game.advance(source, 0)
    const dest = (await v.resolve(id))!
    const quote = quoteJump(dest.star, game.journal, source)
    const old = formSystem(dest.star, createRandom(0)).system
    const parked = insertion(old, dest)
    const paid = game.act({ type: 'jump', star: dest.star }, source)
    expect(paid).toMatchObject({ accepted: true, jump: { fuelKg: quote.fuelKg } })
    parked.fuel = ship.fuel - quote.fuelKg
    const save = {
      version: 1 as const,
      generatorVersion: 1,
      time: arrivalTime,
      system: old.star,
      ship: parked,
      journal: game.journal,
      targetId: id,
      nodes: [],
    }
    const store = { ...createSaveStore(), load: async () => structuredClone(save) }
    const fresh = await open()
    try {
      expect(await loadRecords(store, fresh.authority, signal)).toEqual(save)
      save.targetId = child
      expect(await loadRecords(store, fresh.authority, signal)).toEqual(save)
      save.targetId = child + '/binary/b'
      await expect(loadRecords(store, fresh.authority, signal)).rejects.toThrow()
    } finally {
      fresh.dispose()
    }
  } finally {
    v.dispose()
    game.dispose()
  }
})
