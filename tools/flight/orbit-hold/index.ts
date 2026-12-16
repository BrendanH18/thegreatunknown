import type {
  Flight,
  Journal,
  OrbitStepper,
  Pilot,
  Session,
  Ship,
  Vec3,
} from '../../../src/core/contracts'
import type { Passage } from '../../../src/flight/journey'
import type { Ticks } from '../../../src/flight/ticks'

type Coordinates = Pick<Readonly<Vec3>, 'x' | 'y' | 'z'>

interface Source {
  readonly passage: Passage
  readonly ship: Ship
  readonly pilot: Pilot
  readonly sim: OrbitStepper
  readonly ticks: Ticks
  readonly journal: Journal
  readonly read: () => Session
  readonly live: () => boolean
  readonly lifetime: AbortSignal
}

const owners = new WeakMap<HTMLCanvasElement, Source>()
const vec = (v: Coordinates) => Object.freeze([v.x, v.y, v.z] as const)
const sameVector = (a: Coordinates, b: Coordinates) => a.x === b.x && a.y === b.y && a.z === b.z
const equal = (a: Flight['ship'], b: Flight['ship']) =>
  a.frameId === b.frameId &&
  a.fuel === b.fuel &&
  a.dryMass === b.dryMass &&
  a.heat === b.heat &&
  a.integrity === b.integrity &&
  a.deltaV === b.deltaV &&
  a.hold === b.hold &&
  a.landed === b.landed &&
  sameVector(a.position, b.position) &&
  sameVector(a.velocity, b.velocity) &&
  sameVector(a.angularVelocity, b.angularVelocity) &&
  sameVector(a.attitude, b.attitude) &&
  a.attitude.w === b.attitude.w

// Every play owns a fresh canvas and event lifetime, including replacements in Sol.
export function bind(canvas: HTMLCanvasElement, source: Source) {
  if (
    owners.has(canvas) ||
    source.lifetime.aborted ||
    source.ship !== source.ticks.ship ||
    source.ship !== source.passage.ship ||
    source.sim.presentation === source.sim
  )
    return
  const owner = Object.freeze(source)
  owners.set(canvas, owner)
  owner.lifetime.addEventListener(
    'abort',
    () => {
      if (owners.get(canvas) === owner) owners.delete(canvas)
    },
    { once: true },
  )
}

