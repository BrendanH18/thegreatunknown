import { readFileSync } from 'node:fs'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { defaultSettings } from '../src/core'
import { readingAngle } from '../src/core/missions'
import type { FlightRecord, MissionScene } from '../src/core/contracts'
import { createActions } from '../src/flight/actions'
import { openGame, type Passage } from '../src/flight/journey'
import { flightSurface, restoredShip } from '../src/flight/journeyOrbit'
import { trackFlight } from '../src/flight/journeyRecord'
import { serviceFlight, verifiedService } from '../src/flight/journeyService'
import { createLanding } from '../src/flight/landing'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { pacedSteps } from '../src/flight/pace'
import type { SceneLease } from '../src/flight/sceneBudget'
import { createTicks } from '../src/flight/ticks'
import { createProgression } from '../src/game'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { quoteJump } from '../src/game/jump'
import { surveyCourse } from '../src/game/missionBearing'
import { buildMissionBoard, missionHint } from '../src/game/missionBrief'
import { canCoastForReading, inOrbit, separation } from '../src/game/missionOrbit'
import { createMissionTracker } from '../src/game/missionTracker'
import { createForecast, createOrbitStepper } from '../src/physics'
import { bearingPlan } from '../src/physics/bearingPlan'
import { createPilot } from '../src/ship'
import { createFlightAlert } from '../src/ui'
import { apsisIssue } from '../src/ui/autopilotPrograms'
import { assess, norm } from '../src/ui/orbitPlan'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

const system = solarSystem()
const signal = new AbortController().signal
const seed = 1
const dt = 1 / 60

afterEach(() => vi.unstubAllGlobals())

async function jumpRoute(mode: 'sol' | 'sandbox') {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const voyage = await openVoyage(mode, seed, signal)
  onTestFinished(() => voyage.dispose())
  const destination = (await voyage.resolve('hyg/16496'))!
  expect(destination.available).toBe(true)
  return { voyage, star: destination.star }
}

async function land(
  bodyId: string,
  mode: 'sol' | 'sandbox',
  fuel: number,
  latitude = 0,
  kind: 'survey' | 'shakedown' = 'survey',
) {
  // Borrow just the last 25 m of a practice approach for both ships. The
  // journey supplies the real upgrades, mission tracker and gear contact.
  const site = { latitude, longitude: 0 }
  const start = await nearSurfaceStart(system, seed, { bodyId, site }, undefined, signal)
  const flight = openJourney(system, seed, mode, start)
  onTestFinished(flight.close)
  const { t, ship, play, game } = flight
  const controls = flightControls(flight)
  const missions = t.missions!
  const order = { bodyId, systemId: 'sun', kind } as const
  play.dispatch({ type: 'target', id: bodyId })
  missions.accept(order, t.current(), game.journal, t.ports!.log, [])
  expect(missions.ledger.active).toMatchObject({ ...order, proofs: [] })
  expect(game.journal.upgrades.engine).toBe(mode === 'sol' ? 0 : 3)
  controls.rate(-0.5)
  await controls.until(() => ship.landed, bodyId === 'deimos' ? 300 : 90)
  // Set the tank once on stable support. Every later kg is flown.
  ship.fuel = fuel
  t.refresh(game.journal.upgrades.engine)
  return controls
}

type FlightRun = Pick<ReturnType<typeof openJourney>, 't' | 'ship' | 'play' | 'game' | 'log'>

function flightControls(flight: FlightRun) {
  const { t, play, game, log } = flight
  const bodyId = flight.ship.frameId
  const deck = t.landing!
  const reading = () => deck.view()!.reading
  const rate = (vertical: number) => deck.command({ type: 'rate', vertical, east: 0, north: 0 })
  const missions = t.missions!

  async function until(done: () => boolean, seconds: number) {
    for (let i = 0; i < seconds / dt && !done() && !t.nav.paused; i++) {
      pacedSteps(t, play.step, log.switched, dt)
      if (!t.stats().accepted && deck.local) {
        // Loading the gear solver suspends the simulation clock.
        await new Promise((resolve) => setTimeout(resolve, 2))
        continue
      }
      play.present(1, dt)
      log.observe()
    }
    expect(done(), t.endCause || deck.view()?.message || play.read().message).toBe(true)
  }

  async function launch() {
    deck.command({ type: 'launch' })
    await until(() => reading().gap >= 6, 6)
    expect(deck.view()).toMatchObject({ phase: 'free', mode: 'rate', vertical: 3 })
    deck.command({ type: 'mode', mode: 'ascent' })
    expect(deck.view()).toMatchObject({ refused: true, mode: 'rate' })
    return deck.view()!.message
  }

  async function climb(speed: number) {
    const refusal = await launch()
    deck.command({ type: 'mode', mode: 'level' })
    expect(deck.view()?.mode).toBe('level')
    deck.command({ type: 'throttle', value: 1 })
    await until(() => reading().vertical >= speed, 60)
    deck.command({ type: 'cut' })
    return refusal
  }

  async function survey() {
    deck.command({ type: 'close' })
    play.dispatch({ type: 'scan' })
    expect(game.stats().scanning, play.read().message).toBe(bodyId)
    await until(() => missions.ledger.active?.proofs.length === 1, 5)
    play.dispatch({ type: 'collect' })
    log.observe()
    expect(missions.ledger.active?.proofs).toMatchObject([{ type: 'discover' }, { type: 'dust' }])
    deck.command({ type: 'toggle' })
  }

  const missionScene = () => ({
    flight: t.current(),
    journal: game.journal,
    shipLog: t.ports!.log,
    samples: deck.field.samples,
    ledger: missions.ledger,
    merit: missions.merit,
    landingOpen: deck.active,
    ascending: deck.ascending,
    zeroRates: deck.hovering,
    approaching: deck.approaching,
  })

  async function nextMission(kind: 'shakedown' | 'baseline') {
    await survey()
    expect(missions.file(t.current().time)).toContain('+2 merit')
    const scene = missionScene()
    const offer = buildMissionBoard(scene, [], '', false).offers.find((row) => row.kind === kind)!
    expect(offer).toMatchObject({ bodyId, systemId: 'sun' })
    missions.accept(offer, scene.flight, scene.journal, scene.shipLog, scene.samples)
    expect(missions.ledger.active).toMatchObject({ kind, bodyId, proofs: [] })
  }

  async function leaveMars() {
    deck.command({ type: 'close' })
    play.dispatch({ type: 'panel', panel: 'upgrades' })
    play.dispatch({ type: 'upgrade', item: 'jump' })
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(game.journal).toMatchObject({ data: 2, resources: 1, upgrades: { jump: 1 } })
    expect(t.ship.landed).toBe(true)
    deck.command({ type: 'toggle' })
    await climb(1000)
    const atCut = t.ship.fuel
    expect(t.current().density).toBeGreaterThan(0)
    await until(() => reading().gap >= 131000, 180)
    expect(t.ship.fuel).toBe(atCut)
    expect(t.current().density).toBe(0)
    expect(t.current().altitude).toBeGreaterThan(t.current().reliefBound!)
    expect(log.problem()).toBe('')
    deck.command({ type: 'close' })
  }

  return {
    ...flight,
    deck,
    reading,
    rate,
    until,
    launch,
    climb,
    survey,
    nextMission,
    leaveMars,
    missionScene,
  }
}

