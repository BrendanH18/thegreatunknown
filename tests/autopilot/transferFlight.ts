import { expect } from 'vitest'
import { floorRadius, parkingRadius, sourceOf } from '../../src/autopilot/orbits'
import type { AutopilotDraft, AutopilotRequest, Body, Ship } from '../../src/core/contracts'
import { circularStart } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { createEphemeris } from '../../src/physics'
import { engineExhaust } from '../../src/ship/burn'
import { system, type cockpit } from './flight'

// Whole transfers through the real flight, with the numbers a pilot would
// want to check against the estimate.

const terrain = flightSurface(1)
export const day = 86_400

export function body(id: string): Body {
  const found = system.bodies.find((item) => item.id === id)
  if (!found) throw new RangeError('Unknown body ' + id)
  return found
}

const tree = createEphemeris(system)

/** Height of the orbit the transfer program parks in. */
export function parking(id: string) {
  return parkingRadius(sourceOf(tree, id), terrain)! - body(id).radius
}

export interface Parked {
  readonly height?: number
  readonly fuel?: number
  /** Latitude, longitude and heading in degrees, as circularStart takes them. */
  readonly over?: readonly [number, number, number]
}

/** A circular orbit, at the usual parking height unless given. */
export function parked(id: string, time: number, options: Parked = {}) {
  const [latitude, longitude, heading] = options.over ?? [20, 40, 70]
  const height = options.height ?? parking(id)
  const ship = circularStart(body(id), time, height, latitude, longitude, heading)
  if (options.fuel !== undefined) ship.fuel = options.fuel
  return { time, ship }
}

export interface Burned {
  readonly label: string
  /** As guidance scheduled it. */
  readonly ignition: number
  /** From the fuel used between engaging the leg and its end. */
  readonly deltaV: number
}

export type Pilot = ReturnType<typeof cockpit>

/** Delta-v left in the tank at the main engine's exhaust speed. */
export function deltaVLeft(ship: Ship, level = 0) {
  return engineExhaust(level) * Math.log((ship.dryMass + ship.fuel) / ship.dryMass)
}

export interface Journey {
  readonly quote: AutopilotDraft
  /** Dialog frames spent on the estimate and its wall time. */
  readonly quoteFrames: number
  readonly quoteMs: number
  readonly burns: readonly Burned[]
  readonly ticks: number
  /** Ticks spent waiting for the program's next leg. */
  readonly planning: number
  readonly wall: number
  readonly ended: number
  /** Delta-v budget consumed, main engine and attitude thrusters together. */
  readonly used: number
  readonly message: string
  /** Lowest altitude above the floor radius met around each body, in metres. */
  readonly clearance: ReadonlyMap<string, number>
}

/** Quote through the dialog, engage and fly until the computer lets go. */
export function journey(c: Pilot, targetId: string, limit = 400_000): Journey {
  const request: AutopilotRequest = { program: 'transfer', targetId }
  const asked = c.ask(request)
  expect(asked.draft.reason).toBe('')
  c.dispatch({ type: 'engage', request })
  const display = () => c.play.read().autopilot!
  expect(display().engaged).toBe(true)
  const level = c.game.journal.upgrades.engine
  const exhaust = engineExhaust(level)
  const mass = () => c.ship.dryMass + c.ship.fuel
  const start = deltaVLeft(c.ship, level)
  const burns: Burned[] = []
  const clearance = new Map<string, number>()
  let ticks = 0
  let planning = 0
  let phase = display().phase
  let label = display().label
  let before = mass()
  let ignition: number | null = null
  const started = performance.now()
  while (display().engaged && ticks < limit && !c.t.contact && !c.t.destroyed) {
    if (display().phase === 'planning') planning++
    c.step()
    ticks++
    const { ship } = c
    const source = c.flight().primary
    const r = Math.hypot(ship.position.x, ship.position.y, ship.position.z)
    const height = r - floorRadius(source.body, terrain)
    if (!(height >= (clearance.get(ship.frameId) ?? Infinity))) clearance.set(ship.frameId, height)
    const now = display()
    if (now.phase !== phase || now.label !== label) {
      // The guidance of this tick may already be the next burn's.
      if (phase === 'burning' && ignition !== null)
        burns.push({ label, ignition, deltaV: exhaust * Math.log(before / mass()) })
      if (now.phase === 'burning') {
        before = mass()
        ignition = null
      }
      phase = now.phase
      label = now.label
    }
    const guidance = c.t.planning.display.guidance
    if (guidance && phase === 'burning') ignition = guidance.ignition
  }
  expect(c.t.contact).toBe(false)
  expect(c.t.destroyed).toBe(false)
  return {
    quote: asked.draft,
    quoteFrames: asked.frames,
    quoteMs: asked.ms,
    burns,
    ticks,
    planning,
    wall: performance.now() - started,
    ended: c.now(),
    used: start - deltaVLeft(c.ship, level),
    message: c.last(),
    clearance,
  }
}

const correction = /^(Correct course|Set the approach|Climb clear)/

/** Number and delta-v of the corrections on the way. */
export function split(burns: readonly Burned[]) {
  const out = { corrections: 0, count: 0 }
  for (const { label, deltaV } of burns)
    if (correction.test(label)) {
      out.corrections += deltaV
      out.count++
    }
  return out
}
