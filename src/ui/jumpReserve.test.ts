import { expect, it } from 'vitest'
import { sample } from '../render/precision/route'
import { jumpReserve, reserveWarning } from './jumpReserve'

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
