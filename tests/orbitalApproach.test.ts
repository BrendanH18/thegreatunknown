import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { pacedSteps } from '../src/flight/pace'
import { planMeeting } from '../src/physics/meeting'
import { createDockPilot } from '../src/ship/dockPilot'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const moon = system.bodies.find((body) => body.id === 'moon')!
const dt = 1 / 60
const approach = { type: 'mode', mode: 'approach' } as const
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function lunar(fuel: number) {
  const ship = circularStart(moon, arrivalTime, 107_000, 0, 0, 90)
  ship.fuel = fuel
  const { t, play, close } = openJourney(system, 1, 'sol', { ship, time: arrivalTime })
  onTestFinished(close)
  const deck = t.landing!
  const computer = t.autopilot!
  deck.command({ type: 'toggle' })
  function step(count = 1) {
    for (let i = 0; i < count; i++) play.step(dt)
    expect(t.endCause).toBe('')
    return deck.view()!
  }
  function quote() {
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request: { program: 'descend', clearance: 250 } })
    const draft = computer.display.draft!
    for (let i = 0; i < 1000 && draft.state === 'computing'; i++) computer.estimate()
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(computer.display.draft).toBeNull()
    return draft
  }
  return { t, ship, play, deck, computer, step, quote }
}

// Force a yield after the first batch, even on a fast machine.
function singleBatch() {
  let ms = performance.now()
  return vi.spyOn(performance, 'now').mockImplementation(() => (ms += 3))
}

it.each([7900, 8200])('preserves all %i kg when the 250 m quote refuses', (fuel) => {
  const { deck, computer, step, ship, quote, play, t } = lunar(fuel)
  const draft = quote()
  expect(draft.state).toBe('refused')
  expect(draft.reason).toContain('hover and return')
  const clock = singleBatch()
  const before = computer.stats.slices
  deck.command(approach)
  deck.command({ type: 'pace' })
  deck.command({ type: 'pace' })
  expect(computer.stats.slices).toBe(before)
  pacedSteps(t, play.step, undefined, dt)
  expect(computer.stats.slices).toBe(before + 1)
  expect(computer.display.phase).toBe('planning')
  clock.mockRestore()
  for (let i = 0; i < 300 && computer.engaged; i++) play.step(dt)
  expect(step()).toMatchObject({
    mode: 'manual',
    refused: true,
    message: expect.stringContaining(draft.reason),
  })
  step(70 * 60)
  expect(computer.stats).toMatchObject({ legs: 0, burns: 0 })
  expect(ship.fuel).toBe(fuel)
})

it('keeps the refusal in flight when the idle pilot closes the deck during planning', () => {
  const { deck, computer, step, play } = lunar(7900)
  deck.command(approach)
  expect(computer.display.phase).toBe('planning')
  deck.command({ type: 'close' })
  for (let i = 0; i < 300 && computer.engaged; i++) play.step(dt)
  step()
  expect(deck.active).toBe(false)
  const hud = createFlightAlert()(play.present(1, dt), deck.active, deck.instruments())
  expect(hud.message).toContain('hover and return')
  deck.command({ type: 'toggle' })
  expect(deck.view()).toMatchObject({
    refused: true,
    message: expect.stringContaining('hover and return'),
  })
})

it('retires a fuel refusal on transfer and stays clear after refuelling at Far Lantern', () => {
  const { deck, computer, t, step, ship, play } = lunar(7900)
  deck.command(approach)
  for (let i = 0; i < 300 && computer.engaged; i++) play.step(dt)
  expect(step().message).toContain('hover and return')
  const ports = t.ports!
  const tools = { createDockPilot, planMeeting }
  expect(t.openPort(tools)).toBe('')
  t.portCommand({ type: 'quote' }, 0)
  t.portCommand({ type: 'cancel' }, 0)
  t.portCommand({ type: 'close' }, 0)
  deck.command({ type: 'toggle' })
  expect(deck.view()?.message).toContain('hover and return')

  expect(t.openPort(tools)).toBe('')
  t.portCommand({ type: 'quote' }, 0)
  t.portCommand({ type: 'confirm' }, 0)
  expect(ports.display.message).toContain('Transfer complete')
  expect.soft(deck.view()?.refused).toBe(false)
  t.portCommand({ type: 'mode', mode: 'approach' }, 0)
  for (let i = 0; i < 170 * 60 && !ports.display.reading?.ready; i++) play.step(dt)
  t.portCommand({ type: 'capture' }, 0)
  expect(ports.log.berth?.bodyId).toBe('moon')
  t.portCommand({ type: 'service' }, 0)
  t.portCommand({ type: 'depart' }, 0)
  t.portCommand({ type: 'close' }, 0)
  expect(ship.fuel).toBe(18000)
  deck.command({ type: 'toggle' })
  expect(deck.view()).toMatchObject({ active: true, refused: false, message: '', fuel: 18000 })
}, 20000)

