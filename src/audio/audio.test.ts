import { afterEach, expect, it, vi } from 'vitest'
import { createRandom } from '../core'
import type { Flight } from '../core/contracts'
import { pressure, unit } from './flight'
import { createAudio } from './index'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('uses the local co-rotating air velocity, including a tilted retrograde primary', () => {
  const ship = {
    landed: false,
    position: { x: 8, y: 0, z: 0 },
    velocity: { x: 0, y: -3, z: 4 },
  }
  const primary = { body: { spinRate: -0.625, pole: { x: 0, y: 0.8, z: 0.6 } } }
  // Only the inertial state and atmospheric inputs are read here.
  const flight = { density: 1.2, ship, primary } as Flight
  expect(pressure(flight)).toBe(0)
  ship.velocity.x = 100
  expect(pressure(flight)).toBe(6000)
  expect(pressure({ ...flight, density: 0 })).toBe(0)
  ship.landed = true
  expect(pressure(flight)).toBe(0)
})

it('clips control overshoot and fails silent on invalid gain', () => {
  expect([NaN, Infinity, -1, 0, 0.2, 1, 1.2].map(unit)).toEqual([0, 0, 0, 0, 0.2, 1, 1])
})

it('leaves the context locked outside activation and retries after a denied resume', async () => {
  const userActivation = { isActive: false }
  vi.stubGlobal('navigator', { userActivation })
  const close = vi.fn(async () => {})
  const resume = vi.fn().mockRejectedValue(new Error('denied'))
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = resume
      close = close
    },
  )
  const audio = createAudio(createRandom(17))
  await audio.unlock()
  expect(resume).not.toHaveBeenCalled()
  userActivation.isActive = true
  await audio.unlock()
  expect(audio.stats().state).toBe('failed')
  await audio.unlock()
  expect(close).toHaveBeenCalledTimes(2)
  audio.dispose()
})

it('attaches no listeners after disposal during an asynchronous unlock', async () => {
  vi.stubGlobal('navigator', { userActivation: { isActive: true } })
  const close = vi.fn(async () => {})
  const addEventListener = vi.fn()
  vi.stubGlobal('document', { addEventListener })
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = () => Promise.resolve()
      close = close
      addEventListener = addEventListener
    },
  )
  const audio = createAudio(createRandom(18))
  const pending = audio.unlock()
  audio.dispose()
  await pending
  expect(addEventListener).not.toHaveBeenCalled()
  expect(close).toHaveBeenCalledOnce()
  expect(audio.stats().state).toBe('disposed')
})
