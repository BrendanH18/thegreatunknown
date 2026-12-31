import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type { FlightPlayer } from '../src/cloud/player'
import { arrivalTime, arrive, circularStart } from '../src/flight/arrival'
import { flightProgress } from '../src/flight/flightProgress'
import { restoredShip } from '../src/flight/journeyOrbit'
import { overBudget } from '../src/flight/planning'
import { verifyFlight } from '../src/game/flightRecord'
import { flightWarning } from '../src/game/guide'
import { previewFlight } from '../src/game/saveDetails'
import { createShip } from '../src/ship'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

const sol = solarSystem()
const earth = sol.bodies.find((body) => body.id === 'earth')!
const moon = sol.bodies.find((body) => body.id === 'moon')!
afterEach(() => vi.unstubAllGlobals())

test.each([
  [moon, 13_000, /terrain/],
  [earth, 75_000, /atmosphere/],
] as const)(
  'the flight status and checkpoint agree at low altitude above %s',
  (body, altitude, reason) => {
    const ship = circularStart(body, arrivalTime, altitude, 0, 0, 90)
    const run = openJourney(sol, 1, 'sol', { ship, time: arrivalTime })
    try {
      expect(run.log.saveProblem()).toMatch(reason)
      expect(() => run.log.checkpoint()).toThrow(reason)
    } finally {
      run.close()
    }
  },
)

test.each([15_000, 17_000])(
  'a circular Moon orbit at %i m can advance the recovery point',
  (height) => {
    const ship = circularStart(moon, arrivalTime, height, 0, 0, 90)
    const run = openJourney(sol, 1, 'sol', { ship, time: arrivalTime })
    try {
      const { t, log } = run
      const finish = arrivalTime + t.current().orbit.period!
      for (let step = 0; t.current().time < finish && step < 1000; step++) {
        if (t.current().warp !== 1000) t.warp(1000)
        run.play.step(1 / 60)
        log.switched()
        if (step % 30 === 0) {
          const { record, approach } = log.checkpoint()
          expect(approach).toBe(false)
          expect(restoredShip(sol, record)).toEqual(ship)
        }
      }
      expect(t.current().time).toBeGreaterThanOrEqual(finish)
      expect(t.endCause).toBeFalsy()
    } finally {
      run.close()
    }
  },
)

test.each([
  [moon, 190_000, -1750, 60, true],
  [moon, 190_000, 1750, 60, true],
  [moon, 190_000, 3000, 60, 'unchecked'],
  [moon, 190_000, -3000, 0, true],
  [earth, 400_000, 0, 7300, true],
] as const)(
  'check future ground and air contact in %s flight at %i m with radial speed %i',
  (body, height, radial, across, expected) => {
    const ship = createShip(body.id, {
      position: { x: body.radius + height, y: 0, z: 0 },
      velocity: { x: radial, y: across, z: 0 },
    })
    const run = openJourney(sol, 1, 'sol', { ship, time: arrivalTime })
    try {
      const { approach, record } = run.log.checkpoint()
      expect(approach).toBe(expected)
      expect(!!flightWarning(run.t.current())).toBe(expected === true)
      expect(previewFlight(record, approach)?.location).toBe(
        expected === 'unchecked' ? 'In flight near ' + body.name : body.name + ' approach',
      )
      expect(restoredShip(sol, record)).toEqual(ship)
    } finally {
      run.close()
    }
  },
)

test('an outbound return through the Moon’s orbital band cannot advance the clear checkpoint', () => {
  const ship = createShip(earth.id, {
    position: { x: earth.radius + 400_000, y: 0, z: 0 },
    velocity: { x: 3000, y: 10_380, z: 0 },
  })
  const run = openJourney(sol, 1, 'sol', { ship, time: arrivalTime })
  try {
    const orbit = run.t.current().orbit
    expect(orbit.apoapsis).toBeGreaterThan(moon.orbit!.periapsis)
    expect(orbit.periapsis).toBeLessThan(earth.radius)
    expect(run.log.checkpoint().approach).toBe('unchecked')
  } finally {
    run.close()
  }
})

test('a manual countdown saves the actual approach and unarmed plan until ignition', async () => {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const signal = new AbortController().signal
  const voyage = await openVoyage('sol', 1, signal)
  // The burn would raise periapsis out of the atmosphere. A reload must
  // still retain the earlier checkpoint because the burn may never happen.
  const ship = createShip(earth.id, {
    position: { x: earth.radius + 400_000, y: 0, z: 0 },
    velocity: { x: 0, y: 7300, z: 0 },
  })
  const { t, play, log, close } = openJourney(sol, 1, 'sol', { ship, time: arrivalTime })
  try {
    const nodes = [
      { time: arrivalTime + 60, prograde: 400, normal: 0, radial: 0 },
      { time: arrivalTime + 120, prograde: 0, normal: 1, radial: 0 },
    ]
    // A burn aim is valid without a selected body. A saved target hold is not.
    t.select(null)
    play.dispatch({ type: 'panel', panel: 'orbit' })
    play.dispatch({ type: 'burn', nodes })
    for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
    play.dispatch({ type: 'execute' })
    const phase = () => t.planning.display.guidance?.phase
    for (const expected of ['aligning', 'waiting', 'burning']) {
      play.step(1 / 60)
      for (let i = 0; i < 3600 && phase() !== expected; i++) play.step(1 / 60)
      expect(phase()).toBe(expected)
      expect(log.problem()).toMatch(/abort the burn/)
      if (expected === 'burning') {
        expect(log.saveProblem()).toMatch(/abort the burn/)
        expect(() => log.checkpoint()).toThrow(/abort the burn/)
        break
      }
      expect(log.saveProblem()).toBe('')
      const live = structuredClone(t.ship)
      const { record, approach } = log.checkpoint()
      const verified = await verifyFlight(record, voyage.authority, signal)
      expect(approach).toBe(true)
      expect(verified.voyage.snapshot).toMatchObject({
        time: t.current().time,
        targetId: null,
        nodes,
      })
      expect(restoredShip(sol, verified)).toEqual({ ...live, hold: 'manual' })
      expect(t.ship).toEqual(live)
      expect(phase()).toBe(expected)
    }
  } finally {
    close()
    voyage.dispose()
  }
})