it.each(['mars', 'io'])('surveys %s from the pads even when To orbit refuses', async (bodyId) => {
  const { ship, t, log, survey, launch } = await land(bodyId, 'sol', 1500)
  expect(t.current().altitude).toBeGreaterThan(0)
  await survey()
  expect(ship).toMatchObject({ fuel: 1500, landed: true })
  expect(currentRecord(log.snapshot()).missions.active?.proofs).toHaveLength(2)
  await launch()
})

it('flies a stock Moon survey out of a valley and lands with both proofs', async () => {
  const { t, ship, play, game, log, deck, reading, rate, until, launch, survey } = await land(
    'moon',
    'sol',
    1000,
    15,
  )
  expect(t.current().altitude).toBeLessThan(-200)
  deck.command({ type: 'close' })
  play.dispatch({ type: 'scan' })
  expect(game.stats().scanning).toBe('')
  deck.command({ type: 'toggle' })
  await launch()
  rate(10)
  await until(() => reading().gap >= 250, 30)
  rate(0)
  await until(() => Math.abs(reading().vertical) < 0.1, 10)
  expect(t.current().altitude).toBeGreaterThan(0)
  await survey()
  deck.command({ type: 'mode', mode: 'approach' })
  await until(() => reading().gap <= 8.15 && Math.abs(reading().vertical) < 0.08, 45)
  deck.command({ type: 'mode', mode: 'rate' })
  rate(-0.5)
  await until(() => ship.landed, 30)
  expect(ship.integrity).toBe(1)
  expect(ship.fuel).toBeGreaterThan(750)
  const voyage = await openVoyage('sol', seed, signal)
  onTestFinished(() => voyage.dispose())
  const saved = await verifyFlight(log.snapshot(), voyage.authority, signal)
  expect(currentRecord(saved)).toMatchObject({
    surface: { bodyId: 'moon' },
    missions: { active: { proofs: [{ type: 'discover' }, { type: 'dust' }] } },
  })
}, 15000)

it.each([
  [3000, false],
  [4000, true],
] as const)(
  'buys a drive on Mars and checks the return fare after launching with %d kg',
  async (fuel, canReturn) => {
    const { play, game, log, leaveMars, survey } = await land('mars', 'sol', fuel)
    await survey()
    await leaveMars()
    const { star, voyage } = await jumpRoute('sol')
    await verifyFlight(log.snapshot(), voyage.authority, signal)
    const quote = quoteJump(star, game.journal, play.preview())
    expect(quote.blocked).toBeNull()
    expect(quote.availableKg >= 2 * quote.fuelKg).toBe(canReturn)
  },
  15000,
)

// Run the real journey exchange and arrival debit. Replace the devices,
// graphics and storage so the test can fly the adopted journey directly.
vi.mock('../src/cloud/player', () => ({
  createPlayer: () => ({
    current: () => true,
    archive: { inspect: async () => ({ revision: 0 }) },
    autosave: {
      protectExisting() {},
      prepare: async () => null,
      read: async () => ({ id: 'flight' }),
    },
    dispose() {},
  }),
}))
vi.mock('../src/audio/flightSound', () => ({
  mountFlightSound: () => ({
    prepare: () => ({ audio: { dispose() {} }, commit() {} }),
    dispose() {},
  }),
}))
vi.mock('../src/flight/earthStream', () => ({ earthDecoder: () => ({ dispose() {} }) }))
vi.mock('../src/flight/view', () => ({
  taskWorker: vi.fn(),
  flightDisplay: () => ({ compact: false, settings: defaultSettings() }),
  openView: async (
    _route: unknown,
    _signal: unknown,
    _fail: unknown,
    passage: Passage,
    _display: unknown,
    lease: SceneLease,
  ) => {
    lease.ticket.cancel()
    return flightView(passage)
  },
}))

let current: FlightRun & { passage: Passage }
function flightView(passage: Passage) {
  const { system, ship, time, landing } = passage
  const record = passage.record && currentRecord(passage.record)
  const missions = createMissionTracker(record?.missions)
  const { mode, seed } = passage.voyage.authority
  const game = createProgression(mode, seed, record?.voyage.snapshot.journal, missions)
  const surface = flightSurface(seed)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const t = createTicks(
    ship,
    time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    game.journal.upgrades.engine,
    beginPrediction,
    record && {
      temperatureK: record.temperatureK,
      shieldKg: record.shieldKg,
      integrity: ship.integrity,
    },
    surface,
    system,
    {
      createLanding,
      ...landing,
      seed,
      missions,
      journal: game.journal,
      ...(record && { shipLog: record.shipLog, expedition: record.expedition }),
    },
  )
  if (passage.departure) t.select(null)
  else if (record) t.select(record.voyage.snapshot.targetId)
  const play = createActions(t, {
    game,
    settings: defaultSettings(),
    isolated: false,
    input: { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose() {} },
    audio: { update() {}, cue() {}, unlock: vi.fn(), stats: () => ({}), dispose() {} },
    focus() {},
    store: () => true,
    diagnostics: () => ({}),
  })
  const log = trackFlight(passage, game, t, play)
  return {
    play,
    ready: () => true,
    canvas: { focus() {} },
    activate() {
      log.adopt()
      current = { passage, ship, game, t, play, log }
    },
    dispose() {
      log.dispose()
      play.dispose()
    },
    redraw() {},
  }
}

async function openFlight(record: FlightRecord) {
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), { hidden: false, querySelector: () => ({ style: {} }) }),
  )
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/catalogue/hyg-4.4.bin')))
  const app = await openGame(signal, (error) => {
    throw error
  })
  onTestFinished(app.dispose)
  return resume(record)
}

async function resume(record: FlightRecord) {
  const autosave = { id: 'flight', savedAt: Date.now(), record: structuredClone(record) }
  await current.passage.exchange({ kind: 'recover', autosave }, signal)
  return flightControls(current)
}

async function jumpAndResume(id: string) {
  const { passage, ship, play, log } = current
  const fuel = ship.fuel
  play.dispatch({ type: 'panel', panel: 'galaxy' })
  expect(play.read().panel).toBe('galaxy')
  expect(log.problem()).toBe('')
  const record = await verifyFlight(log.snapshot(), passage.voyage.authority, signal)
  await passage.exchange({ kind: 'jump', id, record, departure: play.preview }, signal)
  expect(current.passage.system.star.id).toBe(id)
  expect(current.ship.fuel).toBe(fuel - 500)
  expect(current.game.journal.cooldown).toBe(60)
  return resume(current.log.snapshot())
}

