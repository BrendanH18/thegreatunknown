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

function lunar(fuel: number, altitude = 107_000) {
  const ship = circularStart(moon, arrivalTime, altitude, 0, 0, 90)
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
  function quote({ clearance = 250, engage = false } = {}) {
    const request = { program: 'descend', clearance } as const
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request })
    const draft = computer.display.draft!
    for (let i = 0; i < 1000 && draft.state === 'computing'; i++) computer.estimate()
    if (engage) {
      expect(draft.state).toBe('ready')
      play.dispatch({ type: 'engage', request })
    } else play.dispatch({ type: 'panel', panel: 'flight' })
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

it.each([
  [104_000, 12_000, 10],
  [107_000, 14_000, 100],
  [107_000, 12_000, 1000],
])('checks Approach from settled Damp at %i m, %i kg and %i×', (altitude, fuel, factor) => {
  const { deck, computer, t, play, ship, step } = lunar(fuel, altitude)
  play.dispatch({ type: 'control', axis: 'yaw', value: 1 })
  step(30)
  play.dispatch({ type: 'control', axis: 'yaw', value: 0 })
  play.dispatch({ type: 'hold', hold: 'damp' })
  step(120)
  play.dispatch({ type: 'warp', factor })
  step()
  expect(t.nav.warp).toBe(factor)
  expect(ship.hold).toBe('damp')
  const before = t.current().time
  const clock = singleBatch()
  deck.command(approach)
  step(40)
  expect(t.current().time - before).toBeCloseTo(40 * dt)
  expect(t.nav.rails).toBe(false)
  expect(ship.hold).toBe('damp')
  expect(computer.engaged).toBe(false)
  clock.mockRestore()
  expect(step(300)).toMatchObject({ mode: 'approach', refused: false })
  expect(computer.display.phase).toBe('burning')
})

it.each([12_000, 7900])('keeps checking %i kg on Damp through Night, Mark and Pace', (fuel) => {
  const { deck, t, play, ship, step, computer } = lunar(fuel)
  play.dispatch({ type: 'hold', hold: 'damp' })
  step(120)
  const clock = singleBatch()
  deck.command(approach)
  const site = { latitude: 10, longitude: 30 }
  for (const command of [{ type: 'night' }, { type: 'mark', site }, { type: 'pace' }] as const) {
    step(20)
    deck.command(command)
    expect(deck.view()?.message).toContain('Checking')
    expect(ship.hold).toBe('damp')
    expect(computer.engaged).toBe(false)
    expect(deck.pace).toBe(1)
  }
  expect(deck.view()).toMatchObject({ night: true, target: site })
  pacedSteps(t, play.step, undefined, dt)
  expect(computer.stats.slices).toBe(61)
  clock.mockRestore()
  const view = step(300)
  if (fuel === 7900) {
    expect(view.message).toContain('hover and return')
    expect(ship.hold).toBe('damp')
    expect(ship.fuel).toBe(fuel)
    expect(computer.stats.programs).toBe(0)
  } else {
    expect(view).toMatchObject({ mode: 'approach', refused: false })
    expect(computer.display.phase).toBe('burning')
    expect(computer.stats.programs).toBe(1)
  }
})

it.each(['close', 'toggle'] as const)('announces a pending cancellation on %s', (type) => {
  const { deck, play, ship, step, computer } = lunar(12_000)
  play.dispatch({ type: 'hold', hold: 'damp' })
  step(120)
  const clock = singleBatch()
  deck.command(approach)
  expect(step(20).message).toContain('Checking')
  clock.mockReturnValue(1000)
  deck.command({ type })
  expect(deck.active).toBe(false)
  const alert = createFlightAlert()
  // The HUD gives the previous hold acknowledgement its four seconds.
  const hud = alert(play.present(1, 4), deck.active, deck.instruments())
  expect(hud.message).toContain('Approach check cancelled')
  clock.mockReturnValue(6100)
  expect(play.present(1, dt).message).not.toContain('cancelled')
  step(600)
  expect(ship.hold).toBe('damp')
  expect(computer.stats.programs).toBe(0)
})

