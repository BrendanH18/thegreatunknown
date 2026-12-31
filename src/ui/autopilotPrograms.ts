import type {
  Apsis,
  AutopilotDisplay,
  AutopilotProgramId,
  AutopilotQuote,
  AutopilotRequest,
  BurnStatus,
  DockReading,
  Flight,
  GravitySource,
  QuoteLeg,
} from '../core/contracts'
import { approach, brisk } from '../autopilot/legs'
import {
  ceilingRadius,
  descentRadius,
  escaping,
  floorRadius,
  hazardRadius,
  moonReturn,
  parkingRadius,
  strays,
} from '../autopilot/orbits'
import { hopBetween, type Hop } from '../autopilot/route'
import {
  collarOffset,
  dockReading,
  pilotRange,
  stagingRange,
  stationFenderBack,
  stationFenderRadius,
} from '../core/ports'
import { readDock } from '../physics/ports'
import { inner, norm } from '../physics/vectors'
import { engineExhaust, scheduleBurn } from '../ship/burn'
import { cost } from './orbitPlan'
import { measure } from './readings'

// What the dialog can tell from one paused flight sample. These are hints to
// steer the choice and check the quoted departure.

export type Local = Pick<
  Flight,
  'time' | 'ship' | 'primary' | 'sources' | 'target' | 'orbit' | 'reliefBound' | 'nodes'
> &
  Partial<Pick<Flight, 'clearance'>>

/** Where the ship is, for the heading of the dialog. */
export function whereabouts({ ship, primary, orbit, clearance }: Local) {
  const { name, radius } = primary.body
  if (ship.landed) return `Landed on ${name}`
  // A wrapped summary must keep each unit with its reading.
  const height = (metres: number) => measure(metres).replace(' ', '\u00a0')
  const { periapsis, apoapsis } = orbit
  if (periapsis < radius) {
    // Near the ground read the height above it, named as on the HUD.
    const up =
      clearance === undefined
        ? height(norm(ship.position) - radius) + ' up'
        : height(clearance) + ' AGL'
    const leaving =
      inner(ship.position, ship.velocity) > 0 && (apoapsis === null || apoapsis >= primary.soi)
    return `${leaving ? 'Leaving' : 'Suborbital over'} ${name} · ${up}`
  }
  return apoapsis === null
    ? `Passing ${name} · Pe\u00a0${height(periapsis - radius)}`
    : `${name} orbit · Pe\u00a0${height(periapsis - radius)} · Ap\u00a0${height(apoapsis - radius)}`
}

export interface Range {
  readonly min: number
  readonly max: number
}

/** Metres above the ground. Lower leaves no room to brake, higher is an orbit. */
export const clearances: Range = { min: 20, max: 5000 }
const round = 1e-4

/** Estimate contact with the same cylindrical fender as portGuard. Drift
 * is linear in the port frame. First find the time inside the radius,
 * then see whether the ship passes between the faces during that time. */
function meetsFender(dock: DockReading, wait: number, duration: number, travel: number) {
  let start = 0
  let end = wait + duration
  const { right, up, across, vertical, drift, closing } = dock
  if (drift > 0) {
    const miss = Math.abs(right * vertical - up * across) / drift
    if (miss >= stationFenderRadius) return false
    const nearest = -(right * across + up * vertical) / drift ** 2
    const half = Math.sqrt(stationFenderRadius ** 2 - miss ** 2) / drift
    start = Math.max(start, nearest - half)
    end = Math.min(end, nearest + half)
    if (start >= end) return false
  } else if (dock.offset >= stationFenderRadius) return false

  // Approximate the burn with constant acceleration chosen to match
  // the quoted distance at cutoff. The gap is linear then concave.
  const acceleration = (2 * travel) / duration ** 2
  const gap = (t: number) =>
    dock.gap - closing * t - 0.5 * acceleration * Math.max(0, t - wait) ** 2
  if (Math.min(gap(start), gap(end)) > 0) return false
  // A ship opening away from the collar can turn back during the burn.
  const peak = closing < 0 ? Math.max(start, Math.min(end, wait - closing / acceleration)) : start
  return gap(peak) >= stationFenderBack - collarOffset
}