it('flies from First light on Mars to Earth with Sea trials active and 5000 kg at launch', async () => {
  const mars = await land('mars', 'sol', 5000)
  await mars.nextMission('shakedown')
  const parked = currentRecord(mars.log.snapshot())
  expect(parked.voyage.snapshot.journal).toMatchObject({
    data: 4,
    resources: 2,
    upgrades: { jump: 0 },
  })
  const restored = await openFlight(parked)
  expect(restored.ship).toMatchObject({ frameId: 'mars', landed: true, fuel: 5000 })
  await restored.leaveMars()
  const fuel = restored.ship.fuel
  const abroad = await jumpAndResume('hyg/16496')
  expect(abroad.ship.fuel).toBe(fuel - 500)
  expect(abroad.game.journal.cooldown).toBe(60)
  await abroad.until(() => abroad.game.journal.cooldown === 0, 61)
  const home = await jumpAndResume('sun')
  expect(home.ship).toMatchObject({ frameId: 'earth', integrity: 1, fuel: fuel - 1000 })
  expect(home.t.missions!.ledger).toEqual(parked.missions)
  expect(home.t.missions!.merit).toBe(2)
  home.play.dispatch({ type: 'target', id: 'earth' })
  home.play.dispatch({ type: 'scan' })
  await home.until(() => home.game.journal.discoveries.length === 2, 5)
  const saved = await verifyFlight(home.log.snapshot(), current.passage.voyage.authority, signal)
  expect(saved.voyage.events.filter((e) => e.kind === 'arrival').map((e) => e.systemId)).toEqual([
    'hyg/16496',
    'sun',
  ])
  expect(saved.voyage.snapshot.journal.discoveries.map((d) => d.bodyId)).toEqual(['mars', 'earth'])
}, 15000)

it.each([600, 1000, 2600])(
  'coasts to free Sandbox service from the Moon with %d kg and Sea trials active',
  async (fuel) => {
    const { t, ship, play, game, log, deck, reading, until, climb } = await land(
      'moon',
      'sandbox',
      fuel,
      0,
      'shakedown',
    )
    const { voyage, star } = await jumpRoute('sandbox')
    // Substitute the view exchange only. Verify the service record, restore
    // the replacement journey and check it against the held source.
    const exchange: Passage['exchange'] = vi.fn<Passage['exchange']>(async (request, signal) => {
      if (request.kind !== 'service') throw Error('Expected Sandbox service')
      const record = await verifiedService(request, voyage, play.read(), signal)
      const start = { ship: restoredShip(system, record), time: record.voyage.snapshot.time }
      const next = openJourney(system, seed, 'sandbox', start, record)
      onTestFinished(next.close)
      request.confirm(next.play.present(1, 0), system, record)
      expect(next.ship.fuel).toBe(18000)
      expect(next.t.missions!.ledger.active).toEqual(t.missions!.ledger.active)
    })
    const passage = { system, voyage, generation: 1, exchange } as Passage
    function refuel() {
      deck.command({ type: 'close' })
      play.dispatch({ type: 'panel', panel: 'menu' })
      return serviceFlight('refuel', passage, game, t, play, log, false, () => true, signal)
    }

    await climb(300)
    const remaining = ship.fuel
    // A valid fare alone cannot clear the journey's terrain check.
    expect(quoteJump(star, game.journal, play.preview()).blocked).toBeNull()
    expect(log.problem()).toMatch(/terrain/)
    expect(await refuel()).toMatch(/terrain/)
    expect(exchange).not.toHaveBeenCalled()
    play.dispatch({ type: 'panel', panel: 'flight' })
    deck.command({ type: 'toggle' })
    await until(() => reading().gap >= 15000, 60)
    expect(ship.fuel).toBe(remaining)
    expect(reading().vertical).toBeGreaterThan(0)
    expect(log.problem()).toBe('')
    expect(await refuel()).toBe('')
    expect(exchange).toHaveBeenCalledOnce()
  },
  15000,
)

it('asks a fast climb to slow before the impact warning names To orbit', async () => {
  const { t, deck, play, until, reading, missionScene } = await land('moon', 'sol', 18_000)
  const alert = createFlightAlert()
  const strip = () => {
    play.assign(missionHint(twoSamples('moon', missionScene())))
    return alert(play.present(1, 0), deck.active, deck.instruments()).warning
  }
  deck.command({ type: 'launch' })
  await until(() => reading().gap >= 6, 10)
  deck.command({ type: 'mode', mode: 'level' })
  deck.command({ type: 'throttle', value: 1 })
  await until(() => reading().vertical >= 90, 60)
  deck.command({ type: 'cut' })
  deck.command({ type: 'close' })
  expect(strip()).toBe('Impact risk · Slow to 60 m/s')
  // Service stays shut below the terrain bound, so the strip can't send a
  // coasting pilot there yet.
  for (const [step, short] of [
    ['Coast clear · Service → Refuel', 'Coast clear'],
    ['Coast until Up is below 30 m/s', 'Coast to Up 30 m/s'],
    ['Landing controls → Manual · Nose east', 'Landing → Manual'],
  ]) {
    play.assign(step!)
    const { warning } = alert(play.present(1, 0), deck.active, deck.instruments())
    expect(warning).toBe('Impact risk · ' + short)
  }
  deck.command({ type: 'toggle' })
  await until(() => reading().vertical < 55, 60)
  deck.command({ type: 'close' })
  expect(t.current().altitude).toBeGreaterThan(0)
  expect(strip()).toBe('Impact risk · Landing → Auto → To orbit')
  deck.command({ type: 'toggle' })
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(deck.view()!.mode).toBe('ascent')
})

async function planSurvey({ t, play, ship }: ReturnType<typeof flightControls>) {
  expect(apsisIssue('apoapsis', 'circularize', t.current())).not.toBe('')
  play.dispatch({ type: 'panel', panel: 'orbit' })
  expect(play.read().panel).toBe('orbit')
  const first = play.present(1, 0).firstBearing
  if (!first) throw Error('Orbit needs the first bearing after reload')
  const node = surveyCourse(t.current(), first)
  expect(node).toBeDefined()
  play.dispatch({ type: 'burn', nodes: [node!] })
  for (let i = 0; i < 1000 && play.read().planner?.state === 'computing'; i++) play.present(1, 0)
  const { planner, flight } = play.present(1, 0)
  const points = flight.trajectory?.points ?? []
  const chart = assess(planner, points, flight.nodes, flight.time, ship.frameId)
  expect(flight.nodes).toEqual([node])
  expect(chart.ready, chart.summary).toBe(true)
  return node!
}

