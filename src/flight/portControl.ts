import type {
  DockPilot,
  Meeting,
  Journal,
  PlanMeeting,
  Port,
  PortCommand,
  PortDisplay,
  Ship,
  ShipLog,
  StarSystem,
  StationView,
} from '../core/contracts'
import { label } from '../core/labels'
import {
  dockingFuel,
  dockReading,
  emptyShipLog,
  finishes,
  payloads,
  pilotRange,
  portPose,
  stationRange,
} from '../core/ports'
import { dockFlightProblem, makePort, readDock, seatShip, verifyBerth } from '../physics/ports'
import { portGuard } from './portGuard'
import { copyTranslation, type Navigation, zeroControls } from './telemetry'

export interface PortTools {
  createDockPilot(): DockPilot
  planMeeting: PlanMeeting
}

type Live<T> = { -readonly [K in keyof T]: T[K] }
const idle = zeroControls()
const neutral = { forward: 0, right: 0, up: 0 }
const axis = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(-1, n)) : 0)

function same(a: Readonly<Meeting>, b: Readonly<Meeting>) {
  return (
    a.departure === b.departure &&
    a.arrival === b.arrival &&
    a.fuel === b.fuel &&
    a.tow?.supply === b.tow?.supply &&
    a.tow?.required === b.tow?.required &&
    a.tow?.available === b.tow?.available &&
    a.deltaV === b.deltaV &&
    a.periapsis === b.periapsis &&
    a.position.x === b.position.x &&
    a.position.y === b.position.y &&
    a.position.z === b.position.z &&
    a.velocity.x === b.velocity.x &&
    a.velocity.y === b.velocity.y &&
    a.velocity.z === b.velocity.z
  )
}

function validCharge({ fuel, tow }: Meeting, aboard: number) {
  if (!tow) return fuel > 0 && fuel < aboard
  return (
    fuel === 0 && tow.required > tow.available && tow.supply >= 0 && aboard + tow.supply <= 18_000
  )
}

// A guard step often starts at the last committed endpoint. Keep one
// private pose per sampler. Only the station orbit depends solely on the
// port and clock. The ship can move or change controls at that same time.
function stationPose() {
  const pose = portPose()
  let previous: Port | undefined
  let epoch = NaN
  function sample(port: Port, time: number) {
    if (previous === port && Object.is(epoch, time)) return
    port.sample(time, pose)
    previous = port
    epoch = time
  }
  return { pose, sample }
}

/** A moving port has one committed pose. Each presentation sampler
 * receives its own scratch pose at the interpolated flight clock. */
