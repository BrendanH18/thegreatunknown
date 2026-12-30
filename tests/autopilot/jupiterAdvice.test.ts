import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { FlightRecord } from '../../src/core/contracts'
import { createProgression } from '../../src/game'
import { campaignHint } from '../../src/game/campaignHint'
import { complete, returnViaStar } from '../../src/game/guide'
import { jumpCost } from '../../src/game/payload'
import { planMeeting } from '../../src/physics/meeting'
import { makePort } from '../../src/physics/ports'
import { transferAlternative, transferReserve } from '../../src/ui/jumpReserve'
import { cockpit, system } from './flight'
import { highOrbit } from './stormwatch'
import { journey, type Pilot } from './transferFlight'

// Keep G16's departure geometry and epoch. The cockpit starts a separate
// stock Exploration ledger, with no prior rewards or upgrades.
function stock(days = 0, fuel = 17_500) {
  const { time, ship } = highOrbit(days).voyage.snapshot
  return cockpit({ time, ship: { ...ship, fuel } })
}

function refused(c: Pilot, targetId: string) {
  const draft = c.quote({ program: 'transfer', targetId })
  expect(draft).toMatchObject({ state: 'refused', needsFuel: true })
  expect(draft.shortfallDeltaV).toBeGreaterThan(0)
  return { reason: draft.reason, advice: transferAlternative(c.play.read(), targetId, draft) }
}

const signals = { home: system.star, scanning: false, journalProblem: '' }

it('shows the same two-fare condition in the Survey guide before leaving Jupiter', () => {
  const c = stock()
  const session = c.play.read()
  const f = session.flight
  const guide = (id?: string) =>
    campaignHint(
      { ...session, flight: { ...f, target: f.sources.find((s) => s.body.id === id) ?? null } },
      signals,
    )
  for (const id of [undefined, 'earth', 'jupiter', 'callisto']) {
    expect(guide(id)).toMatchObject({
      targetId: 'callisto',
      reason: expect.stringMatching(/Fly to… → Callisto.*two fares.*500 kg.*Scan and collect dust/),
    })
  }
  for (const id of ['europa', 'moon']) expect(guide(id)?.targetId).toBe(id)
  expect(c.ship.fuel).toBe(17_500)
})

it('flies the suggested survey and earns a drive with both fares left', () => {
  const c = stock()
  const { journal } = c.game
  const mars = refused(c, 'mars')
  expect(mars.reason).toBe('Needs 6,560 m/s · 5,949 available after margins')
  expect(mars.advice).toMatch(/Earth instead.*Callisto.*two fares.*500 kg.*Scan and collect dust/)
  expect(refused(c, 'earth').advice).toMatch(/Callisto.*Jump drive 1.*Sol/)
  expect(c.ship.fuel).toBe(17_500)

  c.dispatch({ type: 'target', id: 'callisto' })
  const out = journey(c, 'callisto')
  expect(out.message).toMatch(/In orbit .*at Callisto/)
  expect(out.quote.quote!.fuelAfter).toBeGreaterThan(2000)
  expect(c.ship.fuel).toBeGreaterThan(2000)
  expect(c.flight().altitude).toBeLessThan(500_000)
  const guide = () => campaignHint(c.play.read(), signals)
  expect(journal.objective).toBe('Scan for jump drive data')
  expect(guide()?.title).toBe('Scan Callisto')
  c.dispatch({ type: 'scan' })
  c.step(4 * 60)
  expect(journal.objective).toBe('Collect dust for the jump drive')
  expect(guide()?.title).toBe('Collect orbital dust')
  c.dispatch({ type: 'collect' })
  expect(journal).toMatchObject({ data: 4, resources: 2, sampled: ['callisto'] })
  expect(journal.objective).toContain('Flights → Upgrades → Jump drive 1')
  expect(guide()?.title).toBe('Review Jump drive 1')
  c.dispatch({ type: 'upgrade', item: 'jump' })
  expect(journal).toMatchObject({ data: 2, resources: 1, upgrades: { jump: 1 } })
  expect(journal.objective).toMatch(/Galaxy.*another star.*Sol/)
  expect(guide()?.title).toBe('Return to Earth by jump drive')
  expect(returnViaStar(c.flight(), journal)).toBe('jump')
  expect(c.ship.fuel).toBeGreaterThan(2 * jumpCost(journal.upgrades.jump).fuelKg)
}, 60_000)

it.each([365, 1250])('checks the same two quotes %i days later', (days) => {
  const c = stock(days)
  expect(refused(c, 'mars').advice).toContain('Callisto')
  const next = c.quote({ program: 'transfer', targetId: 'callisto' })
  expect(next.state).toBe('ready')
  expect(next.quote!.fuelAfter).toBeGreaterThan(2 * jumpCost(1).fuelKg)
})

function afterCallisto(c: Pilot) {
  const { journal } = c.game
  return createProgression('sol', 1, {
    ...journal,
    visited: ['earth', 'callisto', 'jupiter'],
    discoveries: [
      { bodyId: 'earth', name: 'Earth', time: 0, first: true },
      { bodyId: 'callisto', name: 'Callisto', time: 1, first: true },
    ],
    sampled: ['earth', 'callisto'],
    data: 1,
    resources: 2,
    upgrades: { ...journal.upgrades, scanner: 2, shield: 1 },
  })
}