async function turnForSurvey(run: ReturnType<typeof flightControls>) {
  const { t, play, until, ship } = run
  await planSurvey(run)
  const before = ship.fuel
  play.dispatch({ type: 'execute' })
  expect(play.read().planner?.guidance, play.read().message).toBeTruthy()
  await until(() => !play.read().planner?.guidance, 120)
  expect(play.read().message).toContain('Burn complete')
  expect(ship.fuel).toBeLessThan(before)
  const { orbit, primary, reliefBound } = t.current()
  expect(orbit.periapsis).toBeGreaterThan(primary.body.radius + reliefBound!)
  expect(orbit.apoapsis).toBeLessThan(primary.soi)
}

it.each([
  ['titania', 1075],
  ['pluto', 2250],
  ['triton', 2588],
] as const)(
  'keeps the working To orbit climb on %s after buying a drive',
  async (bodyId, fuel) => {
    const { t, deck, play, game, missionScene, until, nextMission, ship } = await land(
      bodyId,
      'sol',
      fuel,
    )
    await nextMission('baseline')
    deck.command({ type: 'close' })
    play.dispatch({ type: 'panel', panel: 'upgrades' })
    play.dispatch({ type: 'upgrade', item: 'jump' })
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(game.journal.upgrades.jump).toBe(1)
    expect(missionHint(missionScene())).toContain('To orbit')
    deck.command({ type: 'toggle' })
    deck.command({ type: 'launch' })
    const launch = t.current().time
    await until(() => t.current().time >= launch + 1.5, 3)
    deck.command({ type: 'mode', mode: 'ascent' })
    expect(deck.ascending, deck.view()?.message).toBe(true)
    const cues = new Set<string>()
    await until(() => {
      if (!deck.ascending) return true
      cues.add(missionHint(missionScene()))
      return false
    }, 1800)
    expect([...cues]).toEqual(['To orbit in progress'])
    expect(missionHint(missionScene())).not.toContain('To orbit in progress')
    expect(t.current().orbit.periapsis).toBeGreaterThan(t.current().primary.body.radius)
    expect(ship.integrity).toBe(1)
  },
  60000,
)

const twoSamples = (bodyId: string, scene: MissionScene): MissionScene => {
  const point = { type: 'sample', bodyId, time: 1 } as const
  const active = {
    kind: 'field',
    bodyId,
    systemId: 'sun',
    started: 0,
    fromId: bodyId,
    reference: null,
    proofs: [
      { ...point, index: 0 },
      { ...point, index: 1 },
    ],
  } as const
  return { ...scene, ledger: { active, reports: [] } }
}

it.each([
  ['deimos', 3],
  ['mimas', 100],
  ['enceladus', 100],
  ['miranda', 100],
] as const)(
  'reaches orbit from %s by following the field mission',
  async (bodyId, limit) => {
    const { t, deck, play, ship, until, launch, reading, missionScene } = await land(
      bodyId,
      'sol',
      18_000,
    )
    const advice = () => missionHint(twoSamples(bodyId, missionScene()))
    const alert = createFlightAlert()
    const strip = () => {
      play.assign(advice())
      return alert(play.present(1, 0), deck.active, deck.instruments()).warning
    }
    expect(advice()).toMatch(/^Launch .*→ Orbit$/)
    expect(await launch()).toBe('No room for a safe orbit')
    if (limit > 3) {
      const speed = Number(/Up (\d+) m/.exec(advice())?.[1])
      expect(speed).toBeGreaterThan(10)
      deck.command({ type: 'mode', mode: 'level' })
      deck.command({ type: 'throttle', value: 1 })
      await until(() => reading().vertical >= speed, 60)
    } else await until(() => t.current().altitude > t.current().reliefBound!, 3000)
    deck.command({ type: 'cut' })
    await until(() => t.current().altitude > t.current().reliefBound!, 3000)
    deck.command({ type: 'close' })
    expect(advice()).toBe('Maps → Orbit → Survey course')
    // The climb falls back or escapes. Say how to leave next to the risk.
    if (t.current().orbit.apoapsis! < t.current().primary.soi)
      expect(strip()).toBe('Impact risk · Orbit → Survey course')
    play.dispatch({ type: 'panel', panel: 'orbit' })
    play.dispatch({ type: 'burn', nodes: [bearingPlan(t.current())!] })
    for (let i = 0; i < 1000 && play.read().planner?.state === 'computing'; i++) play.present(1, 0)
    expect(advice()).toBe('Orbit → Review planned burn')
    play.dispatch({ type: 'execute' })
    expect(play.read().planner?.guidance, play.read().message).toBeTruthy()
    await until(() => !play.read().planner?.guidance, 3600)
    expect(play.read().message).toContain('Burn complete')
    expect(inOrbit(t.current())).toBe(true)
    expect(ship.fuel).toBeGreaterThan(15_000)
  },
  60_000,
)

it('climbs out of Titan in Sandbox at the throttle the mission gives', async () => {
  const { t, deck, play, ship, until, launch, missionScene } = await land(
    'titan',
    'sandbox',
    18_000,
  )
  const advice = () => missionHint(twoSamples('titan', missionScene()))
  expect(advice()).toBe('Launch → Level · Throttle 20% to 120 km')
  expect(await launch()).toBe('Air too dense for assisted ascent')
  deck.command({ type: 'mode', mode: 'level' })
  deck.command({ type: 'throttle', value: 0.2 })
  // Full throttle any sooner spends most of the tank on drag.
  for (const height of [30_000, 51_000, 80_000, 118_000]) {
    await until(() => t.current().altitude >= height, 1500)
    expect(advice(), String(height)).toBe('Level · Throttle 20% to 120 km')
  }
  await until(() => t.current().altitude >= 120_000, 1500)
  deck.command({ type: 'throttle', value: 1 })
  await until(() => advice().startsWith('Cut thrust'), 120)
  deck.command({ type: 'cut' })
  // What is left of the air takes little more. Service opens above it.
  const { orbit, primary } = t.current()
  expect(orbit.apoapsis).toBeGreaterThan(primary.body.radius + 310_000)
  expect(ship).toMatchObject({ integrity: 1 })
  expect(ship.fuel).toBeGreaterThan(1700)
  // A return jump would arrive at Earth. Refuel and finish the climb here.
  await until(() => t.current().altitude > 300_000 && !t.current().density, 900)
  deck.command({ type: 'close' })
  expect(advice()).toBe('Flights → New & saved flights → Service → Refuel')
  ship.fuel = 18_000
  t.refresh(0)
  expect(advice()).toBe('Orbit · Burn sideways at Ap to clear the air')
  play.assign(advice())
  const strip = createFlightAlert()(play.present(1, 0), deck.active, deck.instruments())
  expect(strip.warning).toBe('Impact risk · Orbit · Burn sideways at Ap')
  const { mu, radius } = primary.body
  const { position: p, velocity: v } = ship
  const r = Math.hypot(p.x, p.y, p.z)
  const up = (p.x * v.x + p.y * v.y + p.z * v.z) / r
  const node = {
    time: t.current().time + (0.75 * up * r * r) / mu,
    prograde: 0,
    normal: 1.05 * Math.sqrt(mu / (radius + 550_000)),
    radial: 0,
  }
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes: [node] })
  for (let i = 0; i < 1000 && play.read().planner?.state === 'computing'; i++) play.present(1, 0)
  play.dispatch({ type: 'execute' })
  expect(play.read().planner?.guidance, play.read().message).toBeTruthy()
  await until(() => !play.read().planner?.guidance, 3600)
  expect(inOrbit(t.current())).toBe(true)
  expect(ship.fuel).toBeGreaterThan(8000)
}, 60_000)