it.each(['X', 'paused X', 'deck Cut'])('cancels a pending check on Damp with %s', (cut) => {
  const { deck, play, ship, step, computer } = lunar(12_000)
  play.dispatch({ type: 'hold', hold: 'damp' })
  step(120)
  const clock = singleBatch()
  deck.command(approach)
  // A released thrust control alone is not a Cut.
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  expect(step(15).message).toBe('Checking fuel for hover and return')
  expect(computer.engaged).toBe(false)
  const { slices } = computer.stats
  if (cut === 'deck Cut') {
    play.release()
    deck.command({ type: 'cut' })
    expect(deck.view()?.message).toBe('Engines off')
  } else {
    if (cut === 'paused X') play.dispatch({ type: 'pause' })
    play.dispatch({ type: 'abortBurn' })
    play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
    expect(deck.view()?.message).toBe('Approach check cancelled')
    expect(play.present(1, dt).message).toBe('Approach check cancelled')
    if (cut === 'paused X') play.dispatch({ type: 'pause' })
    expect(ship.hold).toBe('damp')
  }
  clock.mockRestore()
  expect(step(400)).toMatchObject({ mode: 'manual', throttle: 0, fuel: 12_000 })
  expect(computer.stats).toMatchObject({ programs: 0, slices })
  expect(computer.engaged).toBe(false)
  deck.command(approach)
  expect(play.present(1, dt).message).not.toContain('cancelled')
  expect(step(300).mode).toBe('approach')
})

it('withdraws a paused check without clearing the pilot’s trim', () => {
  const { deck, play, step, computer } = lunar(12_000)
  deck.command({ type: 'throttle', value: 0.02 })
  const clock = singleBatch()
  deck.command(approach)
  expect(step(15).message).toContain('Checking')
  play.dispatch({ type: 'pause' })
  play.dispatch({ type: 'abortBurn' })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  expect(deck.view()?.message).toContain('Approach check cancelled')
  play.dispatch({ type: 'pause' })
  clock.mockRestore()
  expect(step(400).throttle).toBe(0.02)
  expect(computer.stats.programs).toBe(0)
})