/** The port faces prograde. A burn to lower the far side below the current
 * periapsis takes a co-moving ship back towards the collar. Check only the
 * immediate departure, before any coast that could change the geometry. */
export function stationDeparture(
  flight: Pick<Flight, 'station' | 'ship' | 'time' | 'primary' | 'orbit'>,
  request: AutopilotRequest,
  first: QuoteLeg | undefined,
  level: number,
) {
  if (request.program !== 'altitude' || !first || first.time === null || first.deltaV <= 0)
    return null
  const { station, ship, time, primary, orbit } = flight
  if (!station || station.docked || station.selected || station.range > pilotRange) return null
  if (primary.body.radius + request.altitude >= orbit.periapsis) return null

  const dock = dockReading()
  readDock(ship, station.pose, dock)
  const burn = { ignition: 0, duration: 0, mainKg: 0 }
  scheduleBurn(ship, first.time, first.deltaV, engineExhaust(level), 1, burn)
  const wait = burn.ignition - time
  if (wait < 0 || wait > 2 * brisk.approach) return null
  const seconds = wait + burn.duration
  const drift = dock.drift * seconds
  const axial = Math.abs(dock.closing) * seconds
  // The quoted time is the thrust centroid. This is travel due to thrust by cutoff.
  const travel = first.deltaV * (burn.ignition + burn.duration - first.time)
  if (
    dock.gap < 0 ||
    dock.offset >= stationFenderRadius ||
    drift > stationFenderRadius ||
    axial > stagingRange
  ) {
    return meetsFender(dock, wait, burn.duration, travel)
      ? { id: station.id, blocked: false }
      : null
  }

  // Only stop a nearly co-moving ship well inside the lane at staging or closer.
  const blocked =
    dock.gap <= stagingRange &&
    dock.offset + drift < stationFenderRadius / 2 &&
    travel > dock.gap + axial
  return { id: station.id, blocked }
}

export interface DestinationGroup {
  readonly title: string
  readonly bodies: readonly GravitySource['body'][]
  /** Neighbours without any stable orbit, by name. */
  readonly tooSmall: readonly string[]
}

const isStar = (source: GravitySource | undefined) => source?.body.kind === 'star'

function terrainOf({ reliefBound = 0 }: Pick<Local, 'reliefBound'>) {
  return { height: () => 0, reliefBound: () => reliefBound }
}

/** Passing through, or too far out to stay. The transfer can still brake here. */
function passing(flight: Pick<Local, 'primary' | 'sources' | 'orbit'>) {
  const { primary, orbit } = flight
  return !isStar(primary) && strays(flight, primary, orbit.apoapsis)
}

/** Every body one hop away, nearest family first. */
export function destinations(flight: Local) {
  const { primary, sources } = flight
  const { body } = primary
  const host = sources.find((source) => source.body.id === body.parentId)
  const titles: Record<Hop, string> = {
    child: isStar(primary) ? 'Planets' : 'Moons of ' + body.name,
    parent: 'Planet',
    sibling: !host || isStar(host) ? 'Planets' : 'Moons of ' + host.body.name,
  }
  const groups: DestinationGroup[] = []
  if (passing(flight) && parkingRadius(primary, null) !== null)
    groups.push({ title: 'Here · enter orbit', bodies: [body], tooSmall: [] })
  else {
    const leg = moonReturn(sources, primary, flight.ship, flight.orbit, terrainOf(flight))
    if (leg) {
      const title = leg === 'approach' ? 'Here · review approach' : 'Here · after apoapsis'
      groups.push({ title, bodies: [body], tooSmall: [] })
    }
  }
  for (const hop of ['child', 'parent', 'sibling'] as const) {
    const near = sources.filter((s) => s.body.id !== body.id && hopBetween(primary, s) === hop)
    if (!near.length) continue
    const small = near.filter((source) => parkingRadius(source, null) === null)
    groups.push({
      title: titles[hop],
      bodies: near.filter((source) => !small.includes(source)).map((source) => source.body),
      tooSmall: small.map((source) => source.body.name),
    })
  }
  return groups
}

