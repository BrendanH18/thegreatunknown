import { createProgram } from '../autopilot'
import { troubleAhead } from '../autopilot/flightPlan'
import { hazardRadius, sourceOf } from '../autopilot/orbits'
import { descentProblem } from '../autopilot/surface'
import type {
  AutopilotDisplay,
  AutopilotDraft,
  AutopilotLeg,
  AutopilotProgram,
  AutopilotQuote,
  AutopilotRequest,
  Borrowed,
  BurnStatus,
  BurnTrial,
  Ephemeris,
  QuoteResult,
  Ship,
  Situation,
  StarSystem,
  State,
  Steering,
} from '../core/contracts'
import { createEphemeris } from '../physics'
import { conic, kepler, nextPeriapsis, radial } from '../physics/kepler'
import { norm, sub } from '../physics/vectors'
import type { createPlanning } from './planning'
import type { Navigation, Terrain } from './telemetry'

export const engagementNotice = 'Autopilot engaged'
const homeward = /^(Climb|Circularize|Raise|Trim orbit)/

/** What a pilot can do first while the autopilot flies. Never ask them to take
 * the engine away from a landing or a climb. The ship would fall. */
export function autopilotFirst(display: AutopilotDisplay, plan = 'first') {
  const { request, label, steering } = display
  const program = request?.program
  // A descent that reaches its fuel reserve climbs back by itself.
  if (program === 'ascend' || (program === 'descend' && homeward.test(label)))
    return 'Autopilot is climbing · Wait for orbit'
  // The hover lasts for minutes and never touches down.
  if (program === 'descend')
    return steering?.phase.startsWith('Hover')
      ? 'Autopilot is hovering · Land or climb to orbit first'
      : 'Autopilot is descending · Wait for the hover'
  return 'Disengage the autopilot ' + plan
}

/** Search time per tick in flight, and per slice in the paused dialog. */
const flying = 2 // ms
const paused = 8
// A coarse browser clock must still yield during the terrain rehearsal.
const descentBatches = 64
/** Maximum departure from the quoted coast velocity in m/s. */
const descentDrift = 5
/** Simulated seconds a program may think about one leg at 1×. */
const patience = 600
/** Simulated seconds between looks at the low point of a coast off the rails. */
const watch = 60
/** Seconds after a coast in which the burn that follows may still be centred on its low point. */
const grace = 1200
/** A low point further away than this many seconds can still move, and is cheap to raise later. */
const soon = 6 * 3600
/** Legs in a row that each end within a second. */
const restless = 8

type Writable<T> = { -readonly [K in keyof T]: T[K] }
type Tone = 'select' | 'alert'
/** Null while checking, a refusal or an empty string on completion. */
export type DescentCheck = (time: number, level: number, trimmed?: boolean) => string | null
export const checkingDescent = 'Checking fuel for hover and return'

interface Draft {
  readonly view: Writable<AutopilotDraft>
  readonly time: number
  readonly level: number
  readonly ship: Ship
  readonly nodes: Navigation['nodes']
  program: AutopilotProgram | null
  work: Generator<void, QuoteResult, void> | null
}

interface Cockpit {
  ship: Ship
  nav: Navigation
  planning: ReturnType<typeof createPlanning>
  system: StarSystem
  terrain: Terrain | null
  rates: readonly number[]
  /** Why no computer may fly now. Empty when it may. */
  refusal(): string
}

function same(a: AutopilotRequest, b: AutopilotRequest) {
  const x = Object.entries(a)
  const y = new Map<string, unknown>(Object.entries(b))
  return x.length === y.size && x.every(([key, value]) => Object.is(y.get(key), value))
}