test('Collect queues the countdown checkpoint before verification or a same-task reload', async () => {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const signal = new AbortController().signal
  const voyage = await openVoyage('sol', 1, signal)
  const { game, t, play, log, close } = openJourney(sol, 1, 'sol', arrive(earth, false))
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  const header = { mode: 'sol' as const, seed: 1, time: arrivalTime, revision: 1 }
  const write = vi.fn<FlightPlayer['archive']['write']>(async () => ({ ...header, revision: 2 }))
  const capture = vi.fn<FlightPlayer['autosave']['write']>().mockResolvedValue(true)
  const player = {
    current: () => true,
    keptSeparate: () => false,
    flushSync: vi.fn(),
    archive: { write },
    autosave: { prepare: vi.fn(), write: capture, clear: vi.fn().mockResolvedValue(undefined) },
  }
  let progress: ReturnType<typeof flightProgress> | undefined
  try {
    const nodes = [{ time: arrivalTime + 2700, prograde: 10, normal: 0, radial: 0 }]
    t.select('earth')
    play.dispatch({ type: 'panel', panel: 'orbit' })
    play.dispatch({ type: 'burn', nodes })
    for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
    play.dispatch({ type: 'execute' })
    t.warp(1)
    play.dispatch({ type: 'scan' })
    for (let i = 0; i < 300; i++) {
      play.step(1 / 60)
      play.present(0, 1 / 60)
      log.observe()
    }
    expect(t.planning.display.guidance?.phase).toMatch(/aligning|waiting/)
    expect(game.journal.data).toBe(4)
    // The survey is already in the slot. Navigation can discard any work
    // queued behind the first archive request, including an exit handler.
    progress = flightProgress(
      player as unknown as FlightPlayer,
      t,
      game,
      log,
      vi.fn(),
      { voyage, time: t.current().time, verifyPrevious: vi.fn() },
      { header, revision: 1, replacing: false },
      false,
    )
    play.dispatch({ type: 'collect' })
    log.observe()
    progress.observe()
    expect(write).toHaveBeenCalledOnce()
    expect(capture).toHaveBeenCalledBefore(write)
    const [, record, , , options] = write.mock.calls[0]!
    expect(options?.commitId).toBeTruthy()
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      record,
      1,
      false,
      options!.commitId,
      undefined,
      {},
    )
    progress.preserve()
    progress.dispose()
    expect(capture).toHaveBeenCalledOnce()
    await progress.flush()
    expect(player.autosave.clear).not.toHaveBeenCalled()
    const verified = await verifyFlight(capture.mock.calls[0]![0], voyage.authority, signal)
    expect(verified.voyage.snapshot).toMatchObject({
      nodes,
      targetId: 'earth',
      ship: { hold: 'manual' },
      journal: { sampled: ['earth'], data: 4, resources: 2 },
    })
  } finally {
    progress?.dispose()
    close()
    voyage.dispose()
  }
})

test('a draft over budget stays editable and the entire flight still round-trips without it', async () => {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const signal = new AbortController().signal
  const voyage = await openVoyage('sol', 1, signal)
  const { game, t, play, log, close } = openJourney(sol, 1, 'sol', arrive(earth, false))
  try {
    const nodes = [
      { time: arrivalTime + 1000, prograde: 10, normal: 0, radial: 0 },
      { time: arrivalTime + 86400, prograde: 6080, normal: 0, radial: 0 },
    ]
    expect(t.planning.edit(nodes, arrivalTime)).toBe('')
    expect(log.snapshot().voyage.snapshot.nodes).toEqual(nodes)
    play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    for (let i = 0; i < 180; i++) play.step(1 / 60)
    play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
    t.select('earth')
    expect(game.act({ type: 'scan' }, t.current()).accepted).toBe(true)
    for (let i = 0; i < 300; i++) {
      play.step(1 / 60)
      game.advance(t.current(), 1 / 60)
      log.observe()
    }
    expect(game.act({ type: 'collect' }, t.current()).accepted).toBe(true)
    log.observe()
    t.select('moon')
    expect(log.problem()).toBe(overBudget)
    expect(log.saveProblem()).toBe('')
    const saved = await verifyFlight(log.snapshot(), voyage.authority, signal)
    expect(saved.voyage.snapshot).toMatchObject({
      nodes: [],
      targetId: 'moon',
      journal: { sampled: ['earth'], data: 4, resources: 2 },
      ship: { fuel: t.ship.fuel },
    })
    expect(t.ship.fuel).toBeLessThan(17985)
    expect(t.nav.nodes).toEqual(nodes)
    expect(t.planning.validate(t.current().time)).toBe(overBudget)
    expect(t.planning.edit(nodes, t.current().time)).toBe(overBudget)
    expect(t.planning.edit(nodes.slice(0, 1), t.current().time)).toBe('')
    expect(log.snapshot().voyage.snapshot.nodes).toEqual(nodes.slice(0, 1))
    t.ship.hold = 'pilot'
    expect(() => log.snapshot()).toThrow(/abort the burn/)
  } finally {
    close()
    voyage.dispose()
  }
})
