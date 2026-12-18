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

const frame = 1 / 60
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
  /** Ignition as guidance scheduled it, and the end of the leg. */
  readonly ignition: number
  readonly time: number
  /** Guidance's own request and what it left undone, in m/s. */
  readonly requested: number
  readonly error: number
  readonly phase: string
  /** From the fuel used between engaging the leg and its end. */
  readonly deltaV: number
}

export type Pilot = ReturnType<typeof cockpit>

/** Delta-v left in the tank at the main engine's exhaust speed. */
export function deltaVLeft(ship: Ship, level = 0) {
  return engineExhaust(level) * Math.log((ship.dryMass + ship.fuel) / ship.dryMass)
}

/** Estimate through the dialog, counting the frames it took. */
export function ask(c: Pilot, request: AutopilotRequest) {
  const display = () => c.play.read().autopilot!
  if (c.play.read().panel !== 'autopilot') c.dispatch({ type: 'panel', panel: 'autopilot' })
  const started = performance.now()
  c.dispatch({ type: 'quote', request })
  let frames = 0
  for (; display().draft?.state === 'computing' && frames < 60_000; frames++)
    c.play.present(1, frame)
  const draft = display().draft
  expect(draft?.state).not.toBe('computing')
  return { draft: structuredClone(draft!), frames, ms: performance.now() - started }
}

export interface Journey {
  readonly quote: AutopilotDraft
  /** Dialog frames spent on the estimate and its wall time. */
  readonly quoteFrames: number
  readonly quoteMs: number
  readonly burns: readonly Burned[]
  readonly ticks: number
  /** Ticks that advanced the clock by no more than one frame. */
  readonly realTime: number
  /** Ticks spent waiting for the program's next leg. */
  readonly planning: number
  readonly wall: number
  readonly engaged: number
  readonly ended: number
  /** Delta-v budget consumed, main engine and attitude thrusters together. */
  readonly used: number
  readonly message: string
  /** Lowest altitude above the floor radius met around each body, in metres. */
  readonly clearance: ReadonlyMap<string, number>
  /** Phase changes and leg labels, for a failure report. */
  readonly trace: readonly string[]
}

/** Quote through the dialog, engage and fly until the computer lets go. */
export function journey(c: Pilot, targetId: string, limit = 400_000): Journey {
  const request: AutopilotRequest = { program: 'transfer', targetId }
  const asked = ask(c, request)
  expect(asked.draft.reason).toBe('')
  c.dispatch({ type: 'engage', request })
  const display = () => c.play.read().autopilot!
  expect(display().engaged).toBe(true)
  const level = c.game.journal.upgrades.engine
  const exhaust = engineExhaust(level)
  const mass = () => c.ship.dryMass + c.ship.fuel
  const start = deltaVLeft(c.ship, level)
  const engaged = c.now()
  const burns: Burned[] = []
  const trace: string[] = []
  const clearance = new Map<string, number>()
  let ticks = 0
  let realTime = 0
  let planning = 0
  let phase = display().phase
  let label = display().label
  let before = mass()
  let status: { ignition: number; requested: number; error: number; phase: string } | null = null
  const started = performance.now()
  while (display().engaged && ticks < limit && !c.t.contact && !c.t.destroyed) {
    if (display().phase === 'planning') planning++
    c.step()
    ticks++
    if (c.t.stats().accepted <= frame * (1 + 1e-9)) realTime++
    const { ship } = c
    const source = c.flight().primary
    const r = Math.hypot(ship.position.x, ship.position.y, ship.position.z)
    const height = r - floorRadius(source.body, terrain)
    if (!(height >= (clearance.get(ship.frameId) ?? Infinity))) clearance.set(ship.frameId, height)
    const now = display()
    if (now.phase !== phase || now.label !== label) {
      // The guidance of this tick may already be the next burn's.
      if (phase === 'burning' && status)
        burns.push({ label, time: c.now(), ...status, deltaV: exhaust * Math.log(before / mass()) })
      if (now.phase === 'burning') {
        before = mass()
        status = null
      }
      const { orbit } = c.flight()
      const km = (x: number | null) =>
        x === null ? '∞' : ((x - source.body.radius) / 1e3).toFixed(1)
      trace.push(
        `${(c.now() / day).toFixed(4)} d ${ship.frameId} ${now.phase} ${now.label} · ` +
          `${km(orbit.periapsis)} × ${km(orbit.apoapsis)} km`,
      )
      phase = now.phase
      label = now.label
    }
    const guidance = c.t.planning.display.guidance
    if (guidance && phase === 'burning')
      status = {
        ignition: guidance.ignition,
        requested: guidance.requested,
        error: guidance.error,
        phase: guidance.phase,
      }
  }
  expect(c.t.contact).toBe(false)
  expect(c.t.destroyed).toBe(false)
  return {
    quote: asked.draft,
    quoteFrames: asked.frames,
    quoteMs: asked.ms,
    burns,
    ticks,
    realTime,
    planning,
    wall: performance.now() - started,
    engaged,
    ended: c.now(),
    used: start - deltaVLeft(c.ship, level),
    message: c.last(),
    clearance,
    trace,
  }
}