it('keeps the survey plan after the Earth return or a spent Callisto visit', () => {
  const c = stock()
  const session = c.play.read()
  const f = c.flight()
  const earthReturn = createProgression('sol', 1, {
    ...c.game.journal,
    objective: complete,
    visited: ['earth', 'moon', 'jupiter'],
    discoveries: [
      { bodyId: 'earth', name: 'Earth', time: 0, first: true },
      { bodyId: 'moon', name: 'Moon', time: 1, first: true },
    ],
    sampled: ['earth', 'moon'],
    data: 1,
    resources: 1,
    upgrades: { ...c.game.journal.upgrades, engine: 2 },
  })
  const guide = (id: string, journal = earthReturn.journal) => {
    const target = f.sources.find((s) => s.body.id === id)!
    return campaignHint({ ...session, flight: { ...f, target }, journal }, signals)
  }
  for (const id of ['jupiter', 'earth', 'moon'])
    expect(guide(id)).toMatchObject({
      targetId: 'callisto',
      reason: expect.stringMatching(/two fares.*Scan for Jump drive 1/),
    })
  expect(guide('callisto', afterCallisto(c).journal)?.targetId).toBe('ganymede')
  for (const id of ['mars', 'europa']) expect(guide(id)?.targetId).toBe(id)
  const low = stock(0, 10_000)
  low.dispatch({ type: 'target', id: 'moon' })
  expect(low.flight().target?.body.id).toBe('moon')
  expect(campaignHint({ ...low.play.read(), journal: earthReturn.journal }, signals)).toMatchObject(
    {
      title: 'Review the Stormwatch lift',
      reason: expect.stringMatching(/Stormwatch.*Service ship.*Quote high orbit/),
    },
  )
  const passing = {
    ...f,
    target: f.primary,
    orbit: { ...f.orbit, periapsis: f.primary.body.radius + 1_000_000 },
  }
  expect(
    campaignHint({ ...session, flight: passing, journal: earthReturn.journal }, signals),
  ).toMatchObject({ title: 'Coast to periapsis', targetId: 'jupiter' })
})

it('flies to Ganymede when only data is missing and Callisto is spent', () => {
  const c = stock()
  const prior = afterCallisto(c)
  const { journal } = prior
  const draft = c.quote({ program: 'transfer', targetId: 'mars' })
  const advice = transferAlternative({ flight: c.flight(), journal }, 'mars', draft)
  expect(advice).toMatch(/Ganymede.*Scan for Jump drive 1/)
  c.dispatch({ type: 'target', id: 'ganymede' })
  const out = journey(c, 'ganymede')
  expect(out.message).toMatch(/In orbit .*at Ganymede/)
  expect(out.quote.quote?.fuelAfter).toBe(1100)
  const flight = c.flight()
  expect(flight.ship.fuel).toBeGreaterThan(1000)
  expect(flight.altitude).toBeLessThan(500_000)
  prior.advance(flight, 0)
  expect(journal.objective).toBe('Scan for jump drive data')
  expect(prior.act({ type: 'scan' }, flight).accepted).toBe(true)
  prior.advance(flight, 4)
  expect(journal.objective).toContain('Flights → Upgrades → Jump drive 1')
  expect(prior.act({ type: 'upgrade', item: 'jump' }, flight).accepted).toBe(true)
  expect(returnViaStar(flight, journal)).toBe('jump')
}, 60_000)

it('warns when a later Ganymede departure would spend the return fare', () => {
  const c = stock(30)
  const session = { flight: c.flight(), journal: afterCallisto(c).journal }
  expect(campaignHint({ ...c.play.read(), ...session }, signals)).toMatchObject({
    targetId: 'ganymede',
    reason: expect.stringMatching(/Ganymede.*Only go if two fares.*Scan for Jump drive 1/),
  })
  const draft = c.quote({ program: 'transfer', targetId: 'mars' })
  expect(transferAlternative(session, 'mars', draft)).toMatch(/Ganymede.*Only go if two fares/)
  const next = c.quote({ program: 'transfer', targetId: 'ganymede' })
  expect(next.quote?.fuelAfter).toBe(500)
  const warning = transferReserve(session, next.quote!.fuelAfter!, { destination: 'ganymede' })
  expect(warning.warning).toContain('one jump only')
})

it('distinguishes a Stormwatch departure from a depleted ship already in high orbit', () => {
  const file = 'tasks/ops/gameplay-repair/G16/evidence/ordinary-release.json'
  const record = JSON.parse(readFileSync(file, 'utf8')) as FlightRecord
  const { ship, time } = record.voyage.snapshot
  const low = cockpit({ ship, time })
  expect(refused(low, 'mars').advice).toMatch(/Stormwatch.*Space stations.*Quote high orbit/)
  expect(refused(low, 'saturn').advice).toContain('dock at Stormwatch')

  const c = stock(0, 10_000)
  expect(campaignHint(c.play.read(), signals)?.reason).toMatch(/Stormwatch.*Quote high orbit/)
  expect(refused(c, 'earth').advice).toMatch(/moon survey.*Stormwatch/)
  expect(c.quote({ program: 'transfer', targetId: 'callisto' }).quote?.fuelAfter).toBe(0)
  const port = makePort(system, 'jupiter')!
  expect(planMeeting(system, port, c.ship, c.now(), 0)).toMatchObject({
    ok: true,
    trip: { tow: expect.anything() },
  })
})
