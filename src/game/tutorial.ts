import type { Burn, Flight, Orbit, Session, Vec3 } from '../core/contracts'
import { describe } from '../physics'
import { complete } from './guide'
import { baseDustMetres } from './payload'

// Private integration. Events are edges after acceptance, never key presses.
// A dirty draft uses absolute TDB like a committed node. W8 owns readiness.
export interface LessonSignals {
  scanning: boolean
  draft: Readonly<Burn> | null
  canExecute: boolean
  event?: 'added' | 'compared' | 'armed' | 'complete' | 'stopped'
}

// Action identifiers let W8 resolve live bindings or point at visible controls.
// No command, binding, input callback or player reference enters this module.
const hints = {
  unsafe: ['dismiss', 'Leave the lesson', 'Start in a stable Earth orbit above the atmosphere.'],
  busy: ['dismiss', 'Lesson on hold', 'Finish your plan or clear it in Maps → Orbit to resume.'],
  pause: ['pause', 'Resume when ready', 'Pausing stops the clock and cancels a scan.'],
  flight: ['flight', 'Return to flight', 'Survey controls work in flight.'],
  target: ['target', 'Select Earth', 'The scanner follows your target.'],
  range: [
    'dismiss',
    `Return within ${baseDustMetres / 1000} km`,
    'Dust collection needs a close pass.',
  ],
  scan: ['scan', 'Scan Earth', 'A survey records Earth in your journal.'],
  scanning: ['wait', 'Scanning Earth', 'Keep Earth selected until the scan finishes.'],
  collect: ['collect', 'Collect orbital dust', 'Earth surveyed. Collect dust for upgrades.'],
  coast: ['wait', 'Coast at 1×', 'Release flight controls before planning.'],
  fuel: ['dismiss', 'Leave the lesson', 'Keep 20 m/s available for thrust and steering.'],
  orbit: ['orbit', 'Open the Orbit planner', 'Dust collected. Flight pauses while you plan.'],
  computing: ['wait', 'Wait for the forecast', 'Check the whole path before deciding.'],
  invalid: [
    'flight',
    'Return without executing',
    'This forecast cannot confirm a safe lesson orbit.',
  ],
  edit: [
    'prograde',
    'Set Prograde to 10 m/s',
    'Prograde means forward along your orbit. Speeding up raises the far side.',
  ],
  correct: ['draft', 'Check the highlighted field', 'Change one value at a time.'],
  add: [
    'addBurn',
    'Choose Add burn',
    'T+60 means 60 seconds from now. This previews the burn without using fuel.',
  ],
  compare: ['compare', 'Compare the two orbits', 'Apoapsis (Ap) is the point farthest from Earth.'],
  consent: [
    'execute',
    'Choose Execute next burn when ready',
    'Flight resumes with a countdown. This burn uses fuel and changes your orbit. The manual Moon course needs a fresh flight. Return to decline.',
  ],
  countdown: ['abortBurn', 'Coast to ignition', 'The ship fires at zero. Steer to cancel.'],
  frozen: ['abortBurn', 'Review the paused burn', 'Resume continues guidance. Abort cancels it.'],
  firing: [
    'abortBurn',
    'Engines firing',
    'Δv left is the speed change still to come. Abort stops thrust.',
  ],
  stopped: [
    'orbit',
    'Inspect your orbit',
    'Guidance ended. Check for partial thrust before replanning.',
  ],
  review: ['clear', 'Burn stopped', 'Keep your plan or choose Clear all burns to try again.'],
  reset: [
    'reset',
    'You have a draft burn',
    'Choose Reset to discard just the draft before retrying.',
  ],
  retry: [
    'replay',
    'Plan another burn',
    'Start from your current orbit. Your survey and any thrust already applied are kept.',
  ],
  check: ['orbit', 'Burn complete', 'Open Orbit to compare your result with the forecast.'],
  done: ['dismiss', 'Compare the new apoapsis', 'Finite thrust can differ from the ideal preview.'],
} as const

