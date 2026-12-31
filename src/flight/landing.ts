import type {
  AutopilotRequest,
  Body,
  Coordinates,
  GravitySource,
  LandingCommand,
  LandingDisplay,
  LandingMap,
  LandingGear,
  LandingMode,
  LandingReading,
  LandingSite,
  Ship,
  Vec3,
} from '../core/contracts'
import { relativePosition } from '../core/frames'
import { approachDriftLimit, driftRequired, surfaceReminder } from '../core/landing'
import { sampleReport } from '../game/fieldSites'
import { createLandingGear } from '../physics/landingGear'
import { hasFlightGround } from '../planet/flightGround'
import { createLandingMap, shipSite } from '../planet/landingMap'
import { thrust } from '../ship/burn'
import { createLandingPilot, descentRequired } from '../ship/landingPilot'
import { checkingDescent, type createAutopilot, type DescentCheck } from './autopilot'
import { createExpedition, type FieldOptions } from './expedition'
import type { createPlanning } from './planning'
import { createSiteSurvey, inspectApproach } from './practiceWorlds'
import { type Navigation, type Terrain, translation, zeroControls } from './telemetry'

type Mutable<T> = { -readonly [P in keyof T]: T[P] }
const deg = Math.PI / 180
const stopped = zeroControls()
const terrainWarning = 'Terrain data unavailable · reopen to retry'
const manualNotice = 'Manual control'
const limit = (v: number, max: number) => Math.min(max, Math.max(-max, v))

export interface LandingOptions extends FieldOptions {
  map?: LandingMap
  gear?: LandingGear
  practice?: boolean
}

/** A mark is a bearing on a rotating globe. It never moves the vehicle. */
function bearing(d: Mutable<LandingDisplay>, body: Body) {
  if (!d.target) return
  const a = d.reading.latitude * deg
  const b = d.target.latitude * deg
  const delta = (d.target.longitude - d.reading.longitude) * deg
  const x = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(delta)
  const y = Math.sin(delta) * Math.cos(b)
  const z = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(delta)
  d.bearing = (Math.atan2(y, x) / deg + 360) % 360
  d.distance = Math.atan2(Math.hypot(x, y), z) * body.radius
}

function valid(site: Coordinates) {
  return (
    Number.isFinite(site.latitude) &&
    Math.abs(site.latitude) <= 90 &&
    Number.isFinite(site.longitude) &&
    Math.abs(site.longitude) <= 180
  )
}

/** Widen the night view's rings with height. The margins stop a hover
 * near a limit from switching the scale back and forth. */
export function ringSpacing(gap: number, last: number) {
  if (gap < (last === 5 ? 150 : 120)) return 5
  return gap < (last === 100 ? 600 : 750) ? 25 : 100
}

