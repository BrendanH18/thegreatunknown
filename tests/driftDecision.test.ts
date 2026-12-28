import { expect, it } from 'vitest'
import { landingRuntime } from '../src/physics/landingContact'
import { rateHover } from './fixtures/rateHover'

// A westbound pilot on Mercury has two seconds per tap. Restarting the
// timer on the first clear patch carries the pads back onto the slope.
const site = { latitude: -8.78584384675568, longitude: 53.068381649993626 }
const clear = { latitude: 12.28912627138912, longitude: 91.75595985000001 }

async function cross(seconds: number) {
  await landingRuntime()
  const pilot = rateHover('mercury', site, 8, seconds)
  for (let i = 0; i <= 20; i++) expect(pilot.step().cue).toContain('East or North')
  pilot.rate(0, 0, -1)
  let panel = pilot.step()
  for (let i = 0; panel.hazard && i < 80; i++) {
    expect(panel.cue).toMatch(/Zero rates once clear|Move until clear/)
    panel = pilot.step()
  }
  expect(panel.hazard).toBe('')
  expect(panel.reading.east).toBeLessThan(-0.9)
  function react(cue: string) {
    for (let i = 0; i < 20; i++) {
      panel = pilot.step()
      expect(panel.hazard).toBe('')
      expect(panel.cue).toContain(cue)
    }
    return panel.cue
  }
  return { pilot, first: panel.cue, react }
}

it('keeps a pending Zero rates tap when the fuel warning appears over clear ground', async () => {
  const { pilot, first, react } = await cross(40)
  expect(first).toBe('Zero rates to stop drift')
  expect(react('Zero rates to stop')).toContain('Low fuel')
  pilot.rate()
  expect(pilot.step().cue).toContain('Settle −0.5 now')
  react('Settle −0.5 now')
  await pilot.settleAndLand()
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it.each([32, 27])(
  'allows immediate Settle if the fuel warning came before the patch with %i s of starting fuel',
  async (seconds) => {
    // With 32 s a new stop prompt would expire before the pilot can tap it.
    // With 27 s the ship uses the last of its fuel during touchdown.
    const { pilot, first, react } = await cross(seconds)
    expect(first).toBe('Low fuel · Settle −0.5 now')
    react('Settle −0.5 now')
    await pilot.settleAndLand()
    if (seconds === 27) expect(pilot.ship.fuel).toBe(0)
    else expect(pilot.ship.fuel).toBeGreaterThan(0)
  },
)

it('leaves time to select Settle when the pilot misses a stop over clear ground', async () => {
  await landingRuntime()
  const pilot = rateHover('mercury', clear, 8, 33)
  pilot.rate(0, 0, 1)
  let panel = pilot.step()
  expect(panel.cue).toBe('Zero rates to stop drift')
  // Let the two-tap reserve run down while still aiming east. The deck
  // must release the pending stop even though the footprint stays clear.
  let warned = false
  for (let i = 0; i < 150 && !panel.cue.includes('Settle'); i++) {
    expect(panel.hazard).toBe('')
    expect(panel.cue).toContain('Zero rates to stop')
    if (panel.cue.startsWith('Low fuel')) warned = true
    panel = pilot.step()
  }
  expect(warned).toBe(true)
  const { gap, gravity, east, north } = panel.reading
  const spareSeconds = (panel.deltaV - Math.hypot(east, north)) / gravity - gap / 0.5
  expect(spareSeconds).toBeLessThan(6)
  expect(spareSeconds).toBeGreaterThan(5.8)
  for (let i = 0; i <= 30; i++) {
    if (i) panel = pilot.step()
    expect(panel.hazard).toBe('')
    expect(panel.cue).toBe('Low fuel · Settle −0.5 now')
  }
  await pilot.settleAndLand()
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it('does not treat a stop hidden by a heading hold notice as pending', async () => {
  await landingRuntime()
  const pilot = rateHover('mercury', clear, 8, 33)
  pilot.rate(0, 0, 1)
  pilot.dispatch({ type: 'hold', hold: 'damp' })
  let panel = pilot.step()
  expect(panel.cue).toContain('Heading holds off')
  for (let i = 0; i < 30 && panel.cue.includes('Heading holds off'); i++) panel = pilot.step()
  expect(panel.cue).toBe('Low fuel · Settle −0.5 now')
  for (let i = 0; i < 20; i++) expect(pilot.step().cue).toBe('Low fuel · Settle −0.5 now')
  await pilot.settleAndLand()
})
