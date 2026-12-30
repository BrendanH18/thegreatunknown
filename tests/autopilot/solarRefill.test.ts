import { expect, it } from 'vitest'
import { approachTo, situationAt } from '../../src/autopilot/arrival.fixture'
import { createTransfer } from '../../src/autopilot/transfer'
import { createProgression } from '../../src/game'
import { createShip } from '../../src/ship'
import { transferAlternative } from '../../src/ui/jumpReserve'
import { cockpit, system } from './flight'
import { deltaVLeft } from './transferFlight'

const request = { program: 'transfer', targetId: 'earth' } as const
const { journal } = createProgression('sandbox', 1)
const level = journal.upgrades.engine

// Trace back 30 days from an Earth encounter with a 100,000 km miss.
function coast(excess: number, fuel: number, engine = level) {
  const { state, time } = approachTo('earth', 6e7, excess, 1e8, 30)
  const ship = createShip('sun', state)
  ship.fuel = fuel
  return cockpit({ ship, time }, { level: engine })
}

it('checks the heavier ship before offering a refill on a solar coast', () => {
  const c = coast(13_400, 5000)
  const draft = c.quote(request)
  expect(draft.state).toBe('refused')
  expect(draft.reason).toContain('This needs 6,623 m/s · 2,942 m/s left')
  expect(draft.reason).toContain('No capture found with a full tank')
  expect(draft.shortfallDeltaV).toBeUndefined()
  expect(transferAlternative({ flight: c.flight(), journal }, 'earth', draft)).not.toContain(
    'Refuel',
  )
  expect(c.ship.fuel).toBe(5000)
  c.ship.fuel = 18_000
  c.dispatch({ type: 'engage', request })
  expect(c.display().engaged).toBe(false)
  expect(c.quote(request).reason).toBe('This needs 6,803 m/s · 6,729 m/s left')
})

it('retains the Exploration jump alternative when a full tank still falls short', () => {
  const c = coast(13_172, 4400, 2)
  const draft = c.quote(request)
  expect(draft.reason).toContain('This needs 6,437 m/s · 2,589 m/s left')
  const { flight, journal } = c.play.read()
  const pilot = { ...journal, upgrades: { ...journal.upgrades, jump: 1 } }
  expect(transferAlternative({ flight, journal: pilot }, 'earth', draft)).toContain(
    'jump to another star, then back to Sol (500 kg each way)',
  )
  c.ship.fuel = 18_000
  expect(c.quote(request).reason).toBe('This needs 6,604 m/s · 6,525 m/s left')
})

it('uses the full quote when the capture floor alone fits but the burn does not', () => {
  const c = coast(13_200, 17_500)
  const have = deltaVLeft(c.ship, level)
  const draft = c.quote(request)
  expect(draft.state).toBe('refused')
  expect(draft.reason).toBe('This needs more than the 6,627 m/s left')
  expect(transferAlternative({ flight: c.flight(), journal }, 'earth', draft)).toContain(
    'Service → Refuel',
  )
  c.ship.fuel = 18_000
  const full = c.quote(request)
  expect(full.quote?.underway).toBe(true)
  expect(draft.shortfallDeltaV).toBeCloseTo(full.quote!.deltaV - have, 6)
})

it('keeps a usable refill and its original deficit across planning slices', () => {
  const c = coast(13_300, 5000)
  const draft = c.quote(request)
  expect(draft.state).toBe('refused')
  expect(draft.shortfallDeltaV).toBeCloseTo(3601.38, 2)
  expect(transferAlternative({ flight: c.flight(), journal }, 'earth', draft)).toContain(
    'Service → Refuel',
  )
  const situation = { ...situationAt('sun', c.ship, c.now(), c.ship.fuel), level }
  const work = createTransfer(request, system.bodies).quote(situation)
  let step = work.next()
  for (let i = 0; !step.done; i++) {
    situation.tree.sample(i * 1e5)
    step = work.next()
  }
  expect(step.value).toEqual({
    ok: false,
    reason: draft.reason,
    needsFuel: true,
    shortfallDeltaV: draft.shortfallDeltaV,
  })
  expect(situation.ship.fuel).toBe(5000)
  c.ship.fuel = 18_000
  const full = c.quote(request)
  expect(full.quote).toMatchObject({ underway: true, captureRisk: true, fuelAfter: 0 })
  expect(full.quote!.deltaV).toBeCloseTo(deltaVLeft(c.ship, level), 6)
})
