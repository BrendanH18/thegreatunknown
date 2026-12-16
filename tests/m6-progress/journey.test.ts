import { globSync, readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { createRandom } from '../../src/core'
import type {
  Action,
  Destination,
  FlightRecord,
  Job,
  StarSystem,
  Ship,
  ShieldState,
} from '../../src/core/contracts'
import { arrivalTime } from '../../src/flight/arrival'
import { flightSurface, insertion, restoredShip } from '../../src/flight/journeyOrbit'
import { createTicks } from '../../src/flight/ticks'
import { createEventLog, createProgression, quoteJump, readHistory } from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { createVoyage } from '../../src/universe'
import { starsJob } from '../../src/universe/stars.worker'

afterEach(() => vi.unstubAllGlobals())

// C2407's C2207 replay, now also using the seeded Unknown voyage and
// the game's terrain. Only the renderer exchange and job transport are local.
async function launch(mode: 'sol' | 'unknown' = 'sol') {
  const seed = mode === 'sol' ? 1 : 42
  const surface = flightSurface(seed)
  const signal = new AbortController().signal
  const lookup = vi.fn(async (path: string) => {
    expect(path).toBe('/catalogue/hyg-4.4.bin')
    return new Response(readFileSync('public' + path))
  })
  vi.stubGlobal('fetch', lookup)
  const submit = vi.fn(async (job: Job) => {
    if (mode === 'sol') throw Error('Unexpected worker request')
    return starsJob(job)
  })
  const voyage = await createVoyage(
    mode,
    seed,
    createRandom(seed),
    { submit, stats: () => ({}), dispose: vi.fn() },
    signal,
  )
  const home = voyage.home
  expect(voyage.authority).toMatchObject({ mode, seed, homeId: home.id })
  let game = createProgression(mode, seed)
  let log = createEventLog({ systemId: home.id, time: arrivalTime })
  let system = voyage.system(home)
  function clock(system: StarSystem, ship: Ship, epoch: number, thermal?: ShieldState) {
    return createTicks(
      ship,
      epoch,
      createOrbitStepper(system, surface),
      createOrbitStepper(system, surface),
      createPilot(),
      game.journal.upgrades.engine,
      undefined,
      thermal,
      surface,
    )
  }
  let t = clock(system, insertion(system, (await voyage.resolve(home.id))!), arrivalTime)
  function observe(seconds = 0) {
    const f = t.current()
    game.advance(f, seconds)
    log.observe(system.star.id, f, game.journal)
  }
  observe()
  function act(a: Action) {
    if (a.type === 'target') t.select(a.id)
    const result = game.act(a, t.current())
    observe()
    return result
  }
  function advance(n: number) {
    for (let i = 0; i < n; i++) {
      t.tick(1 / 60, game.journal.upgrades.engine, game.journal.upgrades.shield)
      observe(1 / 60)
    }
  }
  function check(title: string, destination?: Destination) {
    const flight = t.current()
    const journal = game.journal
    const observations = {
      home,
      scanning: Boolean(game.stats().scanning),
      journalProblem: String(game.stats().journalProblem),
      ...(destination && { destination }),
    }
    const session = {
      flight,
      journal,
      panel: 'flight' as const,
      planner: t.planning.display,
      scanProgress: game.scanProgress,
    }
    const state = () =>
      structuredClone({
        session,
        events: log.stats(),
        clock: t.stats(),
        lookups: lookup.mock.calls.length,
        jobs: submit.mock.calls.length,
      })
    const before = state()
    const hint = campaignHint(session, observations)
    if (mode === 'unknown') {
      expect(campaignHint(session, { ...observations, home: voyage.sol.star })).toBeNull()
      const other = { ...home, id: 'gen/1/11,0,1/1' }
      expect(campaignHint(session, { ...observations, home: other })).toBeNull()
    }
    console.log(
      flight.time,
      flight.ship.fuel,
      journal.data,
      journal.resources,
      journal.cooldown,
      JSON.stringify(hint),
    )
    expect(hint?.title).toBe(title)
    expect(campaignHint(session, observations)).toEqual(hint)
    expect(state()).toEqual(before)
    if (mode === 'sol') expect(submit).not.toHaveBeenCalled()
    if (mode === 'unknown' || system.star.id !== 'sun') {
      expect(journal.objective).not.toMatch(/Earth|Moon/)
      expect(JSON.stringify(hint)).not.toMatch(/Earth|Moon/)
    }
    return hint!
  }
  function snapshot() {
    return log.snapshot({
      version: 1,
      generatorVersion: voyage.authority.generatorVersion,
      time: t.current().time,
      system: system.star,
      ship: t.ship,
      journal: game.journal,
      targetId: t.nav.target,
      nodes: t.nav.nodes,
    })
  }
  function close() {
    t.dispose()
    game.dispose()
    log.dispose()
  }
  async function load({ voyage: data, temperatureK, shieldKg }: FlightRecord) {
    const { record } = await readHistory(data, voyage.authority, signal)
    const s = record.snapshot
    const entry = (await voyage.resolve(s.system.id))!
    const region = voyage.system(entry.star)
    const ship = restoredShip(region, { voyage: record, version: 3, temperatureK, shieldKg })
    close()
    system = region
    game = createProgression(mode, seed, s.journal)
    log = createEventLog(record)
    t = clock(system, ship, s.time, { temperatureK, shieldKg, integrity: ship.integrity })
    t.select(s.targetId)
    observe()
    expect(snapshot().events).toEqual(record.events)
  }
  function reload() {
    const { temperatureK, shieldKg } = t.entry.read()
    return load({ version: 3, temperatureK, shieldKg, voyage: snapshot() })
  }
  function travel(d: Destination, expected: number) {
    const f = t.current()
    const q = quoteJump(d.star, game.journal, f)
    expect(q).toMatchObject({ fuelKg: expected, blocked: null })
    const next = voyage.system(d.star)
    const ship = insertion(next, d, f.time)
    const outcome = game.act({ type: 'jump', star: d.star }, f)
    if (!outcome.accepted || !outcome.jump) throw Error(outcome.message)
    expect(outcome.jump.fuelKg).toBe(expected)
    ship.fuel = f.ship.fuel - outcome.jump.fuelKg
    t.dispose()
    t = clock(next, ship, f.time)
    system = next
    t.select(null)
    log.observe(system.star.id, t.current(), game.journal)
    observe()
  }
  return {
    voyage,
    act,
    advance,
    check,
    load,
    reload,
    snapshot,
    travel,
    dispose() {
      close()
      voyage.dispose()
    },
  }
}

async function roundTrip(mode: 'sol' | 'unknown') {
  const run = await launch(mode)
  try {
    const { advance, check, act, voyage, travel, reload, snapshot } = run
    const buy = (item: 'jump' | 'scanner') =>
      expect(act({ type: 'upgrade', item }).accepted).toBe(true)
    function survey(name: string, ticks: number) {
      check('Scan ' + name)
      expect(act({ type: 'scan' }).accepted).toBe(true)
      check('Monitor the scan')
      advance(ticks - 1)
      check('Monitor the scan')
      advance(1)
      check('Collect orbital dust')
      expect(act({ type: 'collect' }).accepted).toBe(true)
    }
    const start = snapshot().snapshot
    const initial = start.ship.frameId
    expect(initial).toBe(mode === 'sol' ? 'earth' : voyage.home.id + '/start/p0')
    expect(start.targetId).toBe(initial)
    const name = mode === 'sol' ? 'Earth' : 'World 1'
    act({ type: 'target', id: null })
    expect(check('Select ' + name).targetId).toBe(initial)
    expect(act({ type: 'scan' }).accepted).toBe(false)
    act({ type: 'target', id: initial })
    expect(act({ type: 'scan' }).accepted).toBe(true)
    check('Monitor the scan')
    act({ type: 'pause' })
    expect(snapshot().snapshot.journal.data).toBe(0)
    survey(name, 240)
    expect(act({ type: 'rename', id: initial, name: 'First Light' }).accepted).toBe(true)
    expect(snapshot().snapshot.journal).toMatchObject({ data: 4, resources: 2 })
    check('Review Jump drive 1')
    buy('jump')
    expect(check('Review Scanner 1').reason).toContain('2 data')
    buy('scanner')
    expect(check('Browse stars').targetId).toBeUndefined()
    // Only this test pilot chooses an address. The helper never sees a catalogue.
    const ran = (await voyage.resolve('hyg/16496'))!
    const home = (await voyage.resolve(voyage.home.id))!
    check('Recheck the star map', (await voyage.resolve('hyg/71456'))!)
    expect(check('Recheck the jump quote', ran).reason).toContain('500 kg')
    travel(ran, 500)
    expect(check('Let the drive cool', home).unmet).toEqual(['60 s remaining'])
    const id = check('Select World 1').targetId!
    expect(id).toBe(snapshot().snapshot.ship.frameId)
    expect(snapshot().snapshot).toMatchObject({
      targetId: null,
      journal: { objective: 'Select a survey target' },
    })
    expect(act({ type: 'scan' }).accepted).toBe(false)
    act({ type: 'target', id })
    expect(snapshot().snapshot.journal.objective).toBe('Scan the selected target')
    survey('World 1', 120)
    expect(check('Review Jump drive 2').reason).toContain('4 data + 2 resources')
    buy('jump')
    const away = snapshot()
    expect(away.snapshot.journal.cooldown).toBeCloseTo(58)
    expect(away.snapshot.journal).toMatchObject({
      visited: [initial, ran.star.id, id],
      sampled: [initial, id],
      upgrades: { engine: 0, scanner: 1, shield: 0, jump: 2 },
      data: 0,
      resources: 1,
    })
    expect(act({ type: 'jump', star: home.star }).accepted).toBe(false)
    const cooling = check('Let the drive cool')
    await reload()
    expect(snapshot()).toEqual(away)
    expect(check('Let the drive cool')).toEqual(cooling)
    advance(58 * 60 - 1)
    expect(check('Let the drive cool').unmet).toEqual(['1 s remaining'])
    advance(1)
    const returnTitle = mode === 'sol' ? 'Review a return to Sol' : 'Review a return home'
    expect(check(returnTitle)).toMatchObject({
      reason: expect.stringContaining('250 kg'),
      targetId: voyage.home.id,
    })
    travel(home, 250)
    const arrived = snapshot()
    expect(arrived.snapshot.ship.fuel).toBe(17250)
    expect(arrived.snapshot.journal.cooldown).toBe(30)
    expect(arrived.events).toHaveLength(6)
    expect(arrived.snapshot.system.id).toBe(voyage.home.id)
    act({ type: 'target', id: initial })
    expect(act({ type: 'scan' }).accepted).toBe(false)
    expect(act({ type: 'collect' }).accepted).toBe(false)
    expect(snapshot().snapshot.journal).toEqual(arrived.snapshot.journal)
    expect(arrived.snapshot.journal.discoveries[0]?.name).toBe('First Light')
    check('Review the journal')
    await reload()
    check('Review the journal')
    advance(1800)
    check('Review the journal')
  } finally {
    run.dispose()
  }
}

it.each(['sol', 'unknown'] as const)(
  'replays real %s ticks, a verified HYG selection and a paid return after reload',
  roundTrip,
  30000,
)

const exportsDir = process.env.C2407_EXPORTS
if (exportsDir)
  it('checks hints on all nine browser exports against the same voyage authority', async () => {
    const run = await launch()
    try {
      for (const rev of [1, 2, 3]) {
        const files = globSync('*/rev-' + rev + '.json', { cwd: exportsDir })
        expect(files).toHaveLength(3)
        for (const file of files) {
          const { record } = JSON.parse(readFileSync(exportsDir + '/' + file, 'utf8')) as {
            record: FlightRecord
          }
          console.log(file)
          await run.load(record)
          run.check(rev === 1 ? 'Let the drive cool' : 'Review the journal')
        }
      }
    } finally {
      run.dispose()
    }
  }, 30000)