it('lets a pilot leave Enceladus after turning for the first bearing', async () => {
  const run = await openFlight(
    JSON.parse(
      readFileSync('tests/fixtures/archive/enceladus-bearing.txt', 'utf8'),
    ) as FlightRecord,
  )
  const { play, t, until, missionScene } = run
  await turnForSurvey(run)
  play.dispatch({ type: 'panel', panel: 'orbit' })
  const departure = { time: t.current().time + 90, prograde: 150, normal: 0, radial: 0 }
  play.dispatch({ type: 'burn', nodes: [departure] })
  for (let i = 0; i < 1000 && play.read().planner?.state === 'computing'; i++) play.present(1, 0)
  play.dispatch({ type: 'execute' })
  expect(play.read().planner?.guidance, play.read().message).toBeTruthy()
  await until(() => !play.read().planner?.guidance, 120)
  expect(play.read().message).toContain('Burn complete')
  expect(t.current().orbit.apoapsis).toBeNull()
  expect(missionHint(missionScene())).toContain('Leaving this moon')
  play.dispatch({ type: 'warp', factor: 100 })
  expect(t.nav.warp, play.read().message).toBe(100)
  await until(() => run.ship.frameId !== 'enceladus', 30)
  expect(run.ship.integrity).toBe(1)
  expect(t.missions!.ledger.active?.proofs).toHaveLength(1)
}, 30000)

function flightInstruments({ play, missionScene, deck }: ReturnType<typeof flightControls>) {
  const alert = createFlightAlert()
  return () => {
    play.assign(missionHint(missionScene()))
    return alert(play.present(1, 0), deck.active, deck.instruments())
  }
}

it('shows the recovery action in the live impact warning after a missed survey turn', async () => {
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/enceladus-bearing.txt', 'utf8'),
  ) as FlightRecord
  const run = await openFlight(record)
  const { play, t, deck, until } = run
  const instruments = flightInstruments(run)
  expect(instruments().warning).toContain('Orbit → Survey course')
  const node = await planSurvey(run)
  play.dispatch({ type: 'panel', panel: 'flight' })
  expect(instruments().warning).toBe('Impact risk · Orbit → Review burn')
  play.dispatch({ type: 'warp', factor: 100 })
  await until(() => t.current().time > node.time + 0.1, 90)
  expect(instruments().message).toBe('Burn missed · Prepare to land')
  await until(() => t.current().time > node.time + 5, 6)
  expect(instruments().warning).toBe('Impact risk · Prepare to land')
  play.dispatch({ type: 'warp', factor: 100 })
  expect(t.nav.warp).toBe(100)
  play.dispatch({ type: 'warp', factor: 1000 })
  expect(t.nav.warp).toBe(100)
  await until(() => t.nav.warp === 1, 40)
  expect(t.current().clearance ?? t.current().altitude).toBeGreaterThan(4000)
  play.dispatch({ type: 'warp', factor: 2 })
  expect(t.nav.warp).toBe(1)
  const slow = t.current().time
  await until(() => t.current().time > slow + 6, 7)
  expect(instruments().warning).toBe('Impact risk · Landing controls → Approach')
  deck.command({ type: 'toggle' })
  deck.command({ type: 'mode', mode: 'approach' })
  await until(() => deck.view()?.message === 'Hover · take control to land', 420)
  run.rate(-0.5)
  await until(() => run.ship.landed, 60)
  expect(run.ship.integrity).toBe(1)
  expect(t.missions!.ledger.active?.proofs).toHaveLength(1)
}, 30000)

it('keeps the survey route while Rate coasts through a climb with the deck closed', async () => {
  const run = await land('enceladus', 'sol', 18000, -30)
  const { t, play, deck, rate, launch, nextMission, until, reading } = run
  const instruments = flightInstruments(run)
  await nextMission('baseline')
  await launch()
  rate(10)
  deck.command({ type: 'close' })
  await until(() => reading().gap > 300 && t.current().altitude > 0, 180)
  play.dispatch({ type: 'scan' })
  await until(() => t.missions!.ledger.active?.proofs.length === 1, 6)
  const receipt = t.current().time
  await until(() => t.current().time > receipt + 6, 7)
  expect(instruments().message).toContain('Surface assist on')
  deck.command({ type: 'toggle' })
  rate(0)
  deck.command({ type: 'close' })
  await until(() => t.current().time > receipt + 12, 7)
  expect(reading().vertical).toBeGreaterThan(0)
  expect(deck.hovering).toBe(true)
  expect(instruments()).toMatchObject({
    throttle: 0,
    critical: false,
    message: '',
    warning: 'Impact risk · Landing controls → Approach',
  })
}, 15000)

async function firstBearing(
  bodyId: string,
  latitude: number,
  speed: number,
  mode: 'sol' | 'sandbox' = 'sol',
) {
  const moon = await land(bodyId, mode, 18000, latitude)
  await moon.nextMission('baseline')
  const { deck, play, t, log, ship, game, climb, until, reading } = await openFlight(
    moon.log.snapshot(),
  )
  expect(ship).toMatchObject({ landed: true, fuel: 18000 })
  deck.command({ type: 'close' })
  play.dispatch({ type: 'scan' })
  expect(game.stats().scanning).toBe('')
  expect(t.missions!.ledger.active?.proofs).toEqual([])
  deck.command({ type: 'toggle' })
  if (bodyId === 'deimos') {
    deck.command({ type: 'launch' })
    await until(() => reading().gap >= 89, 60)
    deck.command({ type: 'cut' })
  } else {
    expect(await climb(speed)).toContain('No room for a safe orbit')
    await until(() => reading().gap >= 3000, 180)
  }
  deck.command({ type: 'close' })
  play.dispatch({ type: 'scan' })
  expect(game.stats().scanning).toBe(bodyId)
  await until(() => t.missions!.ledger.active?.proofs.length === 1, 5)
  return resume(log.snapshot())
}