const kinds = [
  ['departure', /^(Leave |Depart for )/],
  ['corrections', /^(Correct course|Set the approach|Climb clear)/],
  ['capture', /^(Capture|Late capture)/],
] as const

/** Delta-v of the burns by kind. Anything else is a trim of the final orbit. */
export function split(burns: readonly Burned[]) {
  const out = { departure: 0, corrections: 0, capture: 0, trims: 0, count: 0 }
  for (const burn of burns) {
    const kind = kinds.find(([, pattern]) => pattern.test(burn.label))?.[0] ?? 'trims'
    out[kind] += burn.deltaV
    if (kind === 'corrections') out.count++
  }
  return out
}

/** One line per journey for the test log. */
export function summary(name: string, c: Pilot, out: Journey) {
  const { orbit, primary } = c.flight()
  const { quote } = out
  const km = (r: number | null) => (r === null ? '∞' : ((r - primary.body.radius) / 1e3).toFixed(0))
  const parts = split(out.burns)
  const q = quote.quote
  const first = q!.legs[0]!.time!
  return [
    name,
    `quote ${q?.deltaV.toFixed(0)} m/s · ${q?.summary} · ${out.quoteFrames} frames ${out.quoteMs.toFixed(0)} ms`,
    '  ' +
      q!.legs
        .map(
          (leg) =>
            `${leg.label} ${leg.deltaV.toFixed(1)}` +
            (leg.time === null ? '' : ` at ${(leg.time / day).toFixed(3)} d`),
        )
        .join(' · '),
    `wait ${((first - out.engaged) / day).toFixed(2)} d · flight ${((out.ended - first) / day).toFixed(2)} d · arrival vs quote ${((out.ended - q!.arrival) / 3600).toFixed(1)} h`,
    `Δv used ${out.used.toFixed(0)} · dep ${parts.departure.toFixed(0)} · corr ${parts.corrections.toFixed(1)} (${parts.count}) · capture ${parts.capture.toFixed(0)} · trims ${parts.trims.toFixed(1)}`,
    `orbit ${km(orbit.periapsis)} × ${km(orbit.apoapsis)} km at ${primary.body.id} · "${out.message}"`,
    `ticks ${out.ticks} · 1x ${out.realTime} · planning ${out.planning} · wall ${(out.wall / 1e3).toFixed(1)} s`,
    ...out.burns.map(
      (b) =>
        `  ${b.label} · ${b.deltaV.toFixed(1)} m/s (asked ${b.requested.toFixed(1)}, ${b.phase}) at ${(b.time / day).toFixed(3)} d`,
    ),
  ].join('\n')
}