it('aborts the countdown and pending check but keeps the unspent node', () => {
  const { deck, play, t, step, computer } = lunar(12_000)
  const nodes = [{ time: arrivalTime + 5000, prograde: 20, normal: 0, radial: 0 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
  play.dispatch({ type: 'execute' })
  const clock = singleBatch()
  deck.command(approach)
  expect(step(15).message).toContain('Checking')
  expect(t.planning.display.guidance).not.toBeNull()
  play.dispatch({ type: 'abortBurn' })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  expect(play.present(1, dt).message).toContain('Burn aborted')
  expect(deck.view()?.message).toBe('Approach check cancelled')
  clock.mockRestore()
  step(400)
  expect(t.planning.display.guidance).toBeNull()
  expect(t.nav.nodes).toEqual(nodes)
  expect(computer.stats.programs).toBe(0)
})

it('shows the running pace during a check and applies the selected pace on refusal', () => {
  const { deck, step, computer } = lunar(7900)
  deck.command({ type: 'mode', mode: 'rate' })
  step(2)
  const clock = singleBatch()
  deck.command(approach)
  expect(step(5).message).toContain('Checking')
  deck.command({ type: 'pace' })
  expect(deck.pace).toBe(1)
  expect(deck.view()?.pace).toBe(1)
  clock.mockRestore()
  expect(step(300)).toMatchObject({ mode: 'rate', pace: 4, refused: true })
  expect(deck.pace).toBe(4)
  expect(computer.stats.programs).toBe(0)
})

it.each([7900, 14_000])('protects a distant plan at 100× until the %i kg decision', (fuel) => {
  const { deck, t, computer, play, step, ship } = lunar(fuel)
  const nodes = [{ time: arrivalTime + 5000, prograde: 20, normal: 0, radial: 0 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  play.dispatch({ type: 'panel', panel: 'flight' })
  play.dispatch({ type: 'warp', factor: 100 })
  step()
  expect(t.nav.warp).toBe(100)
  const clock = singleBatch()
  deck.command(approach)
  step(15)
  deck.command(approach)
  expect(t.nav.nodes).toEqual(nodes)
  expect(t.nav.warp).toBe(1)
  expect(computer.engaged).toBe(false)
  // Repeated requests must not keep restarting the deferred rehearsal.
  clock.mockReturnValue(1000)
  for (let i = 0; i < 30 && !computer.engaged && !deck.view()!.refused; i++) {
    deck.command(approach)
    step()
  }
  const view = step(5)
  if (fuel === 7900) {
    expect(view.message).toContain('hover and return')
    expect(t.nav.nodes).toEqual(nodes)
    expect(ship.fuel).toBe(fuel)
    expect(computer.engaged).toBe(false)
  } else {
    expect(view.mode).toBe('approach')
    // The map now shows the computer's burn without a pilot plan behind it.
    expect(t.planning.display.own).toEqual([])
    expect(t.nav.nodes[0]!.prograde).toBeLessThan(0)
    expect(computer.display.phase).toBe('burning')
  }
})

it('leaves an automatic coast in charge until the pilot limits its warp', () => {
  const { deck, t, computer, play, step, ship } = lunar(12_000)
  for (const key of ['x', 'y', 'z'] as const) ship.velocity[key] *= 1.001
  const request = { program: 'coast', to: 'apoapsis' } as const
  play.dispatch({ type: 'engage', request })
  play.dispatch({ type: 'warp', factor: 100 })
  step(10)
  expect(t.nav.warp).toBe(100)
  deck.command(approach)
  expect(step()).toMatchObject({ refused: true, message: expect.stringContaining('1×') })
  expect(computer.display).toMatchObject({ request, phase: 'coasting', cap: 100 })
  expect(t.nav.warp).toBe(100)
  play.dispatch({ type: 'warp', factor: 1 })
  deck.command(approach)
  expect(step(300)).toMatchObject({ mode: 'approach', refused: false })
  expect(computer.display.request?.program).toBe('descend')
})

it('honours a new warp choice during a deferred check and explains how to retry', () => {
  const { deck, t, computer, play, step } = lunar(12_000)
  play.dispatch({ type: 'hold', hold: 'damp' })
  deck.command(approach)
  step()
  play.dispatch({ type: 'warp', factor: 100 })
  expect(step(10)).toMatchObject({ refused: true, message: expect.stringContaining('1×') })
  expect(t.nav.warp).toBe(100)
  expect(computer.engaged).toBe(false)
})

it.each([0.7, 1])('explains how to retry at %s trim and leaves that power on', (value) => {
  const { deck, step, computer, ship } = lunar(12_000)
  deck.command({ type: 'throttle', value })
  const clock = singleBatch()
  deck.command(approach)
  const view = step(60)
  clock.mockRestore()
  expect(view).toMatchObject({ mode: 'manual', throttle: value, refused: true })
  expect(view.message).toContain('0% thrust')
  expect(computer.stats.programs).toBe(0)
  expect(ship.fuel).toBeLessThan(12_000)
  deck.command({ type: 'cut' })
  deck.command(approach)
  expect(step(300)).toMatchObject({ mode: 'approach', refused: false })
})

it('ignores a second Approach tap while the first is planning', () => {
  const { deck, step, computer } = lunar(12_000)
  const clock = singleBatch()
  deck.command(approach)
  step(15)
  expect(computer.display.phase).toBe('planning')
  deck.command(approach)
  step()
  expect(computer.stats.slices).toBe(16)
  clock.mockRestore()
  expect(step(300)).toMatchObject({ mode: 'approach', refused: false })
  expect(computer.display.phase).toBe('burning')
  expect(computer.stats.programs).toBe(1)
})

it('keeps an idle pilot’s accepted Approach running through display changes and Close', () => {
  const { deck, step, computer } = lunar(12_000)
  const clock = singleBatch()
  deck.command(approach)
  step(20)
  deck.command({ type: 'night' })
  deck.command({ type: 'mark', site: null })
  deck.command({ type: 'pace' })
  deck.command({ type: 'close' })
  expect(deck.reminder).toBe('')
  expect(computer.display.phase).toBe('planning')
  clock.mockRestore()
  expect(step(300)).toMatchObject({ active: false, mode: 'approach', refused: false })
  expect(computer.display.phase).toBe('burning')
  expect(computer.stats.programs).toBe(1)
})

it.each([250, 500])(
  'keeps the quoted %i m hover in charge when Approach is tapped from orbit',
  (clearance) => {
    const { deck, step, computer, quote, play } = lunar(12_000)
    quote({ clearance, engage: true })
    const clock = singleBatch()
    step()
    const request = computer.display.request
    expect(request).toEqual({ program: 'descend', clearance })
    deck.command(approach)
    expect(deck.view()?.message).toContain(`Hover at ${clearance} m`)
    const view = step(90)
    expect(view).toMatchObject({ mode: 'manual', refused: true })
    expect(view.message).toContain(`Hover at ${clearance} m`)
    expect(view.message).toContain('Approach')
    expect(computer.display.request).toBe(request)
    expect(computer.stats.programs).toBe(1)
    expect(computer.display.phase).toBe('burning')
    deck.command(approach)
    const slices = computer.stats.slices
    step(90)
    expect(computer.stats.slices).toBe(slices)
    clock.mockRestore()
    if (clearance === 500) {
      deck.command({ type: 'cut' })
      expect(step()).toMatchObject({ throttle: 0, message: 'Engines off' })
      expect(computer.engaged).toBe(false)
      return
    }
    for (let i = 0; i < 600 * 60 && deck.view()!.reading.gap > 4800; i++) play.step(dt)
    const { gap, vertical, east, north } = deck.view()!.reading
    expect(gap).toBeLessThan(5000)
    expect(vertical).toBeLessThan(0)
    expect(Math.hypot(east, north)).toBeGreaterThan(80)
    deck.command(approach)
    expect(step()).toMatchObject({
      refused: true,
      message: 'Hover at 250 m active · try Approach at hover',
    })
    expect(computer.display.request).toBe(request)
    expect(computer.stats.programs).toBe(1)
    for (let i = 0; i < 600 * 60 && !computer.display.steering?.phase.startsWith('Hover'); i++)
      play.step(dt)
    step(60)
    expect(computer.display.steering?.clearance).toBeCloseTo(250, 0)
    expect(computer.display.request).toBe(request)
    deck.command(approach)
    expect(computer.engaged).toBe(false)
    expect(step(60 * 60).reading.gap).toBeCloseTo(8, 0)
  },
  20_000,
)

it('retires the hover instruction on a pilot override of the quoted descent', () => {
  const { deck, step, computer, quote, play } = lunar(12_000)
  quote({ engage: true })
  step()
  deck.command(approach)
  expect(deck.view()?.message).toContain('Hover at 250 m')
  play.dispatch({ type: 'abortBurn' })
  expect(computer.engaged).toBe(false)
  expect(step()).toMatchObject({ refused: false, message: '', throttle: 0 })
})

it.each([7900, 8300])('finishes the %i kg fuel check at one batch per tick', (fuel) => {
  const { deck, step, computer, ship, t } = lunar(fuel)
  singleBatch()
  deck.command(approach)
  step(310)
  expect(computer.display.phase).toBe('planning')
  const view = step(400)
  expect(computer.stats.slices).toBeGreaterThan(310)
  if (fuel === 7900) {
    expect(view.message).toContain('hover and return')
    expect(ship.fuel).toBe(fuel)
    expect(computer.stats.legs).toBe(0)
  } else {
    expect(view.refused).toBe(false)
    expect(computer.display.phase).toBe('burning')
    expect(t.planning.display.guidance!.ignition - t.current().time).toBeGreaterThan(40)
  }
})

it('checks for orbital drift even after five seconds of undisturbed planning', () => {
  const { deck, step, computer, ship } = lunar(12_000)
  singleBatch()
  deck.command(approach)
  step(310)
  expect(computer.display.phase).toBe('planning')
  ship.position.z += 20
  expect(step(300).message).toContain('Flight changed')
  expect(computer.stats.legs).toBe(0)
})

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

it.each([60, 5000])('keeps the pilot’s %i s countdown through a marginal refusal', (delay) => {
  const { deck, t, computer, play, step } = lunar(7900)
  const nodes = [{ time: arrivalTime + delay, prograde: 20, normal: 0, radial: 0 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
  play.dispatch({ type: 'execute' })
  if (delay === 5000) play.dispatch({ type: 'warp', factor: 100 })
  step()
  const { guidance } = t.planning.display
  expect(guidance).not.toBeNull()
  if (delay === 5000) expect(t.nav.warp).toBe(100)
  deck.command(approach)
  expect(computer.engaged).toBe(false)
  expect(t.nav.warp).toBe(1)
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
