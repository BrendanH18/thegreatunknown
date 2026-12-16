import type { Controls, Ship } from '../../../src/core/contracts'
import type { Live, Publication } from '../flying-return'

export const limit = 3600
export const axes = ['throttle', 'pitch', 'yaw', 'roll', 'strafe', 'lift', 'surge'] as const
type Tape = { count: number; inputs: Float64Array }
const tapes = new WeakMap<Ship, Tape>()

// Only the borrowed owner writes here. Unsupported histories cannot be
// guessed from the last pose. Never interrupt flight for an unavailable route.
export function watch(live: Live, signal: AbortSignal) {
  const { ship, t } = live
  if (signal.aborted || tapes.has(ship) || t.stats().ticks !== 0) return
  const tape = { count: 0, inputs: new Float64Array(limit * axes.length) }
  tapes.set(ship, tape)
  signal.addEventListener(
    'abort',
    () => {
      tapes.delete(ship)
    },
    { once: true },
  )
}

export function collect(ship: Ship, controls: Controls, index: number, ordinary: boolean) {
  const tape = tapes.get(ship)
  if (!tape) return
  if (
    !ordinary ||
    ship.hold !== 'manual' ||
    ship.frameId !== 'earth' ||
    index !== tape.count ||
    index >= limit
  ) {
    tapes.delete(ship)
    return
  }
  for (let i = 0; i < axes.length; i++) tape.inputs[index * axes.length + i] = controls[axes[i]!]
  tape.count++
}

export function prefix(owner: Live, source: Publication) {
  const tape = tapes.get(owner.ship)
  if (
    !tape ||
    tape.count !== source.ticks ||
    owner.t.stats().ticks !== source.ticks ||
    owner.t.ship !== owner.ship ||
    !owner.t.nav.paused
  )
    throw Error('No continuous manual approach')
  return tape.inputs.slice(0, tape.count * axes.length)
}