/** The neighbour to fly to now in order to end up at the target. */
export function firstHop({
  primary,
  target,
  sources,
}: Pick<Local, 'primary' | 'target' | 'sources'>) {
  if (!target || isStar(target) || target.body.id === primary.body.id) return null
  const parentOf = (source: GravitySource) =>
    sources.find((item) => item.body.id === source.body.parentId)
  // Up from the target until something next to the ship's primary turns up.
  for (let at: GravitySource | undefined = target; at; at = parentOf(at))
    if (at.body.id !== primary.body.id && hopBetween(primary, at)) return at
  const parent = parentOf(primary)
  return parent && hopBetween(primary, parent) ? parent : null
}

/** Circular orbits the autopilot accepts here, in whole km above the mean radius. */
export function altitudeRange(flight: Pick<Local, 'primary' | 'reliefBound'>): Range | null {
  const { primary } = flight
  const { radius } = primary.body
  const min = Math.ceil((floorRadius(primary.body, terrainOf(flight)) - radius) / 1000)
  const max = Math.floor((ceilingRadius(primary) - radius) / 1000)
  return max > min ? { min, max } : null
}

/** The next round number, so a suggestion reads like one. */
function tidy(value: number) {
  const unit = 10 ** Math.floor(Math.log10(value))
  return ([1, 1.5, 2, 3, 4, 5, 6, 8].find((n) => n * unit >= 0.999 * value) ?? 10) * unit
}

/** A circular orbit worth offering, in km. Changing altitude starts from a
 * height that differs from the one already flown. */
export function suggestAltitude(flight: Local, program: 'altitude' | 'ascend') {
  const range = altitudeRange(flight)
  if (!range) return NaN
  const { primary, orbit } = flight
  const { radius } = primary.body
  const parking = parkingRadius(primary, terrainOf(flight))
  let height = tidy(parking === null ? 2 * range.min : (parking - radius) / 1000)
  // A climb can only end above the ship.
  const above = (norm(flight.ship.position) - radius) / 1000
  if (program === 'ascend' && above > height) height = tidy(1.1 * above)
  const present = ((orbit.periapsis + (orbit.apoapsis ?? NaN)) / 2 - radius) / 1000
  if (program === 'altitude' && Math.abs(present - height) < 0.2 * height)
    height = tidy(2.5 * height)
  return Math.min(range.max, Math.max(range.min, height))
}

/** Why this end of the orbit is no use, or an empty string. A coast only has to
 * get there. A circular orbit has to last. */
export function apsisIssue(at: Apsis, program: 'circularize' | 'coast', flight: Local) {
  const { ship, primary, orbit } = flight
  const { body, soi } = primary
  const stay = program === 'circularize'
  if (at === 'apoapsis') {
    if (orbit.apoapsis === null) return 'No apoapsis on an escape path'
    if (orbit.apoapsis >= soi) return `Leaves ${body.name} before apoapsis`
    if (stay && orbit.apoapsis > ceilingRadius(primary)) return 'Apoapsis is too far out to stay'
  } else if (orbit.apoapsis === null && inner(ship.position, ship.velocity) >= 0)
    return 'Periapsis is behind you'
  const floor = (stay ? floorRadius : hazardRadius)(body, terrainOf(flight))
  if (orbit[at]! >= floor) return ''
  return (at === 'periapsis' ? 'Periapsis' : 'Apoapsis') + ' is below a safe height'
}

const solid = ['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava']

