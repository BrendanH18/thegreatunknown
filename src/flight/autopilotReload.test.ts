import { afterEach, expect, it, vi } from 'vitest'
import type { FlightPlayer } from '../cloud/player'
import { rememberTrip, takeTrip } from './autopilotReload'

afterEach(() => vi.unstubAllGlobals())

const earth = { mode: 'sol', seed: 42 } as const

it.each(['reload', 'back_forward', 'seed', 'mode', 'pilot', 'stopped'])(
  'only a reload of the same pilot and flight can consume the trip notice (%s)',
  (change) => {
    const history = {
      state: { flightStarted: true },
      replaceState(state: typeof this.state) {
        this.state = state
      },
    }
    vi.stubGlobal('history', history)
    vi.stubGlobal('performance', {
      getEntriesByType: () => [{ type: change === 'back_forward' ? change : 'reload' }],
    })
    vi.stubGlobal('document', {
      querySelector: () => ({ content: 'pk_test_' + btoa('clerk.example$') }),
    })
    let owner = 'user_A'
    vi.stubGlobal('localStorage', { getItem: () => owner })
    const player = { signedIn: true, current: () => true } as FlightPlayer
    rememberTrip(player, earth, 'Fly to Moon')
    expect(history.state).toHaveProperty('interruptedTrip')
    if (change === 'pilot') owner = 'user_B'
    if (change === 'stopped') rememberTrip(player, earth, '')
    const trip = takeTrip(player, {
      mode: change === 'mode' ? 'sandbox' : earth.mode,
      seed: change === 'seed' ? 1 : earth.seed,
    })
    expect(trip).toBe(change === 'reload' ? 'Fly to Moon' : undefined)
    expect(history.state).toEqual({ flightStarted: true })
    expect(takeTrip(player, earth)).toBeUndefined()
  },
)