async function interruptTurn(run: ReturnType<typeof flightControls>, percent: number) {
  const { t, play, until } = run
  await planSurvey(run)
  play.dispatch({ type: 'execute' })
  await until(() => play.read().planner?.guidance?.phase === 'burning', 120)
  // Use the settled ignition time, excluding the long coast and alignment.
  const { ignition, duration } = play.read().planner!.guidance!
  await until(() => t.current().time >= ignition + (duration * percent) / 100, 30)
  expect(play.read().planner?.guidance?.phase).toBe('burning')
  play.dispatch({ type: 'abortBurn' })
  expect(play.read().message).toContain('Burn aborted')
}

it.each([
  { bodyId: 'mimas', latitude: 0, speed: 30, percent: 100 },
  { bodyId: 'enceladus', latitude: -30, speed: 100, percent: 88 },
  { bodyId: 'enceladus', latitude: -30, speed: 100, percent: 92 },
  { bodyId: 'mimas', latitude: 0, speed: 30, percent: 98 },
])(
  'keeps the scan cue on the coasting strip over $bodyId after $percent% of the turn',
  async ({ bodyId, latitude, speed, percent }) => {
    const run = await firstBearing(bodyId, latitude, speed, percent === 100 ? 'sandbox' : 'sol')
    const { play, t, until, game } = run
    const instruments = flightInstruments(run)
    const strip = () => {
      const { message, warning } = instruments()
      return message || warning || play.read().assignment || ''
    }
    const first = structuredClone(play.present(1, 0).firstBearing!)
    if (percent === 100) await turnForSurvey(run)
    else await interruptTurn(run, percent)
    play.dispatch({ type: 'warp', factor: 100 })
    expect(t.nav.warp).toBe(100)
    const angle = () => separation(t.current(), first)
    await until(() => angle() >= 44, 80)
    expect(strip()).not.toMatch(/scan/i)
    await until(() => angle() >= 49.2, 80)
    if (percent === 100) {
      // A complete burn leaves the path clear at first. The forecast
      // changes twice while the pilot is still coasting at 100×.
      expect(strip()).toContain('Return to 1× to scan')
      await until(() => angle() >= 55, 10)
      expect(strip()).toBe('Terrain risk · Return to 1× to scan')
      play.dispatch({ type: 'target', id: 'saturn' })
      await until(() => strip() === 'Terrain risk · Target this world to scan', 2)
      play.dispatch({ type: 'target', id: bodyId })
      await until(() => strip() === 'Terrain risk · Return to 1× to scan', 2)
      await until(() => angle() >= 68, 10)
    }
    expect(t.current().warp).toBe(100)
    expect(strip()).toBe('Impact risk · Return to 1× to scan')
    play.dispatch({ type: 'warp', factor: 1 })
    await until(() => t.current().warp === 1, 2)
    expect(strip()).toBe('Impact risk · Scan at 1×')
    // Scanning spends no fuel. An empty tank only rules out a burn.
    const dry = play.read()
    const dryFlight = { ...dry.flight, ship: { ...dry.flight.ship, fuel: 0 } }
    const dryAlert = createFlightAlert()({ ...dry, flight: dryFlight }, false, null)
    expect(dryAlert.warning).toBe('Impact risk · Scan at 1×')
    // Even with an otherwise valid reading, a sudden drop in clearance
    // at speed must keep the urgent thrust warning ahead of Scan.
    const session = play.read()
    const { flight } = session
    const { position } = flight.ship
    const down = -10 / norm(position)
    const velocity = { x: position.x * down, y: position.y * down, z: position.z * down }
    const falling = { ...flight, clearance: 20, ship: { ...flight.ship, velocity } }
    const urgent = createFlightAlert()({ ...session, flight: falling }, false, null)
    expect(urgent).toMatchObject({
      critical: true,
      message: '',
      warning: 'Impact risk · Thrust off',
    })
    play.dispatch({ type: 'target', id: 'saturn' })
    await until(() => strip() === 'Impact risk · Target this world to scan', 6)
    play.dispatch({ type: 'target', id: bodyId })
    await until(() => strip() === 'Impact risk · Scan at 1×', 6)
    play.dispatch({ type: 'scan' })
    expect(game.stats().scanning, play.read().message).toBe(bodyId)
    await until(() => t.missions!.ledger.active?.proofs.length === 2, 5)
    // Completing the report doesn't lift the ship out of its descent.
    // Try a fresh warp request before filing, after filing and on reload.
    if (percent !== 92) expect(t.missions!.file(t.current().time)).toContain('+3 merit')
    const coast = percent === 98 ? await resume(run.log.snapshot()) : run
    const { play: pilot, t: clock } = coast
    expect(pilot.present(1, 0).firstBearing).toBeNull()
    pilot.dispatch({ type: 'warp', factor: 100 })
    expect(clock.nav.warp).toBe(100)
    if (percent === 100) {
      // The full turn's forecast clears again before it reaches the ground.
      await coast.until(() => canCoastForReading(clock.current()), 90)
      expect(clock.nav.warp).toBe(100)
    } else {
      await coast.until(() => clock.nav.warp === 1, 60)
      const f = clock.current()
      expect(f.clearance ?? f.altitude).toBeGreaterThan(4000)
      expect(f.clearance ?? f.altitude).toBeLessThanOrEqual(4500)
      expect(flightInstruments(coast)().message).toBe('Back to 1× · Prepare to land')
      pilot.dispatch({ type: 'warp', factor: 100 })
      expect(clock.nav.warp).toBe(1)
      expect(pilot.read().message).toContain('Warp limit 1×')
    }
    expect(coast.ship.integrity).toBe(1)
    expect(clock.missions!.merit).toBe(percent === 92 ? 2 : 5)
  },
  30000,
)

it('takes the second Mimas reading while Rate is still braking after a late abort', async () => {
  const run = await firstBearing('mimas', 0, 30)
  const { t, play, deck, rate, until, missionScene } = run
  const first = structuredClone(play.present(1, 0).firstBearing!)
  const hint = () => missionHint(missionScene())
  await interruptTurn(run, 90)
  play.dispatch({ type: 'warp', factor: 100 })
  await until(() => (t.current().clearance ?? t.current().altitude) <= 6000, 120)
  play.dispatch({ type: 'warp', factor: 1 })
  deck.command({ type: 'toggle' })
  rate(0)
  await until(() => hint() === 'Cut · Coast to 4.5 km', 80)
  const cut = t.current().time + 2
  await until(() => t.current().time >= cut, 3)
  deck.command({ type: 'cut' })
  deck.command({ type: 'close' })
  play.dispatch({ type: 'warp', factor: 100 })
  await until(() => t.nav.warp === 1, 120)
  expect(separation(t.current(), first)).toBeGreaterThanOrEqual(45)
  expect(hint()).toBe('Landing controls → Zero rates')
  deck.command({ type: 'toggle' })
  rate(0)
  await until(() => Math.abs(run.reading().vertical) < 0.1, 40)
  expect(hint()).toBe('Drift goal ≤75 m/s')
  const board = buildMissionBoard(missionScene(), [], '', false)
  expect(board.active?.steps[1]?.hint).toContain('Scan at 1×')
  deck.command({ type: 'close' })
  const instruments = flightInstruments(run)
  expect(instruments()).toMatchObject({
    message: '',
    warning: 'Impact risk · Drift goal ≤75 m/s',
    critical: false,
  })
  play.dispatch({ type: 'scan' })
  await until(() => t.missions!.ledger.active?.proofs.length === 2, 6)
  expect(deck.hovering).toBe(true)
  expect(hint()).toContain('File report')
}, 30000)