/** A short reason when a program obviously cannot help now, else empty. */
export function blocked(program: AutopilotProgramId, flight: Local): string {
  const { ship, primary, orbit, nodes, time } = flight
  const { body } = primary
  if (ship.landed) return 'On the ground'
  if (program !== 'coast' && !(ship.deltaV > 0)) return 'No Δv left'
  const open = () =>
    orbit.apoapsis === null ? escaping(primary, floorRadius(body, terrainOf(flight))) : ''
  const apses = (use: 'circularize' | 'coast') =>
    apsisIssue('apoapsis', use, flight) && apsisIssue('periapsis', use, flight)
  switch (program) {
    case 'transfer':
      return destinations(flight).some((group) => group.bodies.length)
        ? ''
        : 'Nothing to fly to from here'
    case 'circularize':
      return orbit.eccentricity < round ? 'Already circular' : apses(program)
    case 'coast':
      return orbit.eccentricity < round ? 'A circular orbit has no apsides' : apses(program)
    case 'altitude':
      if (!altitudeRange(flight)) return 'No stable orbit here'
      return open()
    case 'plane':
      return open()
    case 'plan':
      if (!nodes.length) return 'No burns planned'
      return nodes[0]!.time > time ? '' : 'The next burn is in the past'
    case 'descend':
    case 'ascend': {
      if (body.atmosphere) return 'Airless worlds only'
      // Zero means a body without any terrain of its own.
      if (!solid.includes(body.kind) || flight.reliefBound === 0) return 'No solid ground here'
      const parking = parkingRadius(primary, terrainOf(flight))
      if (parking === null) return 'No stable orbit here'
      if (orbit.apoapsis === null) return 'Enter orbit first'
      if (program === 'ascend')
        return orbit.periapsis >= floorRadius(body, terrainOf(flight)) ? 'Already in orbit' : ''
      const most = descentRadius(primary, parking) - body.radius
      return orbit.apoapsis - body.radius > most
        ? `Lower the orbit first · below ${count(most / 1000)} km`
        : ''
    }
  }
}

export function planes({ primary, sources }: Pick<Local, 'primary' | 'sources'>) {
  return sources
    .filter(({ body }) => body.parentId === primary.body.id && body.kind !== 'star' && body.orbit)
    .map(({ body }) => body)
}

/** Everything the pilot has picked, kept while switching between programs. */
export interface Choice {
  program: AutopilotProgramId | null
  destination: string | null
  circularize: Apsis
  coast: Apsis
  /** Null for the equator. */
  plane: string | null
  /** Kilometres, NaN while the field is empty. */
  altitude: number
  ascend: number
  /** Metres. */
  clearance: number
}

/** A fresh choice for this flight. Nothing is picked over a running program. */
export function initialChoice(flight: Local, engaged: boolean, destination?: string): Choice {
  const target = flight.target?.body.id
  const goal =
    destination ?? (target === flight.primary.body.id ? target : firstHop(flight)?.body.id)
  const near = destinations(flight).flatMap((group) => group.bodies)
  const apsis = (use: 'circularize' | 'coast'): Apsis =>
    apsisIssue('apoapsis', use, flight) ? 'periapsis' : 'apoapsis'
  // Hovering or falling, the climb comes first.
  const falling = flight.orbit.periapsis < flight.primary.body.radius
  const order = falling
    ? (['ascend', 'transfer', 'circularize', 'altitude', 'coast'] as const)
    : (['transfer', 'ascend', 'circularize', 'altitude', 'coast'] as const)
  return {
    program: engaged ? null : (order.find((program) => !blocked(program, flight)) ?? null),
    destination: near.find((body) => body.id === goal)?.id ?? null,
    circularize: apsis('circularize'),
    coast: apsis('coast'),
    plane: planes(flight).find((body) => body.id === target)?.id ?? null,
    altitude: suggestAltitude(flight, 'altitude'),
    ascend: suggestAltitude(flight, 'ascend'),
    clearance: 500,
  }
}

export const count = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format

export function span({ min, max }: Range, unit: string) {
  return Number.isFinite(max)
    ? `${count(min)} to ${count(max)} ${unit}`
    : `from ${count(min)} ${unit}`
}

const within = (value: number, { min, max }: Range) => value >= min && value <= max

