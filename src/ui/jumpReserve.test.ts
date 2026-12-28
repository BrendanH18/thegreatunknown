import { expect, it } from 'vitest'
import { sample } from '../render/precision/route'
import { jumpReserve, reserveWarning, transferReserve } from './jumpReserve'

function pilot(jump: number, engine = 0, fuel = 18_000) {
  const { journal, flight } = sample(400_000).session
  return {
    journal: {
      ...journal,
      mode: 'unknown' as const,
      upgrades: { ...journal.upgrades, engine, jump },
    },
    flight: { ...flight, ship: { ...flight.ship, dryMass: 6000, fuel } },
  }
}

it.each([0, 1, 2, 3])('keeps exactly one basic jump at engine level %i', (engine) => {
  const reserve = jumpReserve(pilot(1, engine))
  const exhaust = (450 + 15 * engine) * 9.80665
  const limit = exhaust * Math.log1p(17_500 / 6500)
  expect(reserveWarning(reserve, limit)).toBe('')
  expect(reserveWarning(reserve, limit + 0.01)).toMatch(
    /Low fuel.*500 kg.*jump.*Free refuelling at Sol stations/,
  )
  expect(reserveWarning(reserve, exhaust * Math.log(4) - 25)).toContain('Low fuel')
})

it('ignores locked drives, coast requests and incomplete edits', () => {
  expect(reserveWarning(jumpReserve(pilot(0)), 6000)).toBe('')
  const low = jumpReserve(pilot(1, 0, 480))
  expect(reserveWarning(low, 0)).toBe('')
  expect(reserveWarning(low, NaN)).toBe('')
  expect(reserveWarning(low, 1)).toContain('Low fuel')
})

it('distinguishes the 500 kg reserve from the fitted fare after rank and relay savings', () => {
  const { flight, journal } = pilot(2)
  const outfit = { payload: 'relay', finish: 'graphite' } as const
  const reserve = jumpReserve({ flight: { ...flight, outfit, merit: 30 }, journal })
  const spendTo = (kg: number) => 450 * 9.80665 * Math.log(24_000 / (6000 + kg))
  expect(reserveWarning(reserve, spendTo(501))).toBe('')
  expect(reserveWarning(reserve, spendTo(161))).toMatch(/Low reserve.*500 kg.*160 kg/)
  expect(reserveWarning(reserve, spendTo(159))).toMatch(/Low fuel.*160 kg/)
})

it('compares transfer margins with the real fare, even before buying a drive', () => {
  const { flight, journal } = pilot(0)
  expect(transferReserve({ flight, journal }, 499.99)).toMatchObject({
    confirm: true,
    warning: expect.stringMatching(/stranded.*basic drive.*500 kg/),
  })
  const outfit = { payload: 'relay', finish: 'graphite' } as const
  const fitted = { flight: { ...flight, outfit, merit: 30 }, journal: pilot(2).journal }
  expect(transferReserve(fitted, 159.99).confirm).toBe(true)
  expect(transferReserve(fitted, 160)).toEqual({
    confirm: false,
    warning: expect.stringMatching(/one jump only.*Your drive.*160 kg/),
  })
  expect(transferReserve(fitted, 320)).toEqual({ confirm: false, warning: '' })
})

it('suggests a lunar fuel stop before departure and gives Sandbox its own service path', () => {
  const { journal, flight } = pilot(0, 0, 3907)
  const primary = { ...flight.primary, body: { ...flight.primary.body, id: 'moon' } }
  const lunar = { ...flight, primary }
  const pilotAtMoon = { flight: lunar, journal: { ...journal, mode: 'sol' as const } }
  for (const kg of [0, 500, 1100]) {
    expect(transferReserve(pilotAtMoon, kg)).toEqual({
      confirm: kg < 500,
      warning: expect.stringMatching(/Before leaving.*Far Lantern.*Flights → Space stations/),
    })
    const arrival = transferReserve(pilotAtMoon, kg, 'earth')
    expect(arrival.confirm).toBe(kg < 500)
    expect(arrival.warning).toMatch(/After capture.*Meridian.*Flights → Space stations/)
    expect(arrival.warning).not.toMatch(/Before leaving|Far Lantern/)
  }
  const sandbox = { flight: lunar, journal: { ...journal, mode: 'sandbox' as const } }
  expect(transferReserve(sandbox, 0)).toEqual({
    confirm: false,
    warning: expect.stringMatching(/Service → Refuel/),
  })
})