it('releases Rate when a late survey stop reaches a clear orbit', async () => {
  const run = await firstBearing('enceladus', -30, 100)
  const { t, play, ship, game, deck, missionScene, rate, until } = run
  const hint = () => missionHint(missionScene())
  await interruptTurn(run, 85)
  // A light ship can turn its remaining fall into a clear pass.
  ship.fuel = 1500
  t.refresh(game.journal.upgrades.engine)
  play.dispatch({ type: 'warp', factor: 100 })
  await until(() => t.nav.warp === 1, 60)
  expect(hint()).toContain('Zero rates')
  const reacting = t.current().time + 5
  await until(() => t.current().time >= reacting, 6)
  deck.command({ type: 'toggle' })
  rate(0)
  await until(() => canCoastForReading(t.current()), 20)
  expect(deck.hovering).toBe(true)
  expect(hint()).toBe('Cut · Keep orbit')
  deck.command({ type: 'close' })
  const instruments = flightInstruments(run)
  expect(instruments()).toMatchObject({ message: '', warning: undefined })
  expect(play.read().assignment).toBe('Landing controls → Cut · Keep orbit')
  deck.command({ type: 'toggle' })
  deck.command({ type: 'cut' })
  expect(deck.hovering).toBe(false)
  expect(hint()).toContain('Close panel → Scan')
  deck.command({ type: 'close' })
  expect(hint()).toContain('Scan at 1×')
  play.dispatch({ type: 'scan' })
  await until(() => t.missions!.ledger.active?.proofs.length === 2, 6)
  expect(canCoastForReading(t.current())).toBe(true)
  expect(hint()).toContain('File report')
}, 30000)

it('shows a rejected hold, then the next survey action as the bearing opens in Rate', async () => {
  const run = await firstBearing('enceladus', -30, 100)
  const { t, play, deck, reading, rate, until, game, ship } = run
  const instruments = flightInstruments(run)
  const strip = () => {
    const { message, warning } = instruments()
    return message || warning || ''
  }
  await interruptTurn(run, 75)
  play.dispatch({ type: 'warp', factor: 100 })
  await until(() => (t.current().clearance ?? t.current().altitude) <= 6000, 110)
  play.dispatch({ type: 'warp', factor: 1 })
  deck.command({ type: 'toggle' })
  rate(0)
  await until(() => Math.abs(reading().vertical) < 0.1, 80)
  const stable = t.current().time + 4
  await until(() => t.current().time >= stable, 5)
  deck.command({ type: 'close' })
  const coast = 'Impact risk · Landing controls → Cut and coast'
  expect(strip()).toBe(coast)
  play.dispatch({ type: 'hold', hold: 'damp' })
  expect(strip()).toContain('Heading holds off')
  expect(instruments().warning).toBe(coast)
  expect(deck.hovering).toBe(true)
  await until(() => strip() === coast, 6)
  // The moon can turn far enough for Scan while Rate still holds height.
  await until(() => missionHint(run.missionScene()).includes('Scan at 1×'), 100)
  expect(reading().gap).toBeGreaterThan(5000)
  expect(strip()).toBe('Impact risk without thrust · Scan at 1×')
  expect(instruments().throttle).toBeGreaterThan(0)
  expect(instruments().throttle).toBeLessThan(0.5)
  play.dispatch({ type: 'target', id: 'saturn' })
  await until(() => strip().includes('Target this world'), 6)
  expect(strip()).toBe('Impact risk · Target this world to scan')
  play.dispatch({ type: 'target', id: 'enceladus' })
  await until(() => strip().includes('Scan at 1×'), 6)
  play.dispatch({ type: 'scan' })
  expect(game.stats().scanning).toBe('enceladus')
  await until(() => t.missions!.ledger.active?.proofs.length === 2, 6)
  expect(strip()).toContain('Reading recorded')
  await until(() => strip().startsWith('Surface assist on'), 6)
  expect(ship.integrity).toBe(1)
}, 30000)