type Stage = keyof typeof hints
const lead = 60
const speed = 10
// The editor displays time relative to the paused flight. Keep the
// suggested input and the exact, absolute-time recipe in agreement.
const adjustments = {
  time: {
    field: 'time',
    value: lead,
    title: 'Set T+ to 60 s',
    reason: 'Schedule the push 60 seconds after flight resumes.',
  },
  prograde: { field: 'prograde', value: speed, title: hints.edit[1], reason: hints.edit[2] },
  normal: {
    field: 'normal',
    value: 0,
    title: 'Set Normal to 0 m/s',
    reason: 'Keep the same orbital plane for this burn.',
  },
  radial: {
    field: 'radial',
    value: 0,
    title: 'Set Radial to 0 m/s',
    reason: 'Push forward only, without pushing towards or away from Earth.',
  },
} as const

function adjustment(n: Readonly<Burn>, now: number) {
  if (n.time !== now + lead) return adjustments.time
  if (n.prograde !== speed) return adjustments.prograde
  if (n.normal !== 0) return adjustments.normal
  if (n.radial !== 0) return adjustments.radial
}

function recipe(n: Readonly<Burn>, now: number) {
  return !adjustment(n, now)
}

function same(a: Vec3, b: Vec3) {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

function safe(o: Readonly<Orbit>, f: Flight) {
  const { body, soi } = f.primary
  return (
    o.energy < 0 &&
    Number.isFinite(o.energy) &&
    o.eccentricity >= 0 &&
    o.eccentricity < 1 &&
    o.period !== null &&
    o.period > 0 &&
    Number.isFinite(o.period) &&
    o.periapsis > body.radius + (body.atmosphere?.top ?? 0) &&
    o.apoapsis !== null &&
    o.apoapsis >= o.periapsis - 0.001 &&
    o.apoapsis < soi
  )
}

// Run on a paused publication or editor change, never on running ticks.
// Require both sides of exactly one prograde impulse in the current frame.
function preview(f: Flight) {
  const points = f.trajectory?.points
  const first = points?.[0]
  const node = f.nodes[0]
  if (
    !points ||
    points.length > 2048 ||
    !first ||
    first.time !== f.time ||
    !same(first.position, f.ship.position) ||
    !same(first.velocity, f.ship.velocity)
  )
    return null
  let result: Orbit | null = null
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    const a = points[i - 1]
    const r = Math.hypot(p.position.x, p.position.y, p.position.z)
    const v = p.velocity
    if (
      p.frameId !== 'earth' ||
      !Number.isFinite(p.time) ||
      (a && p.time < a.time) ||
      !(r > f.primary.body.radius + (f.primary.body.atmosphere?.top ?? 0) && r < f.primary.soi) ||
      !Number.isFinite(Math.hypot(v.x, v.y, v.z))
    )
      return null
    if (a && a.time === p.time) {
      if (!node || result || p.time !== node.time || !same(p.position, a.position)) return null
      const u = a.velocity
      const scale = 1 + speed / Math.hypot(u.x, u.y, u.z)
      if (!(Math.hypot(v.x - scale * u.x, v.y - scale * u.y, v.z - scale * u.z) < 1e-7)) return null
      result = { ...f.orbit }
      try {
        describe(p, f.primary.body.mu, result)
      } catch {
        return null
      }
    }
  }
  const end = points.at(-1)!.time
  if (!node) return end >= f.time + f.orbit.period! - 0.001 ? f.orbit.apoapsis : null
  return result && safe(result, f) && end >= node.time + result.period! - 0.001
    ? result.apoapsis
    : null
}