export function createPortControl(
  system: StarSystem,
  ship: Ship,
  nav: Navigation,
  epoch: number,
  initial: ShipLog = emptyShipLog(),
  journal?: Pick<Journal, 'visited'>,
) {
  let log = initial
  if (log.berth) verifyBerth(system, ship, epoch, log)
  let open = !!log.berth
  let tools: PortTools | undefined
  let pilot: DockPilot | undefined
  let clock = epoch
  const ports = new Map<string, Port | null>()
  const { pose, sample } = stationPose()
  const reading = dockReading()
  const input = { ...neutral }
  // A tap can end before the next step reads it. Fly it for that one step.
  const tap = { ...neutral }
  const fender = portGuard()
  let guarding = false
  let rebounds = 0
  let holdNoticeUntil = -Infinity
  let disposed = false
  const d: Live<PortDisplay> = {
    port: null,
    reading: null,
    mode: 'manual',
    align: false,
    canPilot: false,
    canSupply: false,
    canTransfer: false,
    canService: false,
    canDepart: false,
    berth: !!log.berth,
    outfit: log.outfit,
    calls: log.calls,
    pace: 1,
    fuel: ship.fuel,
    quote: null,
    message: log.berth ? 'Berth restored · service and fittings available' : '',
  }

  function localPort(id: string) {
    if (!ports.has(id)) ports.set(id, makePort(system, id))
    return ports.get(id) ?? null
  }

  function sampler() {
    const station = stationPose()
    const view: Live<StationView> = {
      id: 'earth',
      pose: station.pose,
      range: 0,
      selected: false,
      docked: false,
      ready: false,
    }
    return (bodyId: string, position: Readonly<Ship['position']>, time: number) => {
      const port = localPort(bodyId)
      if (
        !port ||
        Math.abs(Math.hypot(position.x, position.y, position.z) - port.radius) > stationRange
      )
        return null
      station.sample(port, time)
      const p = station.pose.position
      const range = Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z)
      if (range > stationRange) return null
      view.id = port.bodyId
      view.range = range
      view.selected = open && range <= pilotRange
      view.docked = !!log.berth
      view.ready = view.selected && !view.docked && reading.ready
      return view
    }
  }

  function reset() {
    holdNoticeUntil = -Infinity
    release()
    Object.assign(nav.controls, idle)
    pilot?.reset()
    d.mode = 'manual'
    d.align = false
    d.pace = 1
    d.quote = null
    if (!ship.landed) ship.hold = 'damp'
  }

  function update(time: number) {
    clock = time
    const port = localPort(ship.frameId)
    d.port = port
    d.fuel = ship.fuel
    d.berth = !!log.berth
    d.canService = d.canDepart = d.berth
    d.calls = log.calls
    d.outfit = log.outfit
    if (port) {
      sample(port, time)
      readDock(ship, pose, reading)
    }
    d.reading = port ? reading : null
    d.canPilot =
      !!port && !d.berth && reading.range <= pilotRange && !ship.landed && ship.integrity > 0
    d.canSupply = d.canPilot && ship.fuel === 0 && !d.quote && !dockFlightProblem(ship, reading)
    d.canTransfer =
      !!port && reading.range > pilotRange && !d.berth && !ship.landed && ship.integrity > 0
  }
  if (open) update(clock)

  function select(toolsForFlight: PortTools, time: number) {
    tools = toolsForFlight
    pilot ??= tools.createDockPilot()
    if (open) return
    open = true
    reset()
    nav.warp = 1
    nav.rails = false
    update(time)
    d.message = !d.port
      ? 'No station here · visit Earth, the Moon, Mars, Jupiter or Saturn in Sol'
      : d.canPilot
        ? 'Choose guided approach or fly the last kilometre by hand'
        : 'Get a transfer quote. Low fuel? Check for an emergency tow.'
  }

  function close() {
    if (!open || log.berth) return
    reset()
    open = false
    d.message = ''
  }
  function release() {
    Object.assign(input, neutral)
    Object.assign(tap, neutral)
  }

  function latch() {
    if (journal && !journal.visited.includes(ship.frameId))
      return 'Visit log full · cannot record another station'
    const next = log.calls.slice()
    const id = d.port!.bodyId
    const index = next.findIndex((c) => c.bodyId === id)
    const prior = next[index]
    const count = (prior?.count ?? 0) + 1
    if (!Number.isSafeInteger(count)) return 'Visit log full'
    next[index < 0 ? next.length : index] = {
      bodyId: id,
      first: prior?.first ?? clock,
      last: clock,
      count,
    }
    log = { ...log, calls: next, berth: { bodyId: id, time: clock } }
    reset()
    seatShip(ship, pose)
    return 'Docked at ' + d.port!.name
  }

  function handle(
    c: PortCommand,
    level: number,
    apply: (arrival?: number, service?: boolean) => void,
  ) {
    const port = d.port
    if (c.type === 'close') {
      close()
      return
    }
    if (!port) return
    if (d.quote) {
      const quote = d.quote
      if (c.type === 'cancel') {
        d.quote = null
        d.message = quote.tow ? 'Tow cancelled' : 'Transfer cancelled'
      } else if (c.type === (quote.tow ? 'confirmTow' : 'confirm')) {
        d.quote = null
        const next = tools?.planMeeting(system, port, ship, clock, level)
        if (
          !d.canTransfer ||
          !next?.ok ||
          !same(quote, next.trip) ||
          !validCharge(next.trip, ship.fuel) ||
          !Number.isFinite(next.trip.arrival) ||
          next.trip.arrival <= clock
        ) {
          d.message = 'Transfer changed · request another quote'
          return
        }
        reset()
        ship.fuel += next.trip.tow ? next.trip.tow.supply : -next.trip.fuel
        copyTranslation(ship, next.trip)
        clock = next.trip.arrival
        apply(clock)
        d.mode = 'brake'
        d.align = true
        d.message = quote.tow
          ? 'Tow complete · holding for approach'
          : 'Transfer complete · holding for approach'
      }
      return
    }
    if (log.berth) {
      if (c.type === 'depart') {
        reset()
        log = { ...log, berth: null }
        // The station releases the clamp with a small outward spring impulse.
        ship.velocity.x += 0.55 * pose.out.x
        ship.velocity.y += 0.55 * pose.out.y
        ship.velocity.z += 0.55 * pose.out.z
        holdNoticeUntil = clock + 4
        d.message = 'Released · 0.55 m/s out. Move clear before a retrograde burn.'
        apply()
      } else if (
        c.type === 'fit' &&
        finishes.includes(c.outfit.finish) &&
        payloads.includes(c.outfit.payload)
      ) {
        log = { ...log, outfit: { finish: c.outfit.finish, payload: c.outfit.payload } }
        d.message = `Fitted · ${label(log.outfit.finish)} · ${label(log.outfit.payload)}`
      } else if (c.type === 'service') {
        apply(undefined, true)
        d.message = 'Service complete · full tank, hull and shield'
      }
      return
    }
    if (c.type === 'quote' && d.canTransfer && tools) {
      const result = tools.planMeeting(system, port, ship, clock, level)
      if (result.ok) {
        d.quote = structuredClone(result.trip)
        const tow = result.trip.tow
        d.message = tow
          ? `Flight held · Transfer and approach need ${Math.ceil(tow.required)} m/s. Your ship has ${Math.floor(tow.available)} m/s.`
          : 'Flight held · confirm the two burns and coast'
      } else d.message = result.message
      return
    }
    if (!d.canPilot) return
    switch (c.type) {
      case 'supply':
        if (!d.canSupply || !Number.isInteger(level) || level < 0 || level > 3) return
        // Discard any jet pulse queued while dry. Keep the current flight and guidance.
        release()
        ship.fuel = dockingFuel
        apply()
        holdNoticeUntil = clock + 3
        d.message = `Station supplied ${dockingFuel} kg · Dock for full service.`
        break
      case 'mode':
        release()
        pilot?.reset()
        holdNoticeUntil = -Infinity
        d.mode = c.mode
        if (c.mode === 'approach') d.align = true
        d.message = ''
        break
      case 'align':
        if (d.mode !== 'approach') d.align = !d.align
        break
      case 'move':
        if (d.mode === 'manual') {
          input.forward = axis(c.forward)
          input.right = axis(c.right)
          input.up = axis(c.up)
          tap.forward = input.forward || tap.forward
          tap.right = input.right || tap.right
          tap.up = input.up || tap.up
        }
        break
      case 'pace':
        d.pace = d.pace === 1 ? 4 : d.pace === 4 ? 16 : 1
        break
      case 'capture':
        if (!reading.ready) {
          holdNoticeUntil = clock + 3
          d.message = reading.warning
        } else {
          d.message = latch()
          apply()
        }
        break
    }
  }

  function command(
    c: PortCommand,
    level: number,
    apply: (arrival?: number, service?: boolean) => void,
  ) {
    if (disposed || !open || nav.paused || !tools) return
    update(clock)
    handle(c, level, apply)
    if (open) update(clock)
  }

  function prepare(time: number) {
    guarding = false
    if (log.berth) return null
    if (!open) return null
    update(time)
    if (!d.port) return null
    fender.remember(reading)
    guarding = true
    if (!d.canPilot || !pilot) return null
    tap.forward ||= input.forward
    tap.right ||= input.right
    tap.up ||= input.up
    const plan = pilot.plan(ship, pose, reading, d.mode, tap, d.align)
    Object.assign(tap, neutral)
    Object.assign(nav.controls, plan.controls)
    ship.hold = plan.aim ? 'target' : 'damp'
    if (plan.message && (time >= holdNoticeUntil || reading.ready || !ship.fuel))
      d.message = plan.message
    if ((reading.ready && d.mode === 'approach') || plan.clear) d.pace = 1
    return plan.aim
  }
  // Normal free flight can cross the hull without opening the
  // instruments. Test only short powered or coasting steps here.
  function guard(time: number) {
    if (open || log.berth) return
    const port = localPort(ship.frameId)
    if (
      !port ||
      Math.abs(Math.hypot(ship.position.x, ship.position.y, ship.position.z) - port.radius) >
        stationRange
    )
      return
    sample(port, time)
    readDock(ship, pose, reading)
    if (reading.range > stationRange) return
    fender.remember(reading)
    d.port = port
    guarding = true
  }
  function after(time: number) {
    if (!open && !guarding) return false
    const previous = d.port
    const near = d.canPilot
    update(time)
    const contact = guarding && previous === d.port && fender.protect(ship, pose, reading)
    if (contact) {
      if (open) reset()
      d.rebounds = ++rebounds
      holdNoticeUntil = time + 5
      d.message = 'Safety fender · clear the port and approach again'
      update(time)
    }
    if (open && near && !d.canPilot) {
      reset()
      d.message = 'Out of docking range'
    }
    guarding = false
    return contact
  }
  function carry(time: number) {
    if (!log.berth || !d.port) throw new Error('Lost station')
    sample(d.port, time)
    seatShip(ship, pose)
    update(time)
  }
  return {
    select,
    close,
    command,
    release,
    prepare,
    guard,
    after,
    carry,
    sampler,
    get active() {
      return open
    },
    get attached() {
      return !!log.berth
    },
    get frozen() {
      return !!d.quote
    },
    get display(): PortDisplay {
      return d
    },
    get pace() {
      return open && d.canPilot && !d.quote ? d.pace : 1
    },
    get log() {
      return log
    },
    stats: () => ({
      port: d.port?.name ?? '',
      portMode: open ? d.mode : 'closed',
      berth: d.berth,
      portCalls: log.calls.length,
      stationGap: open ? reading.gap : 0,
      fenderContacts: rebounds,
      ...pilot?.stats(),
    }),
    dispose() {
      disposed = true
      pilot?.dispose()
      ports.clear()
    },
  }
}