function inspect(canvas: HTMLCanvasElement, owner: Source, frame: Session) {
  const { ticks, ship, passage, journal, sim } = owner
  const session = owner.read()
  const seen = frame.flight
  if (
    owners.get(canvas) !== owner ||
    owner.lifetime.aborted ||
    !owner.live() ||
    !canvas.isConnected ||
    canvas !== document.getElementById('space') ||
    canvas.inert ||
    canvas.hidden ||
    canvas.style.visibility !== 'visible' ||
    document.hidden ||
    document.querySelector('dialog[open]') ||
    session.flight !== seen ||
    frame.panel !== 'flight' ||
    session.panel !== 'flight' ||
    session.journal !== journal ||
    frame.scanProgress !== 0 ||
    session.scanProgress !== 0 ||
    frame.journal !== journal ||
    journal.mode !== 'sol' ||
    journal.seed !== 1 ||
    passage.record ||
    passage.departure ||
    passage.serviceNotice ||
    passage.voyage.authority.mode !== 'sol' ||
    passage.voyage.authority.seed !== journal.seed ||
    !Number.isSafeInteger(passage.generation) ||
    passage.generation < 1 ||
    ticks.ship !== ship ||
    ship !== passage.ship ||
    ship.frameId !== 'earth' ||
    ship.landed ||
    ticks.destroyed ||
    ticks.contact ||
    ticks.planning.display.guidance ||
    ticks.nav.nodes.length ||
    !ticks.nav.paused ||
    !seen.paused ||
    ticks.nav.rails ||
    seen.rails ||
    seen.warp !== 1 ||
    ticks.nav.warp !== 1 ||
    seen.controls !== ticks.nav.controls ||
    Object.values(seen.controls).some((n) => n !== 0) ||
    seen.ship === ship ||
    !equal(ship, seen.ship) ||
    ticks.stats().ticks <= 0
  )
    return
  const now = ticks.current()
  const heat = ticks.entry.read()
  const { lastFuelKg, lastPoweredSeconds, engineLevel } = owner.pilot.stats()
  if (
    typeof lastFuelKg !== 'number' ||
    lastFuelKg < 0 ||
    typeof lastPoweredSeconds !== 'number' ||
    lastPoweredSeconds < 0 ||
    lastPoweredSeconds > ticks.stats().accepted ||
    engineLevel !== journal.upgrades.engine
  )
    return
  if (
    now.ship !== ship ||
    now === seen ||
    now.time !== seen.time ||
    now.time <= passage.time ||
    !now.paused ||
    now.sources !== sim.sources ||
    seen.sources !== sim.presentation.sources ||
    now.primary.frame !== sim.frame('earth') ||
    seen.primary.frame !== sim.presentation.frame('earth') ||
    seen.primary.frame === now.primary.frame ||
    now.primary.body.id !== 'earth' ||
    seen.primary.body.id !== 'earth' ||
    !sameVector(now.primary.frame.position, seen.primary.frame.position) ||
    !sameVector(now.primary.frame.velocity, seen.primary.frame.velocity) ||
    now.altitude !== seen.altitude ||
    now.density !== 0 ||
    seen.density !== 0 ||
    ship.integrity !== heat.integrity ||
    ship.heat !== heat.heat ||
    ship.dryMass !== 5976 + heat.shieldKg
  )
    return
  const vector = Object.freeze({
    position: vec(ship.position),
    velocity: vec(ship.velocity),
    rotation: vec(ship.angularVelocity),
    attitude: Object.freeze([...vec(ship.attitude), ship.attitude.w] as const),
  })
  const values = {
    tick: ticks.stats().ticks,
    generation: passage.generation,
    epoch: passage.time,
    seconds: now.time,
    accepted: ticks.stats().accepted,
    lastFuelKg,
    lastPoweredSeconds,
    engineLevel,
    altitude: now.altitude,
    fuel: ship.fuel,
    dryMass: ship.dryMass,
    deltaV: ship.deltaV,
    heat: ship.heat,
    integrity: ship.integrity,
    temperature: heat.temperatureK,
    shield: heat.shieldKg,
    damage: heat.damage,
  }
  if (
    values.accepted <= 0 ||
    values.accepted > 1 / 60 ||
    values.fuel <= 0 ||
    values.shield < 0 ||
    !Number.isSafeInteger(values.tick) ||
    !Object.values(values).every(Number.isFinite) ||
    !Object.values(vector).flat().every(Number.isFinite)
  )
    return
  return Object.freeze({ ...values, ...vector, body: ship.frameId, hold: ship.hold })
}

type Reading = ReturnType<typeof inspect>
type Listener = (take: () => Reading) => void
let visitor: Readonly<{ notify: Listener }> | undefined
let inside = false

// A diagnostic may retain the values. It never receives the play, canvas,
// mutable session, solver, navigation or any command.
export function listen(callback: Listener) {
  if (visitor) throw new Error('One observer per private document')
  const registration = Object.freeze({ notify: callback })
  visitor = registration
  return () => {
    if (visitor === registration) visitor = undefined
  }
}

// Don't let a retained closure keep a retired canvas or physics tree alive.
function visitOnce(visit: Listener, confirm: () => Reading) {
  let available: (() => Reading) | undefined = confirm
  function take() {
    const read = available
    available = undefined
    return read?.()
  }
  try {
    visit(take)
  } finally {
    available = undefined
  }
}

export function submitted(canvas: HTMLCanvasElement, frame: Session, current: () => boolean) {
  const owner = owners.get(canvas)
  const visit = visitor
  if (!visit || !owner || inside || !current()) return
  const stamp = inspect(canvas, owner, frame)
  if (!stamp) return
  inside = true
  try {
    visitOnce(visit.notify, () => {
      if (visit !== visitor || !current()) return
      const confirmed = inspect(canvas, owner, frame)
      if (
        confirmed &&
        JSON.stringify(confirmed) === JSON.stringify(stamp) &&
        visitor === visit &&
        current()
      )
        return confirmed
    })
  } finally {
    inside = false
  }
}