it('flies the nearby affordable pass at 8,300 kg to the low hover', () => {
  const { deck, computer, step, quote, ship, play } = lunar(8300)
  const draft = quote()
  expect(draft.state).toBe('ready')
  expect(ship.deltaV - draft.quote!.deltaV).toBeLessThan(15)
  deck.command(approach)
  step(70 * 60)
  expect(computer.stats.burns).toBe(1)
  expect(computer.engaged).toBe(true)
  for (let i = 0; i < 600 * 60 && computer.engaged; i++) play.step(dt)
  expect(computer.engaged).toBe(false)
  expect(step(120 * 60).reading.gap).toBeCloseTo(8, 0)
}, 20_000)

it('continues the pilot’s countdown through a marginal refusal', () => {
  const { deck, t, computer, play, step } = lunar(7900)
  const nodes = [{ time: arrivalTime + 60, prograde: 20, normal: 0, radial: 0 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
  play.dispatch({ type: 'execute' })
  step()
  const { guidance } = t.planning.display
  expect(guidance).not.toBeNull()
  deck.command(approach)
  expect(computer.engaged).toBe(false)
  expect(step(300)).toMatchObject({
    mode: 'manual',
    refused: true,
    message: expect.stringContaining('hover and return'),
  })
  expect(t.planning.display.guidance).toBe(guidance)
  expect(t.nav.nodes).toEqual(nodes)
  expect(computer.stats.programs).toBe(0)
})

it('leaves manual trim in charge while checking and after refusal', () => {
  const { deck, step, computer } = lunar(7900)
  deck.command({ type: 'throttle', value: 0.1 })
  deck.command(approach)
  expect(deck.view()).toMatchObject({
    mode: 'manual',
    throttle: 0.1,
    message: expect.stringContaining('Checking'),
  })
  expect(step(300)).toMatchObject({ mode: 'manual', throttle: 0.1, refused: true })
  expect(computer.stats.programs).toBe(0)
})

it('does not take over from a replacement plan', () => {
  const { deck, step, t, play, computer } = lunar(9000)
  const node = { time: arrivalTime + 120, prograde: 20, normal: 0, radial: 0 }
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes: [node] })
  play.dispatch({ type: 'panel', panel: 'flight' })
  deck.command(approach)
  expect(computer.engaged).toBe(false)
  const replacement = [{ ...node, normal: 10 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes: replacement })
  play.dispatch({ type: 'panel', panel: 'flight' })
  step(310)
  expect(computer.stats.programs).toBe(0)
  expect(t.nav.nodes).toEqual(replacement)
})

it.each(['cut', 'close', 'steer', 'changed path', 'accept'])(
  'handles %s during a pending handover',
  (action) => {
    const { deck, step, computer, play, ship } = lunar(9000)
    deck.command({ type: 'throttle', value: 0.01 })
    deck.command(approach)
    const clock = singleBatch()
    step()
    clock.mockRestore()
    expect(computer.engaged).toBe(false)
    if (action === 'steer') {
      play.dispatch({ type: 'control', axis: 'yaw', value: 1 })
      step()
      play.dispatch({ type: 'control', axis: 'yaw', value: 0 })
    } else if (action === 'cut' || action === 'close') deck.command({ type: action })
    else if (action === 'changed path') ship.velocity.z += 20
    const view = step(310)
    expect(computer.engaged).toBe(action === 'accept')
    if (action === 'changed path') expect(view.message).toContain('Flight changed')
    if (action === 'cut') expect(view.throttle).toBe(0)
  },
)

it.each([0, 0.1])(
  'steers on the first tick of a fall with %s of the orbital speed sideways',
  (speed) => {
    const { deck, step, computer, ship } = lunar(7900)
    for (const key of ['x', 'y', 'z'] as const)
      ship.velocity[key] =
        speed * ship.velocity[key] - (100 * ship.position[key]) / (moon.radius + 107_000)
    deck.command({ type: 'throttle', value: 0.1 })
    const clock = singleBatch()
    deck.command(approach)
    step()
    clock.mockRestore()
    expect(computer.display).toMatchObject({ phase: 'steering', label: 'Descent' })
  },
)
