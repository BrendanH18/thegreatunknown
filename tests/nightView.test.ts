import { afterEach, expect, it, vi } from 'vitest'
import type { Coordinates } from '../src/core/contracts'
import { ringSpacing } from '../src/flight/landing'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const cleanup: (() => void)[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const close of cleanup.splice(0)) close()
})

async function approach(bodyId: string, site: Coordinates | null) {
  const { signal } = new AbortController()
  const start = await nearSurfaceStart(system, 1, { bodyId, site }, undefined, signal)
  const { t, ship, play, close } = openJourney(system, 1, 'sandbox', start)
  cleanup.push(close)
  const landing = t.landing!
  const { x, y, z } = ship.position
  const r = Math.hypot(x, y, z)
  const base = landing.view()!.reading.gap
  /** Move along the local vertical, then draw a frame. */
  function rings(gap: number) {
    const k = 1 + (gap - base) / r
    Object.assign(ship.position, { x: x * k, y: y * k, z: z * k })
    const { nightRings } = landing.view()!
    return [nightRings, t.current().nightRings]
  }
  return { t, play, landing, rings }
}

it('offers the night view over dark ground and draws it only when chosen', async () => {
  const { landing, rings } = await approach('mercury', { latitude: 0, longitude: 160 })
  expect(rings(25)).toEqual([5, 0])
  landing.command({ type: 'night' })
  expect(landing.view()!.night).toBe(true)
  expect(rings(25)).toEqual([5, 5])
  expect(rings(400)).toEqual([25, 25])
  expect(rings(1900)).toEqual([100, 100])
  expect(rings(2100)).toEqual([0, 0])
  expect(rings(25)).toEqual([5, 5])
  // The choice survives closing the panel, but nothing stays on screen
  // without the control that explains it.
  landing.command({ type: 'close' })
  expect(rings(25)).toEqual([0, 0])
  landing.command({ type: 'toggle' })
  expect(rings(25)).toEqual([5, 5])
  const walk = vi.spyOn(landing.field, 'display', 'get').mockReturnValue({} as never)
  expect(rings(25)).toEqual([0, 0])
  walk.mockRestore()
  landing.command({ type: 'night' })
  expect(rings(25)).toEqual([5, 0])
})

it('clears the view when the flight ends and keeps it through a pause', async () => {
  const { t, play, landing, rings } = await approach('mercury', { latitude: 0, longitude: 160 })
  landing.command({ type: 'night' })
  expect(rings(25)).toEqual([5, 5])
  t.pause(true)
  expect(t.current().nightRings).toBe(5)
  t.pause(false)
  landing.command({ type: 'cut' })
  for (let i = 0; i < 600 && !t.nav.paused; i++) play.step(1 / 60)
  expect(landing.failure).toContain('Hard landing')
  expect(t.current().nightRings).toBe(0)
})

it('leaves sunlit ground alone', async () => {
  const { landing, rings } = await approach('mercury', null)
  landing.command({ type: 'night' })
  expect(rings(25)).toEqual([0, 0])
})

it('holds the ring scale through small height changes', () => {
  let last = 5
  const read = [25, 130, 149, 151, 130, 119, 700, 749, 751, 700, 601, 599, 140].map(
    (gap) => (last = ringSpacing(gap, last)),
  )
  expect(read).toEqual([5, 5, 5, 25, 25, 5, 25, 25, 100, 100, 100, 25, 25])
})
