import type { Ship } from '../core/contracts'
import { createContact } from './contact'
import type { surfaceOrbit } from './surfaceSessionOrbit'

type Flight = ReturnType<typeof surfaceOrbit>

// C904 owns the only runtime and init promise. No direct init() here:
// the compatibility wrapper decodes its entire payload even on a cache hit.
// Remember only successful initialization, never a rig, pose or patch.
let initialized = false
let constructing = false

export function startWarmup() {
  const started = performance.now()
  let importedMs = 0,
    setupMs = 0
  let state: 'loading' | 'constructing' | 'released' | 'cached' | 'cancelled' | 'failed' = 'loading'
  let cancelWait!: () => void
  const revoked = new Promise<false>((resolve) => {
    cancelWait = () => resolve(false)
  })
  // Overlap code loading with C1801. No world until the verified site and
  // measured state have passed the complete admission and coverage checks.
  const loaded = import('@dimforge/rapier3d-compat').then(
    () => {
      importedMs = performance.now() - started
      return true
    },
    () => false,
  )

  async function construct(flight: Flight, ship: Ship) {
    const { bridge, moon, patch } = flight
    const zero = { x: 0, y: 0, z: 0 }
    const pose = {
      position: { ...zero },
      velocity: { ...zero },
      attitude: { ...zero, w: 1 },
      angularVelocity: { ...zero },
    }
    bridge.toLocal(ship, pose)
    const start = performance.now()
    constructing = true
    state = 'constructing'
    try {
      // C904 initializes its module only via createContact. Construct at
      // the admitted epoch, never a predicted crossing. No step or solve.
      const rig = await createContact(
        {
          ...pose,
          spin: pose.angularVelocity,
          kg: ship.dryMass + ship.fuel,
          radius: moon.radius,
          gravity: moon.mu / (moon.radius + patch.height) ** 2,
        },
        patch,
        moon.spinRate,
      )
      rig.dispose()
      initialized = true
      return true
    } finally {
      setupMs = performance.now() - start
      constructing = false
    }
  }
  async function prepare(flight: Flight, ship: Ship, current: () => void) {
    const timer = setTimeout(cancelWait, 10000)
    try {
      const imported = await Promise.race([loaded, revoked])
      current()
      if (!imported) throw Error('Contact runtime unavailable')
      if (initialized) {
        state = 'cached'
        return
      }
      if (constructing) throw Error('Contact runtime still draining')
      const released = await Promise.race([construct(flight, ship), revoked])
      current()
      if (!released) throw Error('Contact warmup timed out')
      state = 'released'
    } catch (error) {
      if (state !== 'cancelled') state = 'failed'
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    prepare,
    cancel() {
      state = 'cancelled'
      cancelWait()
    },
    stats: () => ({ state, importedMs, setupMs, constructing, initialized }),
  }
}