/** The request to quote, or what is still missing. */
export function compose(
  choice: Choice,
  flight: Local,
): { readonly request: AutopilotRequest | null; readonly prompt: string } {
  const ask = (request: AutopilotRequest) => ({ request, prompt: '' })
  const missing = (prompt: string) => ({ request: null, prompt })
  const { program } = choice
  if (!program) return missing('Choose a program')
  const reason = blocked(program, flight)
  if (reason) return missing(reason)
  switch (program) {
    case 'transfer':
      return choice.destination === null
        ? missing('Choose a destination')
        : ask({ program, targetId: choice.destination })
    case 'circularize':
      return ask({ program, at: choice.circularize })
    case 'coast':
      return ask({ program, to: choice.coast })
    case 'plane':
      return ask({ program, targetId: choice.plane })
    case 'plan':
      return ask({ program })
    case 'descend':
      return within(choice.clearance, clearances)
        ? ask({ program, clearance: choice.clearance })
        : missing('Enter ' + span(clearances, 'm'))
    case 'altitude':
    case 'ascend': {
      const range = altitudeRange(flight)!
      return within(choice[program], range)
        ? ask({ program, altitude: choice[program] * 1000 })
        : missing('Enter ' + span(range, 'km'))
    }
  }
}

/** Requests are small flat records, so compare every field. */
export function sameRequest(a: AutopilotRequest | null, b: AutopilotRequest | null) {
  if (!a || !b) return a === b
  const left = Object.entries(a)
  const right = new Map(Object.entries(b))
  return left.length === right.size && left.every(([key, value]) => right.get(key) === value)
}

/** The program's own title, without loading the planners into this dialog. */
export function titleOf(request: AutopilotRequest, sources: Local['sources']) {
  const name = (id: string) => sources.find(({ body }) => body.id === id)?.body.name ?? id
  switch (request.program) {
    case 'transfer':
      return 'Fly to ' + name(request.targetId)
    case 'circularize':
      return 'Circularize at ' + request.at
    case 'coast':
      return 'Coast to ' + request.to
    case 'altitude':
      return `Change orbit to ${count(request.altitude / 1000)} km`
    case 'plane':
      return request.targetId === null
        ? 'Match the equator'
        : 'Match the plane of ' + name(request.targetId)
    case 'plan':
      return 'Fly the burn plan'
    case 'descend':
      return `Hover at ${count(request.clearance)} m`
    case 'ascend':
      return `Climb to ${count(request.altitude / 1000)} km`
  }
}

/** One line under the program's name while it is available. */
export function describe(program: AutopilotProgramId, { nodes, time }: Local) {
  switch (program) {
    case 'transfer':
      return 'Depart, correct and brake into orbit'
    case 'circularize':
      return 'Round out the orbit at one end'
    case 'altitude':
      return 'Move to another circular orbit'
    case 'plane':
      return 'Tilt the orbit onto another plane'
    case 'coast':
      return 'Warp to one end of the orbit'
    case 'plan': {
      const burns = nodes.length + (nodes.length === 1 ? ' burn' : ' burns')
      return `${burns} · Δv ${speed(cost(nodes))} · first in ${duration(nodes[0]!.time - time)}`
    }
    case 'descend':
      return 'Brake to a hover above the ground'
    case 'ascend':
      return 'Return to a circular orbit'
  }
}

/** Whole metres per second. The last digits of a small trim still matter. */
export function speed(value: number) {
  if (!Number.isFinite(value)) return '—'
  return (value > 0 && value < 10 ? value.toFixed(1) : count(value)) + ' m/s'
}

/** Real minutes at the default coast limit, including the slowdown at each
 * event and the turn and burn at 1×. A hover or a climb needs live steering. */