function sameShip(a: Ship, b: Ship) {
  const vector = (u: Ship['position'] | Ship['attitude'], v: typeof u) =>
    Object.is(u.x, v.x) && Object.is(u.y, v.y) && Object.is(u.z, v.z) && Object.is(u.w, v.w)
  return (
    a.frameId === b.frameId &&
    a.hold === b.hold &&
    a.landed === b.landed &&
    a.dryMass === b.dryMass &&
    a.fuel === b.fuel &&
    a.deltaV === b.deltaV &&
    a.integrity === b.integrity &&
    a.heat === b.heat &&
    vector(a.position, b.position) &&
    vector(a.velocity, b.velocity) &&
    vector(a.attitude, b.attitude) &&
    vector(a.angularVelocity, b.angularVelocity)
  )
}

function finite({ position: p, velocity: v }: Borrowed<State>) {
  return Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z)
}

function sound({ deltaV, arrival, legs }: AutopilotQuote) {
  return (
    deltaV >= 0 &&
    Number.isFinite(deltaV + arrival) &&
    legs.every((leg) => Number.isFinite(leg.deltaV + (leg.time ?? 0)))
  )
}

function flyable({ controls: c, target: v, seconds }: BurnTrial, longest: number) {
  return (
    seconds > 0 &&
    seconds <= longest &&
    c.throttle >= 0 &&
    Math.max(
      c.throttle,
      Math.abs(c.pitch),
      Math.abs(c.yaw),
      Math.abs(c.roll),
      Math.abs(c.strafe),
      Math.abs(c.lift),
      Math.abs(c.surge),
    ) <= 1 &&
    Number.isFinite(v.x + v.y + v.z)
  )
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

/** The flight computer. It asks one program for one leg at a time, always
 * from the state actually reached, and flies it through the same pilot,
 * guidance and clock as everyone else. It owns no physics. */
export function createAutopilot({ ship, nav, planning, system, terrain, rates, refusal }: Cockpit) {
  const fastest = rates[rates.length - 1]!
  const display: Writable<AutopilotDisplay> = {
    engaged: false,
    request: null,
    title: '',
    phase: 'idle',
    label: '',
    until: null,
    steering: null,
    cap: fastest,
    draft: null,
  }
  const stats = {
    programs: 0,
    legs: 0,
    burns: 0,
    slices: 0,
    lastMs: 0,
    worstMs: 0,
    disengagements: 0,
    reusedTransfers: 0,
    fastCoastSteps: 0,
  }
  let tree: Ephemeris | null = null
  let program: AutopilotProgram | null = null
  let checking: DescentCheck | null = null
  let work: Generator<void, AutopilotLeg, void> | null = null
  let draft: Draft | null = null
  // Only completed transfers in this paused dialog. Keep the program
  // with its estimate so the selected route is the one that will fly.
  const transfers: Draft[] = []
  let steering: Steering | null = null
  let burn: BurnStatus | null = null
  let asked = 0
  let frame = ''
  let until = 0
  let since = 0
  let brief = 0
  /** A coast that will pass lower than this is planned again. */
  let alarm = 0
  let look = 0
  let rate = 1
  let notice = ''
  let stopAlert = ''
  let tone: Tone = 'alert'

  function say(text: string, cue: Tone) {
    notice = text
    tone = cue
  }

  /** The pilot's own burns. Any other program's burn on the map is ours. */
  function planned() {
    return program && display.request?.program !== 'plan' ? [] : nav.nodes
  }

  function situation(time: number, level: number, snapshot = structuredClone(ship)): Situation {
    // Built on first use. Most flights never open the dialog.
    tree ??= createEphemeris(system)
    return {
      time,
      ship: snapshot,
      level,
      nodes: planned().map((node) => ({ ...node })),
      tree,
      terrain,
    }
  }

  /** One bounded slice of a search. At least one step, whatever the clock says. */
  function slice<T>(
    job: Generator<void, T, void>,
    budget: number,
    batches = 4096,
  ): IteratorReturnResult<T> | null {
    const started = performance.now()
    stats.slices++
    try {
      for (let i = 0; i < batches; i++) {
        const step = job.next()
        if (step.done) return step
        if (performance.now() - started >= budget) break
      }
      return null
    } finally {
      stats.lastMs = performance.now() - started
      stats.worstMs = Math.max(stats.worstMs, stats.lastMs)
    }
  }

  function still() {
    const { x, y, z } = ship.angularVelocity
    return x * x + y * y + z * z <= 1e-18
  }

  function idle() {
    const c = nav.controls
    c.throttle = c.pitch = c.yaw = c.roll = c.strafe = c.lift = c.surge = 0
  }

  function reset() {
    transfers.length = 0
    checking = null
    program = work = steering = burn = null
    stopAlert = ''
    rate = 1
    display.engaged = false
    display.fastCoast = undefined
    display.request = display.until = display.steering = null
    display.title = display.label = ''
    display.phase = 'idle'
  }

  /** Forget the program and leave the ship exactly as it is. Only after the
   * pilot has armed a burn of their own. */
  function drop() {
    if (!program) return
    reset()
    stats.disengagements++
  }

  /** What the pilot takes over when the path comes down by itself. A steering
   * leg may have been all that held the ship up. Empty on a path that stays up. */
  function outlook() {
    const trouble = troubleAhead({ ship, tree: (tree ??= createEphemeris(system)), terrain })
    if (!trouble) return ''
    if (!display.steering) return ' · the path ' + trouble
    const { clearance, vertical } = display.steering
    const height =
      clearance < 1000 ? clearance.toFixed(0) + ' m' : (clearance / 1000).toFixed(1) + ' km'
    return vertical > 1 ? ` · not in orbit yet, ${height} up` : ` · falling from ${height}`
  }

  /** Hand the ship back, engine off and steady, at 1×. A program that reached
   * its goal says so too when the path from there comes down. */
  function disengage(text = 'Autopilot off · you have control', cue: Tone = 'alert') {
    if (!program) return
    let warning = ''
    try {
      if (text) warning = outlook()
    } catch {
      // A fault may leave no path to judge. The ship is handed back all the same.
    }
    // While engaged, an active burn can only be our own.
    planning.cancel()
    drop()
    // The pilot's own steering of this very tick stays.
    nav.controls.throttle = 0
    nav.warp = 1
    nav.rails = false
    ship.hold = still() ? 'manual' : 'damp'
    say(text + warning, warning ? 'alert' : cue)
    // Flight consumes message() this tick. The landing deck sees the stop next tick.
    if (tone === 'alert') stopAlert = notice
  }

  function fault(error: unknown) {
    disengage('Autopilot fault · ' + reason(error))
  }

  /** Wait for the next leg, coasting steadily at 1×. */
  function ponder() {
    work = steering = burn = null
    rate = 1
    display.phase = 'planning'
    display.label = ''
    display.until = display.steering = null
    ship.hold = 'damp'
    nav.warp = 1
    idle()
  }

  function next(time: number) {
    // A program that keeps asking for the same empty leg would hang here at
    // 1× for ever, without an error anywhere.
    brief = time - since < 1 ? brief + 1 : 0
    if (brief > restless) fault('no progress')
    else ponder()
  }

  function burned(time: number, moved: boolean) {
    const { phase, error, requested } = burn!
    if (phase === 'complete' || phase === 'residual') {
      stats.burns++
      say(
        display.label +
          ' · ' +
          (phase === 'complete' ? 'burn complete' : error.toFixed(3) + ' m/s left'),
        'select',
      )
      next(time)
    } else if (phase === 'cancelled' && moved) {
      // A program replans from the new primary. The pilot's burn has left the
      // map once started, so stop rather than report the plan complete.
      if (display.request?.program !== 'plan' || !(error < requested - 1e-6)) next(time)
      else {
        const name = sourceOf(tree!, ship.frameId).body.name
        disengage(
          `Autopilot off · ${display.label} cut short near ${name} · ${error.toFixed(3)} m/s left`,
        )
      }
    } else if (phase === 'fuel')
      disengage(
        'Autopilot off · ' +
          (error < requested
            ? 'Out of fuel ' + error.toFixed(0) + ' m/s short'
            : 'Not enough fuel for this burn'),
      )
    else if (phase === 'late') disengage('Autopilot off · Too late to align for the burn')
    else if (phase === 'drift') disengage('Autopilot off · Lost alignment during the burn')
    else disengage('Autopilot off · Burn interrupted')
  }

  /** Lowest radius that the ship passes soon, up to shortly after the coast. */
  function lowPoint(time: number) {
    if (radial(ship)) return Infinity
    const orbit = conic(ship, sourceOf(tree!, ship.frameId).body.mu)
    const wait = nextPeriapsis(orbit)
    const near = Math.min(until - time + grace, soon)
    return wait !== null && wait < near ? orbit.periapsis : Infinity
  }

  /** Below 1,000× other bodies pull on a coast, and can bring its low point down
   * to the ground. Notice while a quarter of the height above that is left. */
  function sinks(time: number) {
    if (nav.rails || time < look) return false
    look = time + watch
    return lowPoint(time) < alarm
  }

  function enter(leg: AutopilotLeg, time: number, level: number) {
    if (leg.kind === 'done') return disengage(leg.message, 'select')
    if (leg.kind === 'stop') return disengage('Autopilot off · ' + leg.reason)
    stats.legs++
    since = time
    if (leg.kind === 'coast') {
      if (!(leg.until > asked && Number.isFinite(leg.until))) throw Error('invalid coast')
      until = display.until = leg.until
      display.phase = 'coasting'
      const hazard = hazardRadius(sourceOf(tree!, ship.frameId).body, terrain)
      const low = lowPoint(time)
      // A program that coasts lower than that has measured the ground itself.
      alarm = low < hazard ? 0 : low < Infinity ? (3 * hazard + low) / 4 : hazard
      look = time + watch
    } else if (leg.kind === 'burn') {
      const { node, before, limit } = leg
      if (!finite(before) || !(node.time > asked) || !(limit > 0 && limit <= 1))
        throw Error('invalid burn')
      // The state belongs to this primary or the burn points anywhere.
      const { mu } = sourceOf(tree!, frame).body
      const expected = kepler(ship, mu, node.time - time).position
      if (norm(sub(expected, before.position)) > 0.05 * norm(expected))
        throw Error('burn from a different state')
      const issue = planning.fly(time, node, before, level, limit)
      if (issue) return disengage('Autopilot off · ' + issue)
      burn = planning.display.guidance!
      display.until = burn.ignition
      display.phase = 'burning'
    } else if (leg.kind === 'steer') {
      steering = leg.steering
      display.steering = steering.status()
      display.phase = 'steering'
      ship.hold = 'target'
    } else throw Error('unknown leg')
    display.label = leg.label
  }

  function compute(time: number, level: number) {
    // Keep the first leg at the quoted epoch when possible. Re-timing
    // the burn moves the braking pass over different terrain.
    if (!work || ship.frameId !== frame) {
      frame = ship.frameId
      asked = time
      work = program!.next(situation(time, level))
    }
    if (checking) {
      const issue = checking(time, level)
      if (issue === null) return
      checking = null
      display.label = ''
      if (issue) disengage('Autopilot off · ' + issue)
      // A slow rehearsal can spend the margin for turning before the
      // first burn. Plan from the live ship then, as for deferred handover.
      else if (time - asked > 5) work = null
      return
    }
    const result = slice(work, flying)
    if (result) {
      work = null
      enter(result.value, time, level)
    } else if (time - asked > patience) throw Error('no answer')
  }

  // Step down as the event comes near, and prefer exact Kepler rates to the
  // numerical 100×. Ticks clips the last interval, so none of this can overshoot.
  function coast(time: number, realTime: boolean) {
    if (ship.hold === 'damp' && (still() || !(ship.fuel > 0))) ship.hold = 'manual'
    rate = 1
    if (!realTime && ship.hold === 'manual') {
      const left = until - time
      for (let i = 0; i < rates.length; i++) {
        const value = rates[i]!
        if (value <= display.cap && left >= value * (value > 1000 ? 0.5 : 0.1)) rate = value
      }
    }
    nav.warp = rate
  }

  /** Before each tick. Finishes, finds and starts legs, and selects the rate. */
  function update(time: number, level: number, realTime: boolean) {
    if (!program) return
    try {
      const moved = ship.frameId !== frame
      const { phase } = display
      if (phase === 'burning') {
        if (!planning.display.guidance) burned(time, moved)
        else display.until = burn!.ignition + (burn!.phase === 'burning' ? burn!.duration : 0)
      } else if (
        phase === 'coasting' ? moved || time >= until || sinks(time) : phase === 'steering' && moved
      )
        next(time)
      if (display.phase === 'planning') compute(time, level)
      if (display.phase === 'coasting') coast(time, realTime)
    } catch (error) {
      fault(error)
    }
  }

  /** Controls for this tick from a steering leg, in the form burns use. */
  function prepare(time: number, seconds: number, level: number): BurnTrial | null {
    if (!steering) return null
    try {
      const trial = steering.plan(ship, time, seconds, level)
      if (trial) {
        if (!flyable(trial, seconds)) throw Error('invalid steering')
        display.steering = steering.status()
        return trial
      }
      idle()
      const { outcome, message } = steering
      if (outcome === 'done') {
        if (message) say(message, 'select')
        next(time)
      } else if (outcome === 'failed') disengage('Autopilot off · ' + message)
      else throw Error('no steering')
    } catch (error) {
      idle()
      fault(error)
    }
    return null
  }

  function refuse(view: Writable<AutopilotDraft>, text: string) {
    view.state = 'refused'
    view.reason = text
  }

  /** Start an estimate from the paused flight. Null closes the dialog's draft. */
  function quote(request: AutopilotRequest | null, time: number, level: number) {
    const current = (d: Draft) =>
      d.time === time && d.level === level && d.nodes === nav.nodes && sameShip(d.ship, ship)
    if (request && draft && current(draft) && same(draft.view.request, request)) return
    draft = display.draft = null
    if (!request) {
      transfers.length = 0
      return
    }
    const issue = refusal()
    if (!issue && nav.paused && request.program === 'transfer') {
      const match = transfers.find((d) => current(d) && same(d.view.request, request))
      if (match) {
        draft = match
        display.draft = match.view
        stats.reusedTransfers++
        return
      }
    }
    const view: Writable<AutopilotDraft> = {
      request: { ...request },
      state: 'computing',
      quote: null,
      reason: '',
    }
    draft = {
      view,
      time,
      level,
      ship: structuredClone(ship),
      nodes: nav.nodes,
      program: null,
      work: null,
    }
    display.draft = view
    if (issue) return refuse(view, issue)
    try {
      draft.program = createProgram(view.request, system.bodies)
      draft.work = draft.program.quote(situation(time, level, draft.ship))
    } catch (error) {
      refuse(view, 'Autopilot fault · ' + reason(error))
    }
  }

  /** The paused dialog can also borrow the browser's idle time. */
  function estimate(budget = paused) {
    if (!draft?.work) return
    const { view } = draft
    try {
      const result = slice(draft.work, Math.min(paused, budget))
      if (!result) return
      if (!result.value.ok) {
        if (result.value.needsFuel) view.needsFuel = true
        if (result.value.shortfallDeltaV !== undefined)
          view.shortfallDeltaV = result.value.shortfallDeltaV
        refuse(view, result.value.reason)
      } else {
        if (!sound(result.value.quote)) throw Error('invalid estimate')
        view.quote = result.value.quote
        view.state = 'ready'
        if (nav.paused && view.request.program === 'transfer') {
          transfers.unshift(draft)
          if (transfers.length > 3) transfers.pop()
        }
      }
    } catch (error) {
      refuse(view, 'Autopilot fault · ' + reason(error))
    }
    draft.work = null
  }

  /** A selection only outdates an estimate for some other body. */
  function retarget(id: string | null) {
    transfers.length = 0
    const request = draft?.view.request
    if (request && 'targetId' in request && request.targetId !== null && request.targetId !== id)
      draft = display.draft = null
  }

  /** The same estimate as the paused dialog, one flight slice at a time.
   * Existing guidance or trim may move the ship while we are checking. */
  function checkDescent(chosen: AutopilotProgram, time: number, clearance: number): DescentCheck {
    const start = structuredClone(ship)
    const { mu } = sourceOf(tree!, ship.frameId).body
    let job: Generator<void, QuoteResult, void> | undefined
    let engine: number | undefined
    return (now, level, trimmed) => {
      const changed = trimmed
        ? 'Flight changed · retry Approach at 0% thrust'
        : 'Flight changed · try Approach again'
      try {
        engine ??= level
        if (
          level !== engine ||
          ship.frameId !== start.frameId ||
          ship.dryMass !== start.dryMass ||
          ship.fuel > start.fuel
        )
          return changed
        if (nav.warp > 1) return 'Time warp · retry Approach at 1×'
        // Stop checking promptly if trim has spent the entire velocity
        // tolerance. Keep flying the pilot's chosen throttle.
        if (trimmed && start.deltaV - ship.deltaV > descentDrift) return changed
        job ??= chosen.quote(situation(time, level, start))
        const result = slice(job, flying, descentBatches)
        if (!result) return null
        // Allow ordinary drift and small steering corrections, never a
        // different pass or a ship newly on its way into the terrain.
        const expected = kepler(start, mu, now - time)
        if (
          norm(sub(ship.position, expected.position)) > 10 ||
          norm(sub(ship.velocity, expected.velocity)) > descentDrift
        )
          return changed
        if (!result.value.ok) return result.value.reason
        if (!sound(result.value.quote)) throw Error('invalid estimate')
        const entry = descentProblem({ tree: tree!, ship, terrain }, clearance)
        if (typeof entry === 'string') return entry
        if (!entry.canWait) return changed
        return ship.deltaV >= result.value.quote.deltaV ? '' : 'Not enough fuel to hover and return'
      } catch (error) {
        return 'Autopilot unavailable · ' + reason(error)
      }
    }
  }

  /** The deck can defer handover while another control is in use. */
  function engage(request: AutopilotRequest, time: number): string
  function engage(
    request: AutopilotRequest,
    time: number,
    controlled: boolean,
  ): string | DescentCheck
  function engage(request: AutopilotRequest, time: number, controlled?: boolean) {
    const ready = draft && same(draft.view.request, request) ? draft : null
    if (ready?.view.state === 'refused') return ready.view.reason
    const issue = refusal()
    if (issue) return issue
    if (request.program === 'plan' && !planned().length) return 'Add a burn first'
    let chosen: AutopilotProgram
    let check: DescentCheck | null = null
    try {
      // The same instance still knows what it searched for the estimate.
      chosen = ready?.program ?? createProgram(request, system.bodies)
      // The deck can ask for a descent without first opening a quote.
      // Check the orbit and fuel before cancelling the current controls.
      if (request.program === 'descend') {
        tree ??= createEphemeris(system)
        const entry = descentProblem({ tree, ship, terrain }, request.clearance)
        if (typeof entry === 'string') return entry
        if (entry.canWait && ready?.view.state !== 'ready')
          check = checkDescent(chosen, time, request.clearance)
      }
    } catch (error) {
      return 'Autopilot unavailable · ' + reason(error)
    }
    if (
      check &&
      controlled !== undefined &&
      (controlled ||
        program ||
        nav.nodes.length ||
        planning.display.guidance ||
        nav.controls.throttle ||
        ship.hold !== 'manual' ||
        !still())
    ) {
      // Slow a pilot's coast once without disarming a countdown or
      // releasing a hold. A running program still owns its warp rate.
      if (!program) {
        nav.warp = 1
        nav.rails = false
      }
      const previous = program
      const { phase } = display
      const { nodes } = nav
      const { guidance } = planning.display
      return (now: number, level: number, trimmed?: boolean) => {
        if (
          program !== previous ||
          display.phase !== phase ||
          nav.nodes !== nodes ||
          planning.display.guidance !== guidance
        )
          return 'Guidance changed · try Approach again'
        const issue = check(now, level, trimmed)
        if (issue !== '') return issue
        const problem = refusal()
        if (problem) return problem
        return start(request, chosen, now, null)
      }
    }
    return start(request, chosen, time, check)
  }

  function start(
    request: AutopilotRequest,
    chosen: AutopilotProgram,
    time: number,
    check: DescentCheck | null,
  ) {
    // Takes over from a burn of the pilot's, or from the previous program.
    planning.cancel()
    planning.message()
    const cleared = request.program !== 'plan' && nav.nodes.length > 0
    if (cleared) planning.clear()
    reset()
    draft = display.draft = null
    program = chosen
    display.cap = fastest
    brief = 0
    since = time
    stats.programs++
    display.engaged = true
    display.request = { ...request }
    display.title = chosen.title
    ponder()
    checking = check
    if (checking) display.label = checkingDescent
    say(
      engagementNotice + (cleared ? ' · burn plan cleared' : '') + ' · steer to take over',
      'select',
    )
    return ''
  }

  // Only batch already accepted, ordinary on-rails flight. Leave at least
  // two seconds at the normal top speed before the next planned event.
  // A departure, approach or frame change drops the actual warp to 1×.
  function pace(time: number) {
    if (display.request?.program !== 'transfer') return
    const enabled = display.fastCoast === 'active' || display.fastCoast === 'armed'
    const clear =
      display.phase === 'coasting' &&
      nav.rails &&
      nav.warp === fastest &&
      display.cap === fastest &&
      until - time > fastest * (enabled ? 2 : 10)
    display.fastCoast = enabled ? (clear ? 'active' : 'armed') : clear ? 'available' : undefined
  }

  /** The pilot's warp keys set a ceiling instead of fighting over the rate. */
  function limit(change: 'slower' | 'faster' | number) {
    if (change === 'faster' && display.fastCoast) {
      if (display.fastCoast === 'available') display.fastCoast = 'active'
      return display.cap
    }
    if (change === 'slower' && (display.fastCoast === 'active' || display.fastCoast === 'armed')) {
      display.fastCoast = undefined
      return display.cap
    }
    const from = change === 'slower' && rate > 1 ? rate : display.cap
    const value =
      typeof change === 'number'
        ? change
        : (rates[rates.indexOf(from) + (change === 'faster' ? 1 : -1)] ?? from)
    if (!rates.includes(value)) return null
    display.fastCoast = undefined
    display.cap = value
    nav.warp = rate = Math.min(rate, value)
    return value
  }

  return {
    display: display as AutopilotDisplay,
    stats,
    get engaged() {
      return program !== null
    },
    /** A burn or steering leg is under way. Coasting allows what it always did. */
    get busy() {
      return display.phase === 'burning' || display.phase === 'steering'
    },
    get cue() {
      return tone
    },
    get stopAlert() {
      return stopAlert
    },
    quote,
    estimate,
    retarget,
    engage,
    disengage,
    drop,
    fault,
    update,
    prepare,
    limit,
    pace,
    /** Never warp past the end of a coast. */
    coastLeft: (time: number) => (display.phase === 'coasting' ? until - time : Infinity),
    message() {
      const text = notice
      notice = ''
      return text
    },
    dispose() {
      reset()
      draft = display.draft = null
      tree = null
    },
  }
}