export function createTutorial() {
  let enabled = false
  let disposed = false
  let stage: Stage | null = null
  // A warning can replace the visible hint without reopening the lesson.
  let outcome: 'check' | 'done' | 'stopped' | null = null
  let owner: WeakSet<Session['journal']> | undefined
  let epoch = NaN
  let draftEpoch = NaN
  let fuel = 0
  let armed = false
  let fired = false
  let surveys = -1
  let samples = -1
  let known = false
  let sampled = false
  // Borrowed readout. All apsides are radii from Earth's centre in metres.
  const values = { radius: 0, before: 0, predicted: 0, actual: 0, seconds: 0 }
  let hint: {
    stage: Stage
    action: (typeof hints)[Stage][0]
    title: string
    reason: string
    adjustment: ReturnType<typeof adjustment>
    values: Readonly<typeof values>
  } | null = null

  function reset() {
    owner = undefined
    outcome = null
    draftEpoch = epoch = NaN
    armed = fired = false
    hint = null
    stage = null
    surveys = samples = -1
    values.radius = values.before = values.predicted = values.actual = values.seconds = 0
  }

  function next(s: Session, signal: LessonSignals): Stage {
    const { flight: f, journal: j, panel, planner } = s
    const { ship, primary, nodes, controls: c, orbit } = f
    const g = planner?.guidance
    const earth =
      primary.body.id === 'earth' &&
      ship.frameId === 'earth' &&
      !ship.landed &&
      ship.integrity > 0 &&
      ship.heat < 1 &&
      f.density === 0 &&
      Number.isFinite(f.time) &&
      Number.isFinite(f.altitude) &&
      f.altitude > (primary.body.atmosphere?.top ?? 0) &&
      safe(orbit, f)
    if (armed) {
      if (
        g &&
        signal.event !== 'stopped' &&
        earth &&
        nodes.length === 1 &&
        recipe(nodes[0]!, epoch) &&
        Math.abs(g.requested - speed) < 1e-6
      ) {
        values.seconds = Math.max(0, g.ignition - f.time)
        if (g.phase === 'burning') fired = true
        if (f.paused) return 'frozen'
        return fired ? 'firing' : 'countdown'
      }
      armed = false
      values.seconds = 0
      if (
        !g &&
        signal.event === 'complete' &&
        fired &&
        earth &&
        !nodes.length &&
        f.time >= epoch + lead &&
        ship.fuel < fuel &&
        orbit.apoapsis! > values.before
      ) {
        values.actual = orbit.apoapsis!
        outcome = 'check'
        return 'check'
      }
      outcome = 'stopped'
    }
    if (outcome) {
      if (g) return 'busy'
      if (!earth) return 'unsafe'
      if (outcome === 'stopped') {
        if (panel !== 'orbit') return 'stopped'
        if (signal.draft) return 'reset'
        return nodes.length ? 'review' : 'retry'
      }
      if (nodes.length || signal.draft) return 'busy'
      if (panel === 'orbit') outcome = 'done'
      return outcome
    }
    if (g) {
      if (
        // Execute is itself an explicit pilot command. The comparison
        // button is optional, but the verified forecast and plan are not.
        (stage !== 'compare' && stage !== 'consent') ||
        signal.event !== 'armed' ||
        !earth ||
        f.time !== epoch ||
        nodes.length !== 1 ||
        !recipe(nodes[0]!, epoch) ||
        !(g.ignition - f.time > 45 && g.ignition <= epoch + lead) ||
        !(Math.abs(g.requested - speed) < 1e-6)
      )
        return 'busy'
      fuel = ship.fuel
      armed = true
      values.seconds = g.ignition - f.time
      return 'countdown'
    }
    if (!earth) return 'unsafe'
    const chart = panel === 'orbit'
    if (
      nodes.length &&
      (!chart || nodes.length !== 1 || epoch !== f.time || !recipe(nodes[0]!, epoch))
    )
      return 'busy'
    if (!chart && panel !== 'flight') return 'flight'
    if (!chart && f.paused) return 'pause'
    if (f.target?.body.id !== 'earth') return chart ? 'flight' : 'target'
    if (
      f.warp !== 1 ||
      f.rails ||
      c.throttle !== 0 ||
      c.pitch !== 0 ||
      c.yaw !== 0 ||
      c.roll !== 0 ||
      c.strafe !== 0 ||
      c.surge !== 0 ||
      c.lift !== 0
    )
      return chart ? 'invalid' : 'coast'

    // Progression appends identities. Renames cannot change survey credit.
    if (j.discoveries.length !== surveys) {
      surveys = j.discoveries.length
      known = j.discoveries.some((d) => d.bodyId === 'earth')
    }
    if (j.sampled.length !== samples) {
      samples = j.sampled.length
      sampled = j.sampled.includes('earth')
    }
    if (!sampled) {
      if (chart) return 'flight'
      if (f.altitude > baseDustMetres) return 'range'
      if (signal.scanning || s.scanProgress > 0) return 'scanning'
      return known ? 'collect' : 'scan'
    }
    if (!(
      ship.fuel > 0 &&
      Number.isFinite(ship.fuel) &&
      ship.deltaV >= 20 &&
      Number.isFinite(ship.deltaV)
    ))
      return 'fuel'
    if (!chart) return 'orbit'
    if (!f.paused || !planner || signal.scanning) return 'invalid'
    if (planner.state === 'computing') return 'computing'
    if (
      planner.state !== 'ready' ||
      planner.impulses !== nodes.length ||
      !(planner.reason === 'horizon' || planner.reason.startsWith('horizon · '))
    )
      return 'invalid'
    const predicted = preview(f)
    if (!predicted) return 'invalid'
    if (!nodes.length)
      return !signal.draft ? 'edit' : recipe(signal.draft, f.time) ? 'add' : 'correct'
    if (signal.draft || !signal.canExecute || predicted <= orbit.apoapsis!) return 'invalid'
    const compared =
      values.before === orbit.apoapsis &&
      values.predicted === predicted &&
      (stage === 'consent' || (stage === 'compare' && signal.event === 'compared'))
    values.radius = primary.body.radius
    values.before = orbit.apoapsis!
    values.predicted = predicted
    return compared ? 'consent' : 'compare'
  }

  return {
    replay() {
      reset()
      enabled = !disposed
    },
    dismiss() {
      reset()
      enabled = false
    },
    observe(s: Session, signal: LessonSignals) {
      if (!enabled || s.journal.mode !== 'sol' || s.journal.objective === complete) {
        reset()
        return null
      }
      // Progression owns one journal per flight, including same-seed loads.
      // Test identity without keeping any borrowed flight or journal alive.
      if (!owner?.has(s.journal)) {
        reset()
        owner = new WeakSet([s.journal])
      }
      if (
        stage === 'add' &&
        draftEpoch === s.flight.time &&
        signal.event === 'added' &&
        s.panel === 'orbit' &&
        s.flight.nodes.length === 1 &&
        recipe(s.flight.nodes[0]!, s.flight.time)
      )
        epoch = s.flight.time
      stage = next(s, signal)
      if (stage === 'add') draftEpoch = s.flight.time
      if (!armed && stage !== 'compare' && stage !== 'consent') {
        if (stage !== 'computing') epoch = NaN
        if (outcome !== 'check' && outcome !== 'done')
          values.before = values.predicted = values.actual = 0
      }
      const change =
        stage === 'edit'
          ? adjustments.prograde
          : stage === 'correct' && signal.draft
            ? adjustment(signal.draft, s.flight.time)
            : undefined
      if (hint?.stage !== stage || hint.adjustment !== change) {
        const [action, title, reason] = hints[stage]
        hint = {
          stage,
          action,
          title: change?.title ?? title,
          reason: change?.reason ?? reason,
          adjustment: change,
          values,
        }
      }
      return hint
    },
    stats: () => ({ enabled, stage: stage ?? '', armed, fired, disposed }),
    dispose() {
      reset()
      enabled = false
      disposed = true
    },
  }
}