export function timeToFly(
  flight: Pick<Local, 'ship' | 'time'>,
  program: AutopilotProgramId,
  quote: AutopilotQuote,
  level: number,
) {
  if (program === 'descend' || program === 'ascend' || quote.captureRisk) return ''
  const ship = { ...flight.ship }
  const exhaust = engineExhaust(level)
  const notice = program === 'transfer' ? approach : brisk.approach
  const burn = { ignition: 0, duration: 0, mainKg: 0 }
  let at = flight.time
  let seconds = 0
  let corrections = false
  let longCoast = false
  for (const { time, deltaV, label } of quote.legs) {
    if (time === null) {
      // Steering reserve and trim allowance are not extra course changes.
      if (label === 'Corrections') corrections = true
      continue
    }
    if (!Number.isFinite(time) || time <= at) return ''
    if (program === 'coast') {
      seconds = (time - at) / 100_000 + 11
      break
    }
    if (!(deltaV > 0 && Number.isFinite(deltaV))) return ''
    scheduleBurn(ship, time, deltaV, exhaust, 1, burn)
    if (burn.ignition < at || burn.mainKg > ship.fuel) return ''
    ship.fuel -= burn.mainKg
    const wait = burn.ignition - at
    // As in towards(), nearby burns are handed over immediately at 1×.
    if (wait > 2 * notice) {
      const coast = (wait - notice) / 100_000
      if (coast > 10) longCoast = true
      seconds += coast + 11 + notice
    } else seconds += wait
    seconds += burn.duration
    at = burn.ignition + burn.duration
  }
  if (!(seconds > 0 && Number.isFinite(seconds))) return ''
  const low = Math.floor(seconds / 60)
  const high = Math.ceil(seconds / 60) + (corrections ? 5 : 0)
  if (low === 0 && high === 1) return 'Under 1 min'
  const range = low === high ? count(low) : `${count(low)}–${count(high)}`
  return range + (program === 'transfer' && longCoast ? ' min without Fast' : ' min')
}

/** Two units from seconds to years, kept on one line by no-break spaces. */
export function duration(seconds: number) {
  if (!Number.isFinite(seconds)) return '—'
  const t = Math.round(Math.max(0, seconds))
  const days = t / 86_400
  if (days >= 730) return (days / 365.25).toFixed(1) + '\u00a0yr'
  if (days >= 100) return Math.round(days) + '\u00a0d'
  if (t < 60) return t + '\u00a0s'
  const [size, large, small] =
    t < 3600
      ? ([60, 'min', 's'] as const)
      : t < 86_400
        ? ([3600, 'h', 'min'] as const)
        : ([86_400, 'd', 'h'] as const)
  const rest = Math.floor((t % size) / (size / (size === 86_400 ? 24 : 60)))
  return [Math.floor(t / size), large, String(rest).padStart(2, '0'), small].join('\u00a0')
}

export const searching: Record<AutopilotProgramId, string> = {
  transfer: 'Searching departure windows…',
  circularize: 'Working out the burn…',
  altitude: 'Working out the burns…',
  plane: 'Working out the burn…',
  coast: 'Timing the coast…',
  plan: 'Checking your burns…',
  descend: 'Working out the descent…',
  ascend: 'Working out the climb…',
}

const phases: Record<AutopilotDisplay['phase'], string> = {
  idle: 'Standing by',
  planning: 'Planning the next leg',
  coasting: 'Coasting',
  burning: 'Burning',
  steering: 'Steering',
}

/** What the running program is doing. The guidance knows when a burn is lit. */
export function progress(display: AutopilotDisplay, time: number, burn?: BurnStatus | null) {
  const { phase, label, until } = display
  const aligning = phase === 'burning' && burn?.phase !== 'burning'
  const left = until !== null && until > time ? duration(until - time) : ''
  // A narrow status wraps between legs, never inside "for 9 d 01 h".
  const wait = aligning
    ? 'ignition in\u00a0' + left
    : phase === 'burning'
      ? left + '\u00a0left'
      : 'for\u00a0' + left
  return [aligning ? 'Aligning' : phases[phase], label, left && wait].filter(Boolean).join(' · ')
}

/** The pilot's own burns. Any other running program lists its next burn there. */
export function ownBurns(nodes: Local['nodes'], autopilot: AutopilotDisplay | undefined) {
  return autopilot?.engaged && autopilot.request?.program !== 'plan' ? [] : nodes
}
