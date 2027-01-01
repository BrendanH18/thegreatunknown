import type { Burn, BurnStatus, Flight, Orbit, Session, Vec3 } from '../core/contracts'
import { describe } from '../physics'
import { engineExhaust, scheduleBurn } from '../ship/burn'
import { complete } from './guide'
import { baseDustMetres } from './payload'

// Private integration. Events are edges after acceptance, never key presses.
// A dirty draft uses absolute TDB like a committed node. W8 owns readiness.
export interface LessonSignals {
  scanning: boolean
  draft: Readonly<Burn> | null
  canExecute: boolean
  turnTooLate?: boolean
  newBurn?: boolean
  stationContact?: boolean
  event?: 'added' | 'updated' | 'review' | 'compared' | 'armed' | 'complete' | 'stopped'
}

// Action identifiers let W8 resolve live bindings or point at visible controls.
// No command, binding, input callback or player reference enters this module.
const hints = {
  unsafe: ['dismiss', 'Leave the lesson', 'Start in a stable Earth orbit above the atmosphere.'],
  busy: ['dismiss', 'Your flight plan', 'Skipping the lesson keeps your plan.'],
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
  fuel: [
    'dismiss',
    'Refuel before the burn',
    'Check Flights → Space stations. Keep 20 m/s for thrust and steering.',
  ],
  orbit: ['orbit', 'Dust collected', 'Flight pauses while you plan.'],
  computing: ['wait', 'Wait for the forecast', 'Check the whole path before deciding.'],
  invalid: [
    'flight',
    'Return without executing',
    'This forecast cannot confirm a safe lesson orbit.',
  ],
  edit: [
    'prograde',
    'Set Prograde to 10 m/s',
    'Prograde means forward along your orbit. Watch how the highest point changes.',
  ],
  correct: ['draft', 'Check the highlighted field', 'Change one value at a time.'],
  revise: [
    'draft',
    'Correct the planned burn',
    'Negative Prograde slows the ship. Use +10 m/s and choose Update burn, or Clear all burns.',
  ],
  update: ['addBurn', 'Choose Update burn', 'Check the new forecast before executing.'],
  expired: ['orbit', 'Burn wasn’t armed', 'Open Orbit to plan again at T+60 s.'],
  replan: ['prograde', 'Burn time passed', 'Plan again at T+60 s with Prograde at 10 m/s.'],
  late: [
    'draft',
    'Too late for this burn',
    'Set T+ to 60 s and choose Update burn to allow time to align.',
  ],
  clearPlan: [
    'orbit',
    'Station contact',
    'Clear all burns in Orbit before using Space stations → Move clear.',
  ],
  clearStation: [
    'flight',
    'Move clear of the station',
    'Choose Flights → Space stations → Move clear before replanning.',
  ],
  add: [
    'addBurn',
    'Choose Add burn',
    'T+60 means 60 seconds from now. This previews the burn without using fuel.',
  ],
  compare: ['compare', 'Compare the two orbits', 'Apoapsis (Ap) is the point farthest from Earth.'],
  consent: [
    'execute',
    'Choose Execute next burn when ready',
    'Flight resumes with a countdown. This burn uses fuel and changes your orbit. You can still go to the Moon afterwards. Return to decline.',
  ],
  countdown: ['abortBurn', 'Burn armed', 'Ignition at zero. Steering cancels the burn.'],
  frozen: ['abortBurn', 'Review the paused burn', 'Resume continues guidance. Abort cancels it.'],
  firing: [
    'abortBurn',
    'Engines firing',
    'Δv left is the speed change still to come. Abort stops thrust.',
  ],
  stopped: [
    'orbit',
    'Inspect your orbit',
    'Check your current orbit and remaining fuel before replanning.',
  ],
  review: ['orbit', 'Burn stopped', 'Your plan is intact. Nothing is armed.'],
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

function lessonImpulse(n: Readonly<Burn>) {
  return n.prograde === speed && n.normal === 0 && n.radial === 0
}

function matches(n: Readonly<Burn>, time: number) {
  return n.time === time && lessonImpulse(n)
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

function atEarth(f: Flight) {
  const { primary, ship } = f
  return (
    primary.body.id === 'earth' &&
    ship.frameId === 'earth' &&
    !ship.landed &&
    ship.integrity > 0 &&
    ship.heat < 1 &&
    f.density === 0 &&
    Number.isFinite(f.time) &&
    Number.isFinite(f.altitude) &&
    f.altitude > (primary.body.atmosphere?.top ?? 0) &&
    safe(f.orbit, f)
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

function enoughForLesson({ ship }: Flight) {
  return (
    ship.fuel > 0 && Number.isFinite(ship.fuel) && ship.deltaV >= 20 && Number.isFinite(ship.deltaV)
  )
}

export function createTutorial() {
  let enabled = false
  let disposed = false
  let stage: Stage | null = null
  // A warning can replace the visible hint without reopening the lesson.
  let outcome: 'check' | 'done' | 'stopped' | null = null
  let owner: WeakSet<Session['journal']> | undefined
  let epoch = NaN
  let burnTime = NaN
  let draftEpoch = NaN
  let fuel = 0
  let armed: BurnStatus | null = null
  let accepted: Readonly<Burn> | undefined
  let late = false
  let fired = false
  let retrying = false
  let surveys = -1
  let samples = -1
  let known = false
  let sampled = false
  const schedule = { ignition: 0, duration: 0, mainKg: 0 }
  // Borrowed readout. All apsides are radii from Earth's centre in metres.
  const values = { radius: 0, before: 0, predicted: 0, actual: 0, seconds: 0 }
  let hint: {
    stage: Stage
    action: (typeof hints)[Stage][0]
    title: string
    reason: string
    plan?: ReturnType<typeof plan>
    adjustment: ReturnType<typeof adjustment>
    values: Readonly<typeof values>
  } | null = null

  function reset() {
    owner = undefined
    outcome = null
    draftEpoch = epoch = burnTime = NaN
    accepted = undefined
    armed = null
    late = fired = retrying = false
    hint = null
    stage = null
    surveys = samples = -1
    values.radius = values.before = values.predicted = values.actual = values.seconds = 0
  }

  // Progression owns one journal per flight. Survey identities are appended
  // and a rename cannot change survey credit. Share this lookup with the
  // invitation, including when an undismissed pilot flies independently.
  function survey(j: Session['journal']) {
    if (!owner?.has(j)) {
      reset()
      owner = new WeakSet([j])
    }
    if (j.discoveries.length !== surveys) {
      surveys = j.discoveries.length
      known = j.discoveries.some((d) => d.bodyId === 'earth')
    }
    if (j.sampled.length !== samples) {
      samples = j.sampled.length
      sampled = j.sampled.includes('earth')
    }
  }

  // Saves contain absolute nodes, not lesson provenance. A matching node
  // is only an offer to review. Recheck the scheduled ignition and
  // require a new paused forecast before any lesson can follow an execution.
  function nodeStatus(s: Session, committed = false) {
    if (s.planner?.guidance) return 'guiding'
    const f = s.flight
    const node = f.nodes[0]
    if (!node) return null
    if (
      !sampled ||
      s.autopilot?.engaged ||
      f.target?.body.id !== 'earth' ||
      f.nodes.length !== 1 ||
      !atEarth(f) ||
      !Number.isFinite(node.time) ||
      !(f.ship.deltaV >= 20) ||
      (outcome && (outcome !== 'stopped' || fired || (!committed && node !== accepted)))
    )
      return 'custom'
    if (node.time <= f.time + lead && node.prograde < 0 && node.normal === 0 && node.radial === 0)
      return 'revise'
    if (node.time > f.time + lead || !lessonImpulse(node))
      return committed || node === accepted ? 'correct' : 'custom'
    scheduleBurn(f.ship, node.time, speed, engineExhaust(s.journal.upgrades.engine), 1, schedule)
    // Guidance checks actual pointing and spin through ignition. A fixed
    // alignment allowance here would reject burns the pilot can still fly.
    return (committed || !late || node !== accepted) && schedule.ignition > f.time
      ? 'saved'
      : 'late'
  }

  function plan(s: Session, editing = false) {
    const status = nodeStatus(s)
    if (!status || status === 'guiding') return status
    return !editing && status === 'saved' ? 'saved' : 'custom'
  }

  // Every accepted edit replaces the planner's nodes, even when the
  // replacement has the same components and absolute time.
  function tracked(node: Readonly<Burn>) {
    return node === accepted && matches(node, burnTime)
  }

  function next(s: Session, signal: LessonSignals): Stage {
    const { flight: f, panel, planner } = s
    const { ship, nodes, orbit } = f
    const g = planner?.guidance
    const earth = atEarth(f)
    if (armed) {
      if (
        g === armed &&
        signal.event !== 'stopped' &&
        earth &&
        nodes.length === 1 &&
        tracked(nodes[0]!) &&
        Math.abs(g.requested - speed) < 1e-6
      ) {
        values.seconds = Math.max(0, g.ignition - f.time)
        if (g.phase === 'burning') fired = true
        if (f.paused) return 'frozen'
        return fired ? 'firing' : 'countdown'
      }
      const phase = armed.phase
      late = phase === 'late'
      armed = null
      values.seconds = 0
      if (
        !g &&
        phase === 'complete' &&
        signal.event === 'complete' &&
        fired &&
        earth &&
        !nodes.length &&
        f.time >= burnTime &&
        ship.fuel < fuel &&
        orbit.apoapsis! > values.before
      ) {
        values.actual = orbit.apoapsis!
        outcome = 'check'
        return 'check'
      }
      outcome = 'stopped'
    }
    if (g) {
      if (
        // Execute is itself an explicit pilot command. The comparison
        // button is optional, but the verified forecast and plan are not.
        (stage !== 'compare' &&
          stage !== 'consent' &&
          !(stage === 'review' && retrying && outcome === 'stopped')) ||
        signal.event !== 'armed' ||
        !earth ||
        planner.own ||
        s.autopilot?.engaged ||
        f.time !== epoch ||
        nodes.length !== 1 ||
        !tracked(nodes[0]!) ||
        !(g.ignition > f.time && g.ignition <= burnTime) ||
        !(Math.abs(g.requested - speed) < 1e-6)
      ) {
        // A real execution outside this lesson must not later look like
        // an unflown node which timed out. Keep any verified earlier result.
        if (signal.event === 'armed') {
          // A separate burn also replaces an unfired retry. Its completion
          // must not bring back the earlier partial-thrust warning.
          if (outcome === 'stopped' && !fired) outcome = null
          // A mistaken lesson edit has an identity but no verified time.
          // Keep only that node for correction if the pilot cancels early.
          if (
            Number.isFinite(burnTime) ||
            nodes.length !== 1 ||
            nodes[0] !== accepted ||
            planner.own
          )
            accepted = undefined
          epoch = burnTime = NaN
          late = retrying = false
        }
        if (g.phase === 'burning') accepted = undefined
        return 'busy'
      }
      outcome = null
      fuel = ship.fuel
      armed = g
      values.seconds = g.ignition - f.time
      return 'countdown'
    }
    if (earth && signal.stationContact && (!outcome || outcome === 'stopped'))
      return nodes.length ? 'clearPlan' : 'clearStation'
    // An unfired attempt can be replaced directly, including when the
    // pilot starts typing instead of using Try again. A partial firing
    // still needs a deliberate retry from the new orbit.
    if (outcome === 'stopped' && !fired && !nodes.length && (late || signal.draft)) {
      outcome = null
      accepted = undefined
      // A late turn and an unarmed plan need different explanations
      // even after the node leaves the chart.
      if (!late || f.time < burnTime) {
        burnTime = NaN
        late = false
      }
      retrying = false
    }
    // Leaving a retry preview cancels the comparison, not the aborted
    // burn. Reopening Orbit must verify this exact node and forecast again.
    if (retrying && !outcome && panel !== 'orbit' && nodes.length === 1 && tracked(nodes[0]!))
      outcome = 'stopped'
    // An overdue ignition can still have a future centre time. Let the
    // pilot retime that node, including when guidance could not align.
    if (nodes.length === 1 && panel === 'orbit' && !signal.newBurn) {
      const current = nodeStatus(s)
      const status = current === 'saved' && signal.turnTooLate ? 'late' : current
      const retiming = status === 'saved' && tracked(nodes[0]!)
      // After Abort the saved impulse is still correct. Reset an accidental
      // direction change instead of telling the pilot to change the time.
      if (
        retiming &&
        (retrying || outcome === 'stopped') &&
        signal.draft &&
        !lessonImpulse(signal.draft)
      )
        return 'reset'
      const amend = status === 'revise' || status === 'late' || status === 'correct'
      if (signal.draft && (amend || retiming))
        return recipe(signal.draft, f.time) ? 'update' : 'correct'
      if (amend) return status
    }
    // The pilot can open Orbit directly after Abort, bypassing the lesson
    // button. Keep Review visible, but verify the same paused forecast
    // that the button would show before accepting an explicit Execute.
    if (outcome) {
      if (!earth) return 'unsafe'
      if (outcome === 'stopped') {
        if (panel !== 'orbit') return late ? 'expired' : 'stopped'
        if (signal.draft) return 'reset'
        if (!nodes.length) return 'retry'
        epoch = NaN
        if (!fired && signal.canExecute && plan(s) === 'saved') {
          epoch = f.time
          retrying = true
          if (forecast(s, signal) !== 'compare') epoch = NaN
        }
        return 'review'
      }
      if (nodes.length || signal.draft) return 'busy'
      if (panel === 'orbit') outcome = 'done'
      return outcome
    }
    if (!earth) return 'unsafe'
    return forecast(s, signal)
  }

  function forecast(s: Session, signal: LessonSignals): Stage {
    const { flight: f, panel, planner } = s
    const { primary, nodes, controls: c, orbit } = f
    const chart = panel === 'orbit'
    if (nodes.length && (!chart || nodes.length !== 1 || epoch !== f.time || !tracked(nodes[0]!)))
      return 'busy'
    if (!chart && panel !== 'flight') return 'flight'
    if (!chart && f.paused) return 'pause'
    if (f.target?.body.id !== 'earth') return chart ? 'flight' : 'target'
    if (
      // Orbit pauses the simulation at the committed epoch. The visible
      // rate belongs to the preceding coast. Execute sets the ignition rate.
      (!chart && (f.warp !== 1 || f.rails)) ||
      c.throttle !== 0 ||
      c.pitch !== 0 ||
      c.yaw !== 0 ||
      c.roll !== 0 ||
      c.strafe !== 0 ||
      c.surge !== 0 ||
      c.lift !== 0
    )
      return chart ? 'invalid' : 'coast'

    if (!sampled) {
      if (chart) return 'flight'
      if (f.altitude > baseDustMetres) return 'range'
      if (signal.scanning || s.scanProgress > 0) return 'scanning'
      return known ? 'collect' : 'scan'
    }
    if (!enoughForLesson(f)) return 'fuel'
    const expired = !nodes.length && f.time >= burnTime
    if (!chart) return expired ? 'expired' : 'orbit'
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
    if (!nodes.length) {
      if (!signal.draft) return expired ? 'replan' : 'edit'
      return recipe(signal.draft, f.time) ? 'add' : 'correct'
    }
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
    invitation(s: Session, editing = false) {
      survey(s.journal)
      const existing = plan(s, editing)
      if (existing) return existing
      // Return the HUD to survey or station guidance. An invitation to
      // plan a burn makes no sense on a depleted save. Recheck after service.
      if (!enoughForLesson(s.flight)) return null
      if (sampled) return s.flight.target?.body.id === 'earth' ? 'sampled' : 'retarget'
      return known ? 'surveyed' : 'offer'
    },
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
      survey(s.journal)
      const node = s.flight.nodes[0]
      if (
        !armed &&
        !outcome &&
        accepted &&
        node !== accepted &&
        (node || s.flight.time < burnTime)
      ) {
        accepted = undefined
        burnTime = NaN
      }
      // Reopening Orbit directly can bypass Review saved burn. Only the
      // exact node already admitted by this lesson can resume that way.
      // An explicit Update replaces the node. Only that accepted edit
      // can supersede the identity and timing of a stopped attempt.
      if (
        s.panel === 'orbit' &&
        s.flight.nodes.length === 1 &&
        node &&
        !signal.draft &&
        !signal.stationContact
      ) {
        // Suggest a full minute in the editor. Once committed, the same
        // timing and safety checks apply as for a reopened saved node.
        const added = (stage === 'add' || stage === 'correct') && signal.event === 'added'
        const updated =
          (stage === 'update' || stage === 'correct' || stage === 'reset') &&
          signal.event === 'updated'
        // Updating the tracked burn from a paused countdown cancels the
        // old guidance. Review the new plan from scratch before Execute.
        const rescheduled =
          signal.event === 'updated' &&
          (armed || (stage === 'busy' && draftEpoch === s.flight.time)) &&
          !fired &&
          s.flight.paused &&
          !s.planner?.guidance
        // Keep a mistaken first Add available for the same field corrections
        // as an Update. An unrelated plan has no matching lesson draft.
        const committed = rescheduled || ((added || updated) && draftEpoch === s.flight.time)
        const status = committed ? nodeStatus(s, true) : null
        // A longer delay can enter the lesson window while coasting. Restore
        // only this unfired edit's time. Orbit still has to verify its forecast.
        if (
          node === accepted &&
          !Number.isFinite(burnTime) &&
          !armed &&
          !fired &&
          plan(s) === 'saved'
        )
          burnTime = node.time
        const reopened = !outcome && !Number.isFinite(epoch) && tracked(node)
        if (status === 'correct' || status === 'revise' || status === 'late') {
          // Follow edits to this node, but never reuse the cancelled burn's
          // timing or comparison. Only a verified correction can be tracked.
          accepted = node
          epoch = burnTime = NaN
          late = retrying = false
        }
        if (
          status === 'saved' ||
          ((signal.event === 'review' || reopened) && plan(s) === 'saved')
        ) {
          if (rescheduled) {
            armed = null
            values.seconds = 0
          }
          retrying = outcome === 'stopped' && signal.event === 'review' && !fired
          epoch = s.flight.time
          accepted = node
          burnTime = node.time
          outcome = null
          late = fired = false
        }
      }
      stage = next(s, signal)
      // Reset is still the shortcut for an accidental direction change.
      // Choosing Update instead only counts for the original unfired node.
      const editingRetry = stage === 'reset' && node && tracked(node) && !fired && !signal.newBurn
      // A mistaken burn stays outside the lesson while guidance is active.
      // Only an edit of that same unfired node can cancel it and start over.
      const editingCountdown =
        stage === 'busy' &&
        node &&
        node === accepted &&
        s.panel === 'orbit' &&
        s.flight.paused &&
        s.planner?.guidance &&
        !signal.newBurn
      draftEpoch =
        signal.draft &&
        (stage === 'add' ||
          stage === 'update' ||
          stage === 'correct' ||
          editingRetry ||
          editingCountdown)
          ? s.flight.time
          : NaN
      if (
        !armed &&
        stage !== 'compare' &&
        stage !== 'consent' &&
        !(stage === 'review' && epoch === s.flight.time)
      ) {
        if (stage !== 'computing') epoch = NaN
        if (outcome !== 'check' && outcome !== 'done')
          values.before = values.predicted = values.actual = 0
      }
      const correction = signal.draft ?? node
      const change =
        stage === 'edit' || stage === 'revise' || stage === 'replan'
          ? adjustments.prograde
          : stage === 'late'
            ? adjustments.time
            : stage === 'correct' && correction
              ? adjustment(correction, s.flight.time)
              : undefined
      const currentPlan =
        stage === 'review' ||
        stage === 'stopped' ||
        (stage === 'busy' && (!signal.draft || s.planner?.guidance))
          ? plan(s)
          : null
      if (hint?.stage !== stage || hint.adjustment !== change || hint.plan !== currentPlan) {
        const [action, title, reason] =
          hints[stage === 'stopped' && currentPlan === 'saved' ? 'review' : stage]
        hint = {
          stage,
          action,
          title: stage === 'correct' && change ? change.title : title,
          reason: stage === 'correct' && change ? change.reason : reason,
          plan: currentPlan,
          adjustment: change,
          values,
        }
        if (stage === 'late' && signal.turnTooLate) hint.title = 'Not enough time to turn'
        if (stage === 'expired' && late) hint.title = 'Too late to line up'
      }
      return hint
    },
    stats: () => ({ enabled, stage: stage ?? '', armed: !!armed, fired, disposed }),
    dispose() {
      reset()
      enabled = false
      disposed = true
    },
  }
}