it.each([
  { bodyId: 'enceladus', percent: 50, latitude: -30, cutSpeed: 100, needsRate: true },
  { bodyId: 'enceladus', percent: 60, latitude: -30, cutSpeed: 100, needsRate: true, early: true },
  { bodyId: 'mimas', percent: 75, latitude: 0, cutSpeed: 30, needsRate: true },
  { bodyId: 'enceladus', percent: 25, latitude: -30, cutSpeed: 100, needsRate: false },
])(
  'lands on $bodyId with the first bearing after Abort at $percent% of the survey burn',
  async ({ bodyId, percent, latitude, cutSpeed, needsRate, early = false }) => {
    const run = await firstBearing(bodyId, latitude, cutSpeed)
    const { t, play, ship, log, deck, reading, missionScene, rate, until } = run
    const proof = structuredClone(play.present(1, 0).firstBearing!)
    expect(proof).toMatchObject({ type: 'reading', bodyId })
    const instruments = flightInstruments(run)
    const hint = () => missionHint(missionScene())
    const drift = () => Math.hypot(reading().east, reading().north)
    async function wait(seconds: number) {
      const end = t.current().time + seconds * deck.pace
      await until(() => t.current().time >= end, seconds + 1)
    }

    await interruptTurn(run, percent)
    play.dispatch({ type: 'warp', factor: 100 })
    expect(t.nav.warp).toBe(100)
    if (early) {
      await until(() => (t.current().clearance ?? t.current().altitude) <= 7000, 60)
      play.dispatch({ type: 'warp', factor: 1 })
      deck.command({ type: 'toggle' })
      rate(0)
      await until(() => Math.abs(reading().vertical) < 0.1, 40)
      await wait(4)
      expect(reading().gap).toBeGreaterThan(5000)
      expect(hint()).toBe('Cut · Coast to 4.5 km')
      deck.command({ type: 'close' })
      const route = 'Landing controls → Cut and coast'
      const closed = instruments()
      expect(closed.message || closed.warning).toBe('Impact risk · ' + route)
      expect(closed.critical).toBe(false)
      await wait(5)
      const { message, warning } = instruments()
      expect(message).toBe('')
      expect(warning).toBe('Impact risk · ' + route)

      // A temporary receipt still takes priority over the forecast. A
      // coast through the relief envelope should give the same way back.
      const session = play.present(1, 0)
      const { flight } = session
      const alert = createFlightAlert()
      const receipt = { ...session, message: 'Sample collected', messageIsStatus: false }
      expect(alert(receipt, false, deck.instruments()).message).toBe(receipt.message)
      const orbit = { ...flight.orbit!, periapsis: flight.primary.body.radius }
      const terrain = alert(
        { ...session, flight: { ...flight, reliefBound: 100, orbit } },
        false,
        deck.instruments(),
      )
      expect(terrain.message || terrain.warning).toBe('Terrain risk · ' + route)
      deck.command({ type: 'toggle' })
      expect(instruments().warning).toBe('Impact risk without thrust')
      deck.command({ type: 'cut' })
      deck.command({ type: 'close' })
      await until(() => (t.current().clearance ?? t.current().altitude) <= 4500, 400)
    }
    await until(() => t.nav.warp === 1, 60)
    expect(t.current().clearance ?? t.current().altitude).toBeGreaterThan(4000)
    expect(instruments().warning).toBe(
      needsRate
        ? 'Impact risk · Landing controls → Zero rates'
        : 'Impact risk · Landing controls → Approach',
    )
    await wait(3)
    deck.command({ type: 'toggle' })
    expect(reading().vertical).toBeLessThan(0)
    const fuel = ship.fuel
    if (needsRate) {
      expect(drift()).toBeGreaterThan(80)
      expect(hint()).toBe('Rate → Zero rates')
      await wait(2)
      deck.command({ type: 'mode', mode: 'rate' })
      await wait(1)
      rate(0)
      await wait(2)
      const slowing = hint()
      expect(slowing).toBe('Drift goal ≤75 m/s')
      deck.command({ type: 'pace' })
      expect(deck.pace).toBe(4)
      // On Mimas the angle passes 45° while still braking. Follow the
      // pilot's cue, including any premature switch to Scan or Approach.
      await until(() => hint() !== slowing, 500)
      if (bodyId === 'mimas') expect(separation(t.current(), proof)).toBeGreaterThanOrEqual(45)
      expect(ship.fuel).toBeLessThan(fuel)
    }
    expect(drift()).toBeLessThanOrEqual(75)
    expect(hint()).toBe('Auto → Approach')
    await wait(2)
    expect(hint()).toBe('Auto → Approach')
    deck.command({ type: 'mode', mode: 'approach' })
    expect(deck.view()).toMatchObject({ mode: 'approach', refused: false })
    await wait(2)
    deck.command({ type: 'pace' })
    expect(deck.pace).toBe(4)
    // Drift can rise again in the coast to the braking manoeuvre.
    // Don't switch back to Rate or send the pilot away to scan.
    if (needsRate) {
      await until(() => reading().gap <= 50 || hint() !== 'Approach in progress', 900)
      expect(hint()).toBe('Approach in progress')
      expect(separation(t.current(), proof)).toBeGreaterThanOrEqual(45)
    }
    await until(() => deck.view()?.message === 'Hover · take control to land', 60)
    expect(deck.pace).toBe(1)
    await wait(2)
    deck.command({ type: 'mode', mode: 'rate' })
    await wait(1)
    rate(-0.5)
    await until(() => ship.landed, 60)
    expect(deck.view()?.phase).toBe('supported')
    expect(ship).toMatchObject({ frameId: bodyId, integrity: 1 })
    expect(ship.fuel).toBeLessThan(fuel)
    expect(log.saveProblem()).toBe('')
    const saved = await verifyFlight(log.snapshot(), current.passage.voyage.authority, signal)
    expect(currentRecord(saved)).toMatchObject({
      surface: { bodyId },
      missions: { active: { kind: 'baseline', proofs: [proof] } },
    })
  },
  120000,
)

it.each([
  ['enceladus', -30, 100],
  ['miranda', -15, 100],
  ['mimas', 0, 30],
  ['deimos', 15, 3],
] as const)(
  'flies and files Two bearings above %s without an assisted orbit',
  async (bodyId, latitude, speed) => {
    const restored = await firstBearing(bodyId, latitude, speed)
    const missions = restored.t.missions!
    expect(restored.game.journal.discoveries).toHaveLength(1)
    expect(missions.ledger.active).toMatchObject({
      kind: 'baseline',
      proofs: [{ type: 'reading', bodyId }],
    })
    const first = missions.ledger.active!.proofs[0]!
    if (first.type !== 'reading') throw Error('Missing first bearing')
    const scene = restored.missionScene
    expect(missionHint(scene())).toContain('Orbit → Survey course')
    expect(buildMissionBoard(scene(), [], '', false).active!.steps[1]!.hint).toContain(
      'Fill draft → Add burn',
    )
    expect(missions.requestReading(scene().flight)).not.toContain('Coast')
    await turnForSurvey(restored)
    expect(missionHint(scene())).toContain('Coast')
    restored.play.dispatch({ type: 'warp', factor: 100 })
    await restored.until(() => {
      const p = restored.ship.position
      const r = norm(p)
      return readingAngle(first, { x: p.x / r, y: p.y / r, z: p.z / r }) >= 46
    }, 60)
    restored.play.dispatch({ type: 'warp', factor: 1 })
    await restored.until(() => restored.t.current().warp === 1, 2)
    expect(missionHint(scene())).toContain('Scan at 1×')
    restored.play.dispatch({ type: 'scan' })
    expect(restored.game.stats().scanning, restored.play.read().message).toBe(bodyId)
    await restored.until(() => missions.ledger.active?.proofs.length === 2, 5)
    const second = missions.ledger.active!.proofs[1]!
    if (second.type !== 'reading') throw Error('Missing second bearing')
    const { primary, orbit, reliefBound } = restored.t.current()
    expect(orbit.periapsis).toBeGreaterThan(primary.body.radius + reliefBound!)
    expect(readingAngle(first, second)).toBeGreaterThanOrEqual(45)
    expect(missions.file(restored.t.current().time)).toContain('+3 merit')
    const filed = await resume(restored.log.snapshot())
    expect(filed.ship).toMatchObject({ frameId: bodyId, integrity: 1 })
    expect(filed.game.journal.discoveries).toHaveLength(1)
    expect(filed.t.missions!.merit).toBe(5)
    expect(filed.t.missions!.ledger).toMatchObject({
      active: null,
      reports: [{ kind: 'survey' }, { kind: 'baseline', bodyId, proofs: [first, second] }],
    })
    filed.play.present(1, 0)
    filed.play.dispatch({ type: 'warp', factor: 1000 })
    expect(filed.t.nav.warp).toBe(1000)
  },
  30000,
)