/** Holds and contact are separate. A pilot may touch down with the panel closed. */
export function createLanding(
  ship: Ship,
  nav: Navigation,
  surface: Terrain,
  sources: readonly GravitySource[],
  source: (id: string) => GravitySource,
  epoch: number,
  options: LandingOptions,
  planning: ReturnType<typeof createPlanning>,
  computer: ReturnType<typeof createAutopilot> | null,
) {
  const map = options.map ?? createLandingMap(surface)
  const survey = createSiteSurvey(map)
  const seed = options.seed ?? 1
  const field = createExpedition(surface, map, options)
  const gear = options.gear ?? createLandingGear(ship, surface)
  const pilot = createLandingPilot(sources)
  let body = source(ship.frameId).body
  let time = epoch
  let visible = !!options.practice || ship.landed
  let prepared = ''
  let preparation = 0
  let disposed = false
  let launching = false
  /** Every mode and Cut that the pilot chose. */
  let orders = 0
  let warnedOffline = false
  let descending = false
  let pending: DescentCheck | null = null
  let cancelledUntil = 0
  let requestedPace = 1
  let manual = 0
  let holdingPowerReading = false
  let canTrim = false
  let engine = 0
  let info = ''
  // A completed or interrupted manoeuvre can leave the deck idle for
  // much longer than a refused command during an ongoing assist.
  let lastStop: { message: string; failed: boolean } | null = null
  let refusal = ''
  let refusalUntil = 0
  let refusalRequest: AutopilotRequest | null = null
  let failure = ''
  let aim: Readonly<Vec3> | null = null
  let display: Mutable<LandingDisplay> | null = null
  let night = false
  let spacing = 5
  const sun = translation().position

  function read() {
    if (prepared !== body.id) {
      const requested = body.id
      const attempt = ++preparation
      prepared = requested
      void map.prepare(body).catch(() => {
        if (!disposed && attempt === preparation && body.id === requested) info = terrainWarning
      })
    }
    const ground = map.read(body, ship, time)
    if (!display)
      display = {
        active: visible,
        sampleReport: (sample) => {
          const world = sources.find((s) => s.body.id === sample.bodyId)
          return world && sampleReport(seed, world.body, sample)
        },
        reading: ground,
        mode: 'manual',
        vertical: 0,
        east: 0,
        north: 0,
        message: '',
        phase: gear.phase,
        settling: false,
        throttle: 0,
        hover: 0,
        fuel: 0,
        pace: 1,
        target: null,
        bearing: 0,
        distance: 0,
        canFly: false,
      }
    display.reading = ground
    return display
  }
  // The view needs ground in darkness. Reach a little past the terminator,
  // where the Sun is too low to show the relief.
  function rings({ up, gap }: LandingReading) {
    if (!(gap < 2000) || !(body.id === 'earth' || hasFlightGround(body))) return 0
    relativePosition(sources[0]!.frame, source(body.id).frame, sun)
    const { x, y, z } = sun
    if (up.x * x + up.y * y + up.z * z > 0.03 * Math.hypot(x, y, z)) return 0
    return (spacing = ringSpacing(gap, spacing))
  }
  function controlled() {
    return display && (display.mode !== 'manual' || manual > 0)
  }
  function pace() {
    // Keep the selection, but never run multiple planning slices per frame.
    if (pending || (descending && computer?.display.phase === 'planning')) return 1
    return requestedPace
  }
  function cancelApproachCheck() {
    if (!pending) return false
    pending = null
    cancelledUntil = performance.now() + 5000
    return true
  }
  function cancellationNotice() {
    if (!cancelledUntil || performance.now() >= cancelledUntil) return ''
    return manual > 0 ? 'Approach check cancelled · throttle set' : 'Approach check cancelled'
  }
  function hovering() {
    return (
      display?.mode === 'rate' &&
      display.vertical === 0 &&
      display.east === 0 &&
      display.north === 0
    )
  }
  function resetNotices() {
    pending = null
    cancelledUntil = 0
    info = ''
    lastStop = null
    refusal = ''
  }
  function setMode(mode: LandingMode, orbitalDescent = false) {
    resetNotices()
    holdingPowerReading = false
    const d = read()
    if (descending && !orbitalDescent) computer?.disengage('')
    descending = orbitalDescent
    launching = false
    pilot.reset()
    aim = null
    d.mode = mode
    d.vertical = d.east = d.north = 0
    requestedPace = 1
    manual = 0
    canTrim = false
    nav.warp = 1
    nav.rails = false
    if (!descending) ship.hold = 'manual'
  }
  function choose(mode: LandingMode, orbitalDescent = false) {
    orders++
    setMode(mode, orbitalDescent)
  }
  function refuse(reason: string) {
    // Keep the reason through normal pilot updates, even at accelerated pace.
    const active = computer?.display
    if (reason === descentRequired && active?.request?.program === 'descend') {
      refusal = `${active.title} active · try Approach at hover`
      refusalRequest = active.request
    } else {
      refusal = reason
      refusalRequest = null
    }
    refusalUntil = performance.now() + 5000
  }
  function clearStaleNotice() {
    // Guidance can start while the deck is closed, even on a coast.
    // Retire the old acknowledgement without clearing safety warnings.
    if (!lastStop && info !== manualNotice) return
    if (computer?.engaged || planning.display.guidance) {
      lastStop = null
      if (info === manualNotice) info = ''
    } else if (nav.controls.throttle > 0) lastStop = null
  }
  function pilotMessage(hover: number, cancelled: string) {
    // Burning fuel can restore enough lift before the refusal expires.
    if (hover < 1 && refusal === 'Too heavy to hover') refusal = ''
    if (refusal === driftRequired && display) {
      const { east, north } = display.reading
      if (hovering() || Math.hypot(east, north) <= approachDriftLimit) refusal = ''
    }
    if (refusalRequest && computer?.display.request !== refusalRequest) refusal = ''
    if (refusal && performance.now() >= refusalUntil) refusal = ''
    // The HUD relies on the live impact warning even with the deck closed.
    if (!info.startsWith('Impact ') && !info.startsWith('Low fuel')) {
      if (refusal) return refusal
      if (pending) return checkingDescent
      if (cancelled) return cancelled
    }
    return (descending && computer?.display.label) || info || lastStop?.message || ''
  }
  function hoverThrottle(g: LandingReading) {
    return ((ship.dryMass + ship.fuel) * g.gravity) / thrust
  }
  function canFire(settling: boolean) {
    return (
      ship.fuel > 0 &&
      (!local() || gear.phase === 'lifting' || (gear.phase === 'contact' && !settling))
    )
  }
  function takeoverTrim() {
    if (computer?.engaged || planning.display.guidance) return 0
    if (!canFire(gear.phase === 'contact' && Boolean(gear.stats().settling))) return 0
    // Only the deck sets persistent trim. A held key or trigger can supply
    // a full-power sample here and must still stop on release.
    if (display?.mode === 'manual' || display?.mode === 'level') return manual
    if (!canTrim) return 0
    // Match Set hover throttle at the current mass. The pilot now owns tilt
    // and velocity, so don't lock in a turn, climb or braking correction.
    const trim = hoverThrottle(read().reading)
    return trim > 0 && trim <= 1 ? trim : 0
  }
  function override(thrustPressed = false) {
    pending = null
    cancelledUntil = 0
    if (!controlled() || ship.landed) return
    const throttle = nav.controls.throttle
    const steering = throttle === 0 && !thrustPressed
    if (display?.mode === 'manual' && steering) return
    const trim = steering ? takeoverTrim() : 0
    setMode('manual')
    manual = trim
    nav.controls.throttle = throttle
    info = manualNotice
    return trim > 0
  }
  function command(c: LandingCommand) {
    if (disposed) return
    // A second tap must neither restart a deferred check nor compete
    // with the deck's own flight computer for the same descent.
    if (
      c.type === 'mode' &&
      c.mode === 'approach' &&
      (pending || (descending && computer?.display.request?.program === 'descend'))
    )
      return
    if (field.display) {
      field.command(c, time)
      if (!field.display) info = 'Back aboard'
      return
    }
    if (c.type === 'disembark') {
      const shipSite = site()
      if (!shipSite || ship.integrity <= 0) return
      setMode('manual')
      Object.assign(nav.controls, stopped)
      visible = true
      try {
        field.open(body, shipSite)
      } catch {
        info = 'No safe exit here · land on clearer ground'
      }
      return
    }
    if (c.type === 'toggle' || c.type === 'close') {
      visible = c.type === 'toggle' && !visible
      if (visible) {
        cancelledUntil = 0
        prepared = ''
        if (info === terrainWarning) info = ''
        read()
      } else {
        // Closing withdraws a pending request. An engaged descent keeps flying.
        cancelApproachCheck()
        requestedPace = 1
      }
      return
    }
    const d = read()
    if (c.type === 'night') {
      night = !night
      return
    }
    if (c.type === 'mark') {
      if (!c.site || valid(c.site)) d.target = c.site && { ...c.site }
      return
    }
    if (failure || ship.integrity <= 0) return
    if (c.type === 'retry') {
      if (gear.phase === 'offline') {
        gear.warm()
        warnedOffline = false
      }
      return
    }
    if (c.type === 'cut') {
      computer?.disengage('')
      planning.cancel()
      choose('manual')
      Object.assign(nav.controls, stopped)
      lastStop = { message: 'Engines off', failed: false }
      return
    }
    if (c.type === 'launch') {
      if (gear.phase !== 'supported' || !ship.landed || launching) return
      if (ship.fuel <= 0 || (ship.dryMass + ship.fuel) * d.reading.gravity >= thrust) {
        info = 'Insufficient thrust or fuel for liftoff'
        return
      }
      setMode('rate')
      d.vertical = 3
      launching = true
      return
    }
    if (ship.landed) return
    if (c.type === 'pace') {
      if (gear.phase === 'contact' && gear.stats().settling) {
        requestedPace = requestedPace === 1 ? 4 : requestedPace === 4 ? 16 : 1
        return
      }
      if (d.reading.gap <= 4 || gear.phase !== 'free') return
      if (d.mode === 'rate') requestedPace = requestedPace === 1 ? 4 : 1
      if (d.mode === 'approach' || d.mode === 'ascent')
        requestedPace = requestedPace === 1 ? 4 : requestedPace === 4 ? 16 : 1
      return
    }
    // Night, Mark and Pace leave the current controls and fuel check intact.
    pending = null
    cancelledUntil = 0
    if (!d.reading.eligible && !(c.type === 'mode' && c.mode === 'manual')) {
      info = d.reading.hazard || 'No solid ground here'
      return
    }
    if (c.type === 'rate' && !Number.isFinite(c.vertical + c.east + c.north)) return
    const requested = c.type === 'mode' ? c.mode : c.type === 'rate' ? 'rate' : null
    if (
      requested === 'approach' ||
      requested === 'ascent' ||
      (requested === 'rate' && d.mode !== 'rate')
    ) {
      if (requested === 'approach' && !body.atmosphere && d.reading.gap > 5000 && computer) {
        // A dialog descent holds its quoted height. The pilot can still
        // choose the deck's lower hover once local Approach is available.
        if (computer.display.request?.program === 'descend') return refuse(descentRequired)
        // engage takes ownership only on success, including any active burn.
        const result = computer.engage({ program: 'descend', clearance: 250 }, time, !!controlled())
        if (typeof result === 'function') {
          refusal = ''
          pending = result
          orders++
          return
        }
        if (result) return refuse(result)
        choose('approach', true)
        return
      }
      // Check the first command without touching the live pilot's borrowed aim,
      // ascent phase, trim or targets. Only an accepted request takes over.
      const trial = createLandingPilot(sources).plan(
        body,
        ship,
        d.reading,
        c.type === 'rate'
          ? { mode: requested, vertical: c.vertical, east: c.east, north: c.north }
          : { mode: requested, vertical: 0, east: 0, north: 0 },
        nav.controls,
        options.journal?.upgrades.engine ?? engine,
      )
      if (trial.outcome === 'abort') return refuse(trial.message)
    }
    refusal = ''
    computer?.disengage('')
    planning.cancel('stopped by landing controls')
    if (c.type === 'throttle') {
      if (!Number.isFinite(c.value)) return
      holdingPowerReading = false
      if (d.mode !== 'level' && d.mode !== 'manual') choose('manual')
      if (d.mode === 'manual') ship.hold = 'manual'
      manual = Math.max(0, Math.min(c.value, 1))
      nav.controls.throttle = manual
      nav.warp = 1
      return
    }
    if (c.type === 'rate') {
      if (d.mode !== 'rate') choose('rate')
      d.vertical = limit(c.vertical, 10)
      d.east = limit(c.east, 5)
      d.north = limit(c.north, 5)
      return
    }
    if (c.type !== 'mode') return
    const trim = c.mode === 'level' || c.mode === 'manual' ? takeoverTrim() : 0
    choose(c.mode)
    manual = nav.controls.throttle = trim
  }

  function local() {
    return gear.phase !== 'free' && gear.phase !== 'offline'
  }
  function updateClock(now: number) {
    time = now
    if (body.id !== ship.frameId) {
      resetNotices()
      body = source(ship.frameId).body
      prepared = ''
      preparation++
      if (display) display.target = null
      if (controlled()) setMode('manual')
    }
  }

  // Read the committed state before either solver can spend a tick.
  function prepare(now: number, level: number) {
    holdingPowerReading = false
    updateClock(now)
    if (pending) {
      const issue = pending(now, level, manual > 0)
      if (issue !== null) {
        pending = null
        if (issue) refuse(issue)
        else setMode('approach', true)
      }
    }
    clearStaleNotice()
    engine = level
    aim = null
    canTrim = false
    const p = ship.position
    if (
      !visible &&
      !controlled() &&
      !local() &&
      Math.hypot(p.x, p.y, p.z) > body.radius + surface.reliefBound(body) + 5000
    )
      return
    const d = read()
    const g = d.reading
    if (!g.eligible) return
    if (gear.phase === 'free' && g.gap <= 5000) gear.warm()
    if ((g.gap <= 4 || local()) && !(gear.phase === 'contact' && gear.stats().settling))
      requestedPace = 1
    if (gear.phase === 'offline' && !warnedOffline) {
      warnedOffline = true
      visible = true
      requestedPace = 1
      // An assisted descent can brake with its own fuel. Manual pilots
      // retain full control, including the ability to cut or climb.
      if (d.mode === 'rate' && d.vertical < 0) d.vertical = 0
    }
    if (descending) {
      if (!computer?.engaged) {
        setMode('manual')
        lastStop = {
          message: computer?.stopAlert || 'Orbital descent ended · check your trajectory',
          failed: !!computer?.stopAlert,
        }
      } else if (g.gap < 280 && Math.hypot(g.east, g.north) < 1 && Math.abs(g.vertical) < 1) {
        computer.disengage('')
        descending = false
        pilot.reset()
      } else return
    }
    if (!local() && g.gap <= 3) {
      const safe =
        gear.phase !== 'offline' &&
        !g.hazard &&
        Math.hypot(p.x, p.y, p.z) < source(body.id).soi &&
        g.tilt <= 12 &&
        Math.hypot(g.east, g.north) <= 3 &&
        g.vertical >= -5 &&
        g.vertical <= 3 &&
        g.gap >= -0.5
      if (safe) {
        computer?.disengage('')
        planning.cancel()
        if (nav.nodes.length) planning.edit([], time)
        gear.enter(body, time)
      } else if (g.gap <= 0) {
        // The surface can rise faster than the ship as it drifts uphill.
        // Safe contact and powered liftoff already belong to the gear.
        failure =
          g.hazard ||
          (gear.phase === 'offline'
            ? 'Impact without landing gear'
            : 'Hard landing · check speed, drift and tilt')
        return
      }
    }
    if (computer?.engaged || planning.display.guidance) return
    if ((ship.landed && !launching) || (gear.phase === 'contact' && gear.stats().settling)) {
      Object.assign(nav.controls, stopped)
      ship.hold = 'manual'
      return
    }
    if (manual > 0) nav.controls.throttle = manual
    if (d.mode === 'manual') return
    const solution = pilot.plan(body, ship, g, d, nav.controls, level)
    const message = solution.message
    Object.assign(nav.controls, solution.controls)
    if (solution.outcome === 'abort' || solution.outcome === 'orbit') {
      setMode('manual')
      nav.controls.throttle = 0
      visible = true
      lastStop = { message, failed: false }
    } else {
      aim = solution.aim
      ship.hold = aim ? 'target' : 'manual'
      canTrim = gear.phase !== 'preparing' && solution.canTrim
      if (solution.outcome === 'hold') requestedPace = 1
      info = message
    }
  }

  function step(dt: number, level: number, fallback: Readonly<Vec3>) {
    const wasLanded = ship.landed
    const settling = () => gear.phase === 'contact' && gear.stats().settling
    const wasSettling = settling()
    const accepted = gear.step(time, dt, level, nav.controls, aim ?? fallback, launching)
    if (gear.phase === 'crashed' || gear.phase === 'fault')
      failure = gear.message || 'Landing gear unavailable'
    // A pilot can translate across a shoreline after entering the local
    // solver. Check the actual footprint again on load and before support.
    if (accepted && !wasLanded && (ship.landed || gear.stats().loadedMask)) {
      const atPads = map.read(body, ship, time + dt)
      if (atPads.hazard) {
        failure = atPads.hazard
        ship.landed = false
        ship.integrity = 0
      }
    }
    if (accepted && ship.landed && (!wasLanded || launching)) {
      setMode('manual')
      Object.assign(nav.controls, stopped)
      visible = true
    }
    if (gear.phase === 'free') launching = false
    // The wait for the gear may run fast. A ship that bounces clear of it is
    // back in the pilot's hands, without a Pace button to show the speed.
    if (wasSettling && !settling()) requestedPace = 1
    if (accepted && ship.landed && !failure) field.step(dt)
    return accepted
  }
  function site(): LandingSite | null {
    if (!ship.landed || gear.phase !== 'supported' || launching || failure) return null
    const { reading } = read()
    return reading.hazard ? null : shipSite(body, ship, reading)
  }
  function shareSite(): Coordinates | undefined {
    if (failure || body.id !== ship.frameId) return
    const { latitude, longitude, gap, eligible, hazard } = map.read(body, ship, time)
    if (!eligible || hazard || (gap > 5000 && display?.mode !== 'approach')) return
    // A nearby footprint may have been cached while the ship was moving.
    // Check the precise position we are about to send.
    const site = { latitude, longitude }
    if (!inspectApproach(map, body, site).hazard) return site
  }

  function view(): LandingDisplay | null {
    if (!display && !visible) return null
    clearStaleNotice()
    const d = visible || ship.landed || controlled() ? read() : display!
    d.active = visible
    d.pace = pace()
    d.phase = gear.phase
    d.settling = d.phase === 'contact' && Boolean(gear.stats().settling)
    d.excursion = field.display
    d.samples = field.samples
    d.canFly = !failure && !field.display && ship.integrity > 0 && d.reading.eligible
    d.siteHazard =
      visible && d.canFly && !ship.landed && !d.settling && d.reading.gap <= 40
        ? survey(body, d.reading)
        : d.reading.hazard
    d.hover = hoverThrottle(d.reading)
    const cancelled = cancellationNotice()
    d.message =
      failure ||
      (ship.landed && (info || (nav.paused && 'Stable support'))) ||
      (local() && gear.message) ||
      pilotMessage(d.hover, cancelled)
    if (d.siteHazard && d.message === 'Hover · take control to land')
      d.message = 'Hover · use Rate to move sideways'
    d.approachNotice = d.message === checkingDescent || (!!cancelled && d.message === cancelled)
    d.refused =
      (!!refusal && d.message === refusal) || (!!lastStop?.failed && d.message === lastStop.message)
    d.fuel = ship.fuel
    // Resume can paint before the next tick. Keep the last assisted
    // reading until then without feeding it back to the controls.
    if (!canFire(d.settling)) d.throttle = 0
    else if ((!nav.paused && !holdingPowerReading) || !controlled())
      d.throttle = nav.controls.throttle
    // Keep the slider on the requested trim even when the engine cannot fire.
    // Cut clears both manual trim and the current control sample.
    d.throttleDemand = ship.fuel <= 0 ? manual || nav.controls.throttle : d.throttle
    d.night = night
    d.nightRings = visible && d.canFly ? rings(d.reading) : 0
    if (visible) bearing(d, body)
    return d
  }
  if (ship.landed) {
    read()
    if (!options.gear) gear.enter(body, time)
    if (options.expedition?.walker) {
      const parked = site()
      if (!parked) throw new RangeError('Inconsistent landing site')
      field.open(body, parked, options.expedition.walker)
    }
  } else if (options.practice) setMode('rate')
  return {
    field,
    site,
    shareSite,
    command,
    pause() {
      field.release()
      holdingPowerReading = !!controlled()
    },
    cancelApproachCheck,
    override,
    prepare,
    step,
    view,
    instruments() {
      // Cut releases assist, but the pads can already be carrying the ship.
      return ship.landed || controlled() || (gear.phase === 'contact' && gear.stats().settling)
        ? view()
        : null
    },
    updateClock,
    resetNotices,
    get active() {
      return visible
    },
    get nightRings() {
      // An impact pauses before the next view can clear the last spacing.
      return (visible && night && !failure && !field.display && display?.nightRings) || 0
    },
    get reminder() {
      if (visible || descending) return cancellationNotice()
      if (gear.phase === 'offline') return 'Landing gear offline · open Flights to retry'
      if (ship.landed) return 'Landed · open Flights for landing controls'
      const cancelled = cancellationNotice()
      if (cancelled) return cancelled
      if (display?.mode === 'level') return 'Level on · open Flights for landing controls'
      if (manual > 0) return 'Throttle set · open Flights for landing controls'
      if (controlled()) return surfaceReminder
      return ''
    },
    get local() {
      return local()
    },
    get assisted() {
      return !!controlled()
    },
    /** What carries the ship here: an assist, a set throttle or nothing. */
    get helm() {
      const mode = controlled() ? display!.mode : ''
      return mode !== 'manual' ? mode : manual > 0 && ship.fuel > 0 ? 'trim' : ''
    },
    get orders() {
      return orders
    },
    get ascending() {
      return display?.mode === 'ascent'
    },
    get approaching() {
      return display?.mode === 'approach' && !descending
    },
    get hovering() {
      return hovering()
    },
    get trimmed() {
      return display?.mode === 'manual' && manual > 0 && ship.fuel > 0
    },
    get pace() {
      return pace()
    },
    get failure() {
      return failure
    },
    get crashed() {
      // Solver faults stop the flight without claiming a physical impact.
      return !!failure && gear.phase !== 'fault'
    },
    get aim() {
      return aim
    },
    get body() {
      return body
    },
    stats: () => ({
      mode: display?.mode ?? 'manual',
      phase: gear.phase,
      pace: pace(),
      launching,
      descending,
      failure,
    }),
    diagnostics: () => ({
      expedition: field.stats(),
      landingMap: map.stats(),
      gear: gear.stats(),
      landingPilot: pilot.stats(),
    }),
    dispose() {
      pending = null
      disposed = true
      field.dispose()
      gear.dispose()
      map.dispose()
      pilot.reset()
    },
  }
}
