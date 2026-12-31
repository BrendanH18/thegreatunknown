import { retiring } from '../../tools/flight/orbit-transfer/index'
import { defaultSettings } from '../core'
import { mergeSettings, resolveBindings, storedSettings } from '../core/settings'
import type {
  Action,
  AutopilotRequest,
  Binding,
  Body,
  CockpitAudio,
  Controls,
  Dispatch,
  Flight,
  Input,
  Journal,
  OrbitReading,
  Panel,
  Progression,
  Session,
  Settings,
  Stats,
  View,
} from '../core/contracts'
import { autopilotFirst, engagementNotice } from './autopilot'
import { deviceAllowed } from './deviceAllowed'
import { groundAhead } from '../core/landing'
import { missionPlans } from '../core/missions'
import { burnArmed, flightWarning } from '../game/guide'
import type { Helm } from '../core/takeover'
import { needsSurveyTurn, surveyWarpLimit } from '../game/missionBearing'
import { inOrbit } from '../game/missionOrbit'
import { targetName } from '../game/targetName'
import { frameBlocker } from './frameVisibility'
import { flightLesson, type LessonCampaign } from './lesson'
import { localRange } from '../ui/landingRisk'
import { zeroControls } from './telemetry'
import { inner, norm } from '../physics/vectors'
import { groundReason, warpRates, type Ticks } from './ticks'

const defaultKeys = defaultSettings().bindings
const keys = Object.keys(defaultKeys) as Binding[]
const axes = Object.keys(zeroControls()) as (keyof Controls)[]
const maxPitch = (89 * Math.PI) / 180
const pausedHold = 'Heading holds locked while paused'
const landingHold = 'Landing controls active · Heading holds off'
const trimmedHold = 'Heading holds off · Try Stop rotation'
const levelNotice = 'Level on · Throttle unchanged'
const trimNotice = 'Manual · Throttle set · Cut stops thrust'
const escapePrompt = 'Leaving moon · Press again to warp'
const groundPrompt = groundAhead + ' · Press again to warp'
const grazingPrompt = groundAhead + ' · Thrust away from the surface'
const thrustPrompt = groundAhead + ' · No warp under thrust'
const cutFirst = 'Cut landing controls before '
const assistLock = 'Landing controls · Warp locked at 1×'
const steeringLock = 'Release flight controls to warp'

function applyPatch(before: Settings, patch: Partial<Settings>): Settings | null {
  const next = { ...before, ...patch }
  if (
    !['low', 'medium', 'high', 'ultra'].includes(next.preset) ||
    !['standard', 'colorblind'].includes(next.palette) ||
    typeof next.subtitles !== 'boolean' ||
    typeof next.reducedMotion !== 'boolean' ||
    !Number.isFinite(next.scale + next.fov + next.volume) ||
    !(
      next.scale >= 0.5 &&
      next.scale <= 2 &&
      next.fov >= 30 &&
      next.fov <= 120 &&
      next.volume >= 0 &&
      next.volume <= 1
    )
  )
    return null
  if (patch.bindings) {
    const codes = new Set([undefined, ...Object.values(defaultKeys)])
    if (keys.some((name) => !codes.has(patch.bindings![name]))) return null
    next.bindings = resolveBindings(patch.bindings)
  }
  return next
}

interface IO {
  input: Input
  audio: CockpitAudio
  game: Progression
  settings: Settings
  qualityNotice?(): string
  isolated: boolean
  entryInstrument?: boolean
  campaign?: LessonCampaign
  store(s: Settings): boolean
  focus(): void
  diagnostics(): Record<string, Stats>
}

export function createActions(t: Ticks, io: IO) {
  const { input, audio, game, settings, isolated } = io
  const extra = zeroControls()
  const controls = t.nav.controls
  const keyboard = zeroControls()
  const look = { yaw: 0, pitch: 0 }
  const framing = { revision: 0, id: null as string | null }
  let frameMessage = ''
  let frameTime: number | undefined
  const session = {
    flight: t.present(0),
    planner: t.planning.display,
    ...(t.autopilot && { autopilot: t.autopilot.display }),
    view: 'chase' as View,
    trayInstruments: false,
    panel: 'flight' as Panel,
    settings,
    journal: game.journal as Journal,
    scanProgress: 0,
    surveySave: undefined as Session['surveySave'],
    saveWhen: undefined as Session['saveWhen'],
    message: '',
    messageIsStatus: false,
    assignment: '',
    reading: false,
    firstBearing: null as OrbitReading | null,
    debug: null as Record<string, Stats> | null,
  }
  const lesson =
    io.campaign && !isolated && session.journal.mode === 'sol'
      ? flightLesson(t, game, session, io.campaign)
      : undefined
  let info = false
  let debugIn = 0
  let timeout = 0
  let refusal: string | null = null
  let restorePause = false
  let escapeNoticeFor: OrbitReading | null = null
  let disposed = false
  let thermalIn = 0
  let status = ''
  let warning = ''
  /** Remember even a brief touch. A thrust tap must also release trim. */
  let pressed: keyof Controls | null = null

  // A tap on thrust must not take a landing, a descent or a set throttle
  // from the pilot. Near the ground that holds for any computer. Away from
  // it, thrust answers at once.
  function carrier(): string {
    const { landing, autopilot } = t
    if (landing?.helm) return landing.helm
    const program = autopilot?.engaged && autopilot.display.request?.program
    if (program === 'descend') return program
    if (!program && !t.planning.display.guidance) return ''
    const { clearance, altitude } = session.flight
    if (!landing?.local && (clearance ?? altitude) >= localRange) return ''
    return program || 'guidance'
  }
  let orders = 0
  let halted = false
  function helm(): Helm {
    const { nav, ship, ports, landing } = t
    const halt = !!(
      nav.paused ||
      t.endCause ||
      ship.landed ||
      ports?.active ||
      landing?.field.display
    )
    if (halt !== halted) orders++
    halted = halt
    return { who: halt ? '' : carrier(), watch: orders + (landing?.orders ?? 0) }
  }

  function release() {
    orders++
    t.landing?.field.release()
    t.ports?.release()
    for (const axis of axes) extra[axis] = keyboard[axis] = controls[axis] = 0
    pressed = null
    input.rebind(settings.bindings)
  }
  // Until storage works again, keep the local edits relative to the last
  // device settings so another tab's unrelated changes can still come in.
  let unsavedSince: Settings | undefined
  function applySettings(next: Settings) {
    const rebind = keys.some((key) => settings.bindings[key] !== next.bindings[key])
    Object.assign(settings, next)
    if (rebind) release()
  }
  function syncSettings(next: Settings) {
    if (!unsavedSince) return applySettings(next)
    // The other tab's newer edits take precedence, including both ends
    // of a key swap. Keep our failed edits to everything else.
    applySettings(mergeSettings(unsavedSince, next, settings))
    unsavedSince = next
  }
  function note(text: string, cue: Parameters<CockpitAudio['cue']>[0] = 'select', seconds = 4) {
    timeout = seconds
    session.message = text
    session.messageIsStatus = false
    audio.cue(cue)
  }
  function refuse(reason: string) {
    refusal = reason
    note(reason, 'alert')
  }
  /** Stopping dead on a nearly level pass drops the ship onto the ground
   * before the burn is over. A little height clears it. */
  function grazing() {
    const { position, velocity } = t.ship
    return inner(position, velocity) > (-norm(position) * norm(velocity)) / 10
  }
  function steering() {
    return pressed !== null || axes.some((axis) => extra[axis] || keyboard[axis])
  }
  function checkSurveyCoast() {
    const first = session.firstBearing
    if (!first) {
      // Taking the second reading or filing it does not change the fall.
      // Protect the rest of this pass, including after a reload. An old
      // report must not limit a later trip or an outbound escape.
      const ledger = t.missions?.ledger
      const order = ledger?.active
      const last = order?.kind === 'baseline' ? order : ledger?.reports.at(-1)
      const second = last?.kind === 'baseline' ? last.proofs[1] : undefined
      if (second?.type !== 'reading' || second.bodyId !== t.ship.frameId) return Infinity
      const flight = t.current()
      const { period } = flight.orbit
      if (!period || flight.time - second.time >= period) return Infinity
      const limit = surveyWarpLimit(flight, second)
      return limit === 'escape' ? Infinity : limit
    }
    // A vertical launch may leave a moon before the planned turn. Give the
    // pilot one chance to brake, then honour a deliberate outbound coast.
    const limit = surveyWarpLimit(t.current(), first)
    if (limit !== 'escape') {
      escapeNoticeFor = null
      return limit
    }
    if (escapeNoticeFor === first) return 100
    escapeNoticeFor = first
    return 'escape'
  }
  // Level or trim can leave too little power to slow a descent. Keep
  // the acknowledgement for the deck, but let the HUD show the danger
  // immediately. The state and throttle gauges confirm the command.
  function landingStatus(text: string, cue: 'select' | 'alert' = 'select') {
    note(text, cue)
    session.messageIsStatus = true
  }
  function pause(value: boolean) {
    release()
    if (value) {
      if (game.scanProgress) note('Scan cancelled · paused')
      game.act({ type: 'pause' }, t.current())
    }
    t.pause(value)
  }
  function panel(name: Panel) {
    if (name === session.panel) name = 'flight'
    if (
      name !== 'flight' &&
      name !== 'settings' &&
      name !== 'system' &&
      name !== 'orbit' &&
      !(name === 'galaxy' && !isolated) &&
      !(name === 'autopilot' && t.autopilot) &&
      !(name === 'missions' && io.campaign && t.missions && t.landing && t.ports) &&
      !(
        io.campaign &&
        (name === 'menu' || name === 'codex' || name === 'upgrades' || name === 'account')
      )
    )
      return note('This chart is unavailable in this build', 'alert')
    session.message = ''
    if (session.panel === 'orbit') t.planning.close()
    if (session.panel === 'autopilot') quote(null)
    if (name === 'flight') {
      if (session.panel !== 'flight') pause(restorePause)
      io.focus()
    } else if (session.panel === 'flight') {
      restorePause = t.nav.paused
      pause(true)
    }
    session.panel = name
    if (name === 'orbit') t.planning.project(t.current().time)
    audio.cue('select')
  }
  let idle: number | undefined
  function cancelEstimate() {
    if (idle !== undefined) cancelIdleCallback(idle)
    idle = undefined
  }
  // Offer one extra slice between frames when the browser says there
  // is slack. The per-frame slice still makes progress without idle time.
  function idleEstimate() {
    const computer = t.autopilot
    if (
      idle !== undefined ||
      typeof requestIdleCallback !== 'function' ||
      computer?.display.draft?.state !== 'computing'
    )
      return
    idle = requestIdleCallback((deadline) => {
      idle = undefined
      const available = deadline.timeRemaining() - 1
      if (available >= 1 && !disposed && session.panel === 'autopilot' && t.nav.paused)
        computer.estimate(available)
    })
  }
  function quote(request: AutopilotRequest | null) {
    cancelEstimate()
    t.autopilot?.quote(request, t.current().time, game.journal.upgrades.engine)
    if (request) idleEstimate()
  }
  /** Whether the ship can do without its engine: in orbit, or while it still
   * climbs above the terrain and air. A plan may be what takes it to orbit. */
  function coasts(flight: Flight) {
    const { altitude, primary, reliefBound } = flight
    const clear = altitude > Math.max(primary.body.atmosphere?.top ?? 0, reliefBound ?? 0)
    // A hover drifts up a little too. Ask for half a minute before the ship falls.
    const pull = primary.body.mu / norm(t.ship.position)
    const rising = inner(t.ship.position, t.ship.velocity) > 30 * pull
    return inOrbit(flight) || (rising && clear)
  }
  function assistRefusal(plan: string, climb = false) {
    const flight = t.current()
    // To orbit finishes by itself, and can't start again at speed.
    if (t.landing?.ascending) return 'Landing controls are climbing · Wait for orbit'
    if (coasts(flight)) return cutFirst + plan
    // Small moons have no room for To orbit. Elsewhere it takes over from a
    // low hover, and from nothing faster or higher.
    const small = needsSurveyTurn(flight)
    if (climb && !small) return 'Landing controls are flying · From a low hover, use To orbit'
    return `Landing controls are flying · ${small ? 'Climb clear' : 'Reach orbit'} before ${plan}`
  }
  function engage(request: AutopilotRequest, target?: string) {
    const { autopilot } = t
    if (!autopilot || (session.panel !== 'flight' && session.panel !== 'autopilot'))
      return note('Use the autopilot panel in free flight', 'alert')
    if (t.landing?.assisted)
      return note(assistRefusal('starting the autopilot', request.program === 'ascend'), 'alert')
    const issue = autopilot.engage(request, t.current().time)
    if (issue) return note(issue, 'alert')
    if (
      target !== undefined &&
      target !== t.nav.target &&
      t.current().sources.some((b) => b.frame.id === target)
    ) {
      t.select(target)
      game.act({ type: 'target', id: target }, t.current())
    }
    if (session.panel === 'autopilot') {
      restorePause = false
      panel('flight')
    } else release() // A key still held down is not a wish to take over.
    note(autopilot.message())
  }
  function describeFrame(flight: Flight) {
    function label(body: Body) {
      const alias = game.journal.discoveries.find((d) => d.bodyId === body.id)?.name
      return alias ? targetName(body, alias, flight.sources) : body.name
    }
    const name = label(flight.target!.body)
    const blocker = frameBlocker(flight)
    return blocker ? name + ' is behind ' + label(blocker) : 'Camera facing ' + name
  }
  function view(mode: View) {
    if (mode === 'photo') return note('Photo mode is unavailable in this build', 'alert')
    if (framing.id && session.message === frameMessage) session.message = ''
    framing.id = null
    look.yaw = look.pitch = 0
    session.view = mode
    audio.cue('select')
  }

  const dispatch: Dispatch = (a: Action) => {
    if (disposed) return
    if (a.type === 'collect' && t.landing?.field.display && !t.ports?.active) {
      if (!t.nav.paused && session.panel === 'flight') t.landing.command({ type: 'sample' })
      return
    }
    if (t.landing?.field.display || t.ports?.active) {
      switch (a.type) {
        case 'control':
          return
        case 'view':
          return view('chase')
        case 'cycleView':
        case 'frameTarget':
        case 'hold':
        case 'warp':
        case 'faster':
        case 'slower':
        case 'scan':
        case 'collect':
        case 'execute':
        case 'engage':
        case 'burn':
          return note(
            t.ports?.active
              ? t.ports.attached
                ? 'Depart the station first'
                : 'Close station controls first'
              : 'Board the ship to use flight controls',
            'alert',
          )
      }
    }
    if (isolated && !deviceAllowed(a))
      return note('New flights, saves and jumps are disabled during this test', 'alert')
    const planning = t.planning
    if (a.type === 'quote') {
      if (session.panel === 'autopilot') quote(a.request)
      return
    }
    if (a.type === 'engage') return engage(a.request, a.target)
    if (a.type === 'abortBurn' || a.type === 'disengage') {
      orders++
      // A deferred Approach has no control of the ship yet. Cancel it even
      // when X should leave paused trim alone or abort a separate countdown.
      const cancelled = t.landing?.cancelApproachCheck()
      const engaged = t.autopilot?.engaged
      const keepTrim =
        a.type === 'abortBurn' && t.nav.paused && !planning.display.guidance && !engaged
      if (t.landing?.assisted && !keepTrim) {
        t.landing.command({ type: 'cut' })
        extra.throttle = 0
        return landingStatus('Landing controls released · engines off', 'alert')
      }
      if (engaged || (planning.display.guidance && a.type === 'abortBurn')) {
        if (engaged) t.autopilot!.disengage()
        else planning.cancel()
        if (session.panel === 'orbit') planning.project(t.current().time)
        note(engaged ? t.autopilot!.message() : planning.message(), 'alert')
        // The disappearing Abort button must not retain keyboard or pad focus.
        if (lesson && session.panel === 'flight' && io.campaign?.live) io.focus()
      } else if (cancelled) {
        // Let the deck retire its HUD reminder immediately on a retry.
        timeout = 0
        audio.cue('alert')
      }
      return
    }
    if (a.type === 'panel') return panel(a.panel)
    if (a.type === 'execute' || a.type === 'burn') {
      const chart = session.panel === 'orbit'
      if (
        (!chart && a.type === 'burn') ||
        t.contact ||
        t.destroyed ||
        t.ship.landed ||
        t.landing?.local
      )
        return refuse('Use the orbit planner in free flight')
      if (t.landing?.assisted) return refuse(assistRefusal('planning a burn'))
      // Only the engine holds the ship up in a descent, a hover or a climb.
      const auto = t.autopilot?.display
      const program = auto?.phase === 'steering' && auto.request?.program
      if (auto && (program === 'descend' || program === 'ascend'))
        return refuse(autopilotFirst(auto))
      // The key alone never arms a burn that the pilot has not just reviewed.
      if (!chart)
        return refuse(
          auto?.engaged
            ? autopilotFirst(auto, 'to fly your own burn')
            : planning.display.guidance
              ? 'Burn already armed'
              : t.nav.nodes.length
                ? 'Open Orbit to review and execute your burn'
                : 'Plan a burn in Orbit first',
        )
      if (a.type === 'burn') {
        const plan = t.nav.nodes
        const issue = planning.edit(a.nodes, t.current().time)
        // Any accepted edit replaces the list, and takes the ship back.
        const aborted = issue || planning.message()
        if (t.nav.nodes !== plan) t.autopilot?.disengage(issue || undefined)
        const stopped = t.autopilot?.message() || aborted
        // An accepted edit can also end a countdown. Publish the changed
        // node before showing that notice, never a rejected or spent burn.
        if (!issue && a.nodes.length === 1 && t.nav.nodes !== plan && plan.length <= 1)
          lesson?.changed(plan.length ? 'updated' : 'added')
        if (stopped) return note(stopped, 'alert')
        return note(a.nodes.length ? 'Plan updated · no burn armed' : 'Plan cleared')
      }
      // The chart shows the computer's own burn while it flies it.
      if (auto && t.autopilot?.busy && planning.display.guidance)
        return refuse(autopilotFirst(auto, 'to plan your own burn'))
      const coast = planning.display.coastRate
      const issue = planning.arm(t.current().time, game.journal.upgrades.engine)
      if (issue) return note(issue, 'alert')
      t.autopilot?.drop()
      // Select the advertised rate once. A pilot slowdown or a safety
      // stop must never be undone by the next tick.
      if (coast > 1 && !t.warp(coast)) {
        planning.cancel('cancelled · unsafe to coast')
        planning.project(t.current().time)
        return note(planning.message(), 'alert')
      }
      restorePause = false
      panel('flight')
      lesson?.changed('armed')
      return note(coast > 1 ? 'Burn armed · alignment and thrust at 1×' : burnArmed)
    }
    if (a.type === 'settings') {
      const updated = applyPatch(settings, a.patch)
      if (!updated) return note('Invalid flight settings', 'alert')
      // A storage event may still be queued. Resolve the older changes
      // first, then apply only what the pilot has just edited.
      const device = !isolated && storedSettings()
      const base = device && unsavedSince ? mergeSettings(unsavedSince, device, settings) : device
      const next = base ? mergeSettings(settings, updated, base) : updated
      if (!isolated && !io.store(next)) {
        unsavedSince = device || unsavedSince || { ...settings }
        applySettings(next)
        note('Settings changed for this flight only', 'alert')
      } else {
        unsavedSince = undefined
        applySettings(next)
      }
      return
    }
    if (
      session.panel !== 'flight' &&
      !(
        (session.panel === 'codex' || session.panel === 'upgrades') &&
        (a.type === 'upgrade' || a.type === 'rename')
      ) &&
      !(
        (session.panel === 'system' ||
          session.panel === 'orbit' ||
          session.panel === 'autopilot') &&
        a.type === 'target'
      )
    )
      return
    switch (a.type) {
      case 'control': {
        if (!t.nav.paused && axes.includes(a.axis) && Number.isFinite(a.value)) {
          extra[a.axis] = Math.max(a.axis === 'throttle' ? 0 : -1, Math.min(1, a.value))
          if (extra[a.axis] && pressed !== 'throttle') pressed = a.axis
        }
        return
      }
      case 'pause':
        if (t.endCause) return
        pause(!t.nav.paused)
        audio.cue('select')
        return
      case 'debug':
        info = !info
        debugIn = 0
        return
      case 'look':
        if (Number.isFinite(a.yaw + a.pitch)) {
          look.yaw = (look.yaw + a.yaw) % (2 * Math.PI)
          look.pitch = Math.min(maxPitch, Math.max(-maxPitch, look.pitch + a.pitch))
        }
        return
      case 'frameTarget': {
        const flight = t.current()
        const { target } = flight
        if (!target) return note('Select a body to frame', 'alert')
        framing.id = target.body.id
        framing.revision++
        look.yaw = look.pitch = 0
        session.view = 'chase'
        frameTime = flight.time
        frameMessage = describeFrame(flight)
        return note(frameMessage)
      }
      case 'cycleView':
        return view(session.view === 'chase' ? 'cockpit' : 'chase')
      case 'recenter':
        return view(session.view)
      case 'view':
        return view(a.view)
      case 'slower':
      case 'faster':
      case 'warp': {
        const i = warpRates.findIndex((x) => x === t.nav.warp)
        const rate = a.type === 'warp' ? a.factor : warpRates[i + (a.type === 'faster' ? 1 : -1)]
        if (t.autopilot?.engaged && !t.nav.paused) {
          const fast = t.autopilot.display.fastCoast
          const cap = t.autopilot.limit(a.type === 'warp' ? a.factor : a.type)
          if (cap === null) return
          if (a.type === 'slower' && (fast === 'active' || fast === 'armed'))
            return note('Fast coasts off · Warp limit ' + cap + '×')
          if (t.autopilot.display.fastCoast === 'active')
            return note('Fast coasts on · Decrease time warp to cancel')
          return note(cap > 1 ? 'Autopilot · warp up to ' + cap + '×' : 'Autopilot · stays at 1×')
        }
        if (rate === undefined) return
        if (rate > 1 && t.inGas()) return refuse('Atmosphere · time warp locked at 1×')
        if (rate > 1 && planning.display.guidance && !planning.display.coasting) {
          const phase = planning.display.guidance.phase
          const status =
            phase === 'burning'
              ? 'Firing'
              : phase === 'waiting'
                ? 'Waiting for ignition'
                : 'Aligning'
          return refuse(status + ' · time warp locked at 1×')
        }
        if (rate > 1 && planning.coastLeft(t.current().time) <= 0)
          return refuse('Approaching burn · execute or clear the plan')
        // An unavailable rate must not count as accepting the risk of escape.
        if (t.nav.paused) return refuse('Warp unavailable')
        if (rate > 1 && t.landing?.assisted) return refuse(assistLock)
        let surveying = false
        if (rate > 1 && !planning.display.guidance) {
          if (session.firstBearing && t.landing?.local)
            return refuse('Landing gear · Warp locked at 1×')
          if (session.firstBearing && steering()) return refuse(steeringLock)
          const limit = checkSurveyCoast()
          if (limit === 'escape') return refuse(escapePrompt)
          if (rate > limit) return refuse('Check survey path · Warp limit ' + limit + '×')
          surveying = limit !== Infinity
        }
        // Slow once before solid ground. Then honour a deliberate fall.
        const ground = rate > 1 && !surveying && t.groundAhead()
        // Thrust starts a new fall on every tick, so another press can't confirm it.
        if (ground === 'warn') return refuse(t.nav.controls.throttle ? thrustPrompt : groundPrompt)
        if (ground && rate > 100) return refuse(groundAhead + ' · Warp limit 100×')
        const hold = t.ship.hold
        if (!t.warp(rate, true)) return refuse('Warp unavailable')
        // The next press can succeed before the earlier alert expires.
        // Leave unrelated notices (e.g. survey progress) alone.
        if (session.message === refusal) {
          session.message = ''
          timeout = 0
        }
        refusal = null
        if (t.ship.hold !== hold)
          return note(
            'Attitude hold released · ' + (rate >= 1000 ? 'Kepler coast' : 'Manual control'),
          )
        // A message takes the place of an impact warning.
        if (rate >= 1000 && !flightWarning(t.current()))
          note('Coasting on Kepler orbits · thrust returns to 1×')
        else audio.cue('select')
        return
      }
      case 'target': {
        if (a.id !== null && !t.current().sources.some((b) => b.frame.id === a.id))
          return note('No such target', 'alert')
        const progress = game.scanProgress
        t.select(a.id)
        game.act(a, t.current())
        lesson?.scanning()
        if (session.panel === 'orbit') planning.project(t.current().time)
        const stopped = planning.message()
        if (stopped) return note(stopped, 'alert')
        if (progress && !game.scanProgress) return note('Scan cancelled · target changed')
        session.message = ''
        audio.cue('select')
        return
      }
      case 'hold': {
        if (t.nav.paused) return note(pausedHold, 'alert')
        const landing = t.landing
        if (landing?.assisted) {
          // Only manual trim can opt into Level. An orbital hold would
          // release the landing controls, even with the deck closed.
          if (!landing.trimmed) return landingStatus(landingHold, 'alert')
          const display = landing.view()
          if (
            !display?.canFly ||
            display.phase === 'preparing' ||
            display.settling ||
            t.ship.landed
          )
            return landingStatus(landingHold, 'alert')
          if (a.hold !== 'damp') return landingStatus(trimmedHold, 'alert')
          landing.command({ type: 'mode', mode: 'level' })
          return landingStatus(levelNotice)
        }
        if (!t.hold(a.hold)) return note('Attitude hold unavailable', 'alert')
        const aborted = planning.message()
        const stopped = t.autopilot?.message() || aborted
        return stopped ? note(stopped, 'alert') : note('Attitude · ' + a.hold)
      }
      case 'scan':
      case 'collect':
      case 'rename':
      case 'upgrade': {
        const engine = game.journal.upgrades.engine
        const outcome = game.act(a, t.current())
        if (a.type === 'scan') lesson?.scanning()
        if (outcome.accepted && game.journal.upgrades.engine !== engine) {
          t.refresh(game.journal.upgrades.engine)
          t.synchronize()
        }
        return note(
          outcome.message,
          !outcome.accepted ? 'alert' : a.type === 'scan' ? 'scan' : 'select',
        )
      }
      default:
        return note('Command unavailable in this build', 'alert')
    }
  }

  function step(dt: number) {
    if (disposed) return
    // read() may itself dispatch a gamepad pause or open a panel.
    if (!t.ports?.active || t.nav.paused) input.read(keyboard)
    if (t.nav.paused) return
    const outside = !!t.landing?.field.display || !!t.ports?.active
    let override = !outside && pressed !== null
    for (const axis of axes) {
      if (outside) {
        controls[axis] = 0
        continue
      }
      const value = extra[axis] + keyboard[axis]
      if (extra[axis] || keyboard[axis]) override = true
      controls[axis] = Math.max(axis === 'throttle' ? 0 : -1, Math.min(1, value))
    }
    if (override && t.landing?.override(pressed === 'throttle')) landingStatus(trimNotice)
    pressed = null
    if (override && (t.autopilot?.engaged || t.planning.display.guidance)) {
      const throttle = controls.throttle
      if (t.autopilot?.engaged) t.autopilot.disengage()
      else t.planning.cancel('aborted by pilot')
      controls.throttle = throttle
    }
    const automatic = t.autopilot?.engaged
    const guiding = t.planning.display.guidance !== null
    const drops = t.stats().warpDrops
    const supported = t.ship.landed
    if (!automatic && !guiding && t.nav.warp > 1) {
      const limit = checkSurveyCoast()
      if (limit !== Infinity) t.acceptGround()
      if (limit === 'escape') {
        if (t.warp(1)) note('Leaving moon · Check survey path', 'alert')
      } else if (t.nav.warp > limit && t.warp(limit)) {
        const advice =
          limit === 1 && !session.firstBearing ? 'Prepare to land' : 'Check survey path'
        note('Back to ' + limit + '× · ' + advice, 'alert')
      }
    } else if (
      automatic ||
      guiding ||
      override ||
      supported ||
      t.landing?.assisted ||
      !session.firstBearing
    ) {
      escapeNoticeFor = null
    }
    t.tick(dt, game.journal.upgrades.engine, game.journal.upgrades.shield)
    if (guiding) lesson?.guidance()
    // Thrust held through a touchdown was not meant for the next launch. Wait
    // for firm support. A ship that bounces still needs it to climb away.
    if (!supported && t.ship.landed) {
      input.cut?.()
      extra.throttle = 0
    }
    const message = t.planning.message()
    const report = t.autopilot?.message()
    const thermal = t.entry.read()
    const previousWarning = warning
    warning = thermal.hullWarning === 'damaging' ? 'Hull damage' : thermal.shieldWarning
    if (t.endCause) {
      release()
      note(t.endCause, 'alert')
    } else if (t.stats().reason === 'station contact') {
      release()
      note(
        t.nav.nodes.length
          ? 'Station contact · Orbit → Clear all burns before Move clear'
          : 'Station contact · Thrust off · Space stations → Move clear',
        'alert',
      )
    } else if (supported !== t.ship.landed) {
      note(t.ship.landed ? 'Touchdown · stable support' : 'Liftoff · powered ascent', 'select')
    } else if (message) note(message, message.startsWith('Burn complete') ? 'select' : 'alert')
    else if (report) note(report, t.autopilot!.cue)
    else if (warning && warning !== previousWarning) {
      thermalIn = 0
      note(warning === 'Hull damage' ? warning : 'Heat shield · ' + warning, 'alert')
    } else if (t.stats().warpDrops !== drops && (!automatic || t.stats().reason === 'atmosphere')) {
      const text = 'Back to 1× · ' + t.stats().reason
      if (t.stats().reason === groundReason) refuse(grazing() ? grazingPrompt : text)
      else note(text)
    }
  }

  function present(alpha: number, seconds: number, trayInstruments = false): Session {
    if (session.panel === 'orbit') t.planning.slice(game.journal.upgrades.engine)
    if (session.panel === 'autopilot') {
      t.autopilot?.estimate()
      idleEstimate()
    }
    const count = game.journal.discoveries.length
    const previousData = game.journal.data
    const progress = game.scanProgress
    const revision = t.missions?.revision
    if (!io.campaign || io.campaign.live) game.advance(t.current(), t.ports?.frozen ? 0 : seconds)
    lesson?.advanced(seconds)
    timeout -= seconds
    if (
      (!t.autopilot?.engaged && session.message.startsWith(engagementNotice)) ||
      (session.message === escapePrompt && (t.nav.warp > 1 || !escapeNoticeFor)) ||
      (session.message === assistLock && !t.landing?.assisted) ||
      (session.message === groundPrompt && (t.landing?.assisted || t.nav.controls.throttle)) ||
      (session.message.startsWith(cutFirst) && (t.landing?.ascending || !coasts(t.current()))) ||
      (session.message === thrustPrompt && !t.nav.controls.throttle) ||
      (session.message === steeringLock && !steering()) ||
      (session.message === pausedHold && !t.nav.paused) ||
      (session.message === landingHold && (t.nav.paused || !t.landing?.assisted)) ||
      (session.message === levelNotice && (t.nav.paused || t.landing?.view()?.mode !== 'level')) ||
      ((session.message === trimmedHold || session.message === trimNotice) &&
        (t.nav.paused || !t.landing?.trimmed))
    )
      timeout = 0
    if (timeout <= 0) {
      if (io.entryInstrument || (thermalIn -= seconds) <= 0) {
        thermalIn = 0.25
        const thermal = t.entry.read()
        status = ''
        if (t.entry.sample().bodyId || thermal.heat > 0.01) {
          status = t.entry.sample().bodyId
            ? thermal.proxy
              ? 'Drag · Earth heat proxy'
              : 'Drag · no lift'
            : 'Cooling'
          // The dedicated instrument owns the live values and rounds them
          // together. Keep the slower numeric fallback for other callers.
          if (!io.entryInstrument)
            status +=
              ' · ' +
              Math.round(thermal.temperatureK) +
              ' K · Shield ' +
              thermal.shieldKg.toFixed(1) +
              ' kg · Hull ' +
              Math.ceil(100 * thermal.integrity) +
              '%'
        }
      }
      session.message = t.endCause || status || t.landing?.reminder || ''
      session.messageIsStatus = session.panel === 'flight' && !t.endCause && !!session.message
    }
    if (session.panel === 'settings' && timeout <= 0) session.message = io.qualityNotice?.() ?? ''
    if (game.journal.discoveries.length > count) {
      const d = game.journal.discoveries[count]!
      const body = t.current().target?.body
      const detail = body && d.bodyId === body.id ? ' · ' + Math.round(body.temperature) + ' K' : ''
      note(d.name + detail + ' · +' + (game.journal.data - previousData) + ' data', 'discovery')
    } else if (progress && !game.scanProgress) {
      if (game.readingFeedback)
        note(game.readingFeedback, revision !== t.missions?.revision ? 'discovery' : 'alert')
      else note('Scan cancelled · out of range', 'alert')
    }
    const order = t.missions?.ledger.active
    session.reading =
      !!order &&
      order.bodyId === t.nav.target &&
      missionPlans[order.kind].steps[order.proofs.length] === 'reading'
    const first = order?.proofs[0]
    session.firstBearing =
      order?.kind === 'baseline' && order.proofs.length === 1 && first?.type === 'reading'
        ? first
        : null
    session.flight = t.present(alpha)
    session.trayInstruments =
      trayInstruments && session.view === 'cockpit' && session.panel === 'flight'
    // The camera takes its bearing once, from the first presented pose.
    // At high warp this can be far from the tick that received the command.
    if (frameTime !== undefined) {
      if (
        session.flight.time !== frameTime &&
        session.flight.target?.body.id === framing.id &&
        session.message === frameMessage
      )
        session.message = frameMessage = describeFrame(session.flight)
      frameTime = undefined
    }
    session.scanProgress = game.scanProgress
    if (!info) session.debug = null
    else if ((debugIn -= seconds) <= 0) {
      debugIn = 0.25
      session.debug = {
        ...io.diagnostics(),
        ticks: t.stats(),
        air: t.entry.stats(),
        forecast: t.planning.stats,
        ...(t.autopilot && { autopilot: t.autopilot.stats }),
        input: input.stats(),
        audio: audio.stats(),
        game: game.stats(),
      }
    }
    audio.update(session, seconds)
    return session
  }

  return {
    dispatch,
    syncSettings,
    helm,
    lesson: lesson?.render,
    note,
    /** A refused warp, burn, station, photograph or Observatory request. The landing deck shows these too. */
    refuse,
    pause,
    step,
    present,
    release,
    // A panel can mask a user pause. Never unpause the real flight to compute a quote.
    preview: () => ({
      ...t.current(),
      paused: session.panel === 'galaxy' ? restorePause : t.nav.paused,
      ...(t.autopilot?.engaged && { autopilotCap: t.autopilot.display.cap }),
    }),
    prepareJump() {
      // The atlas keeps its pause. Also limit the next automatic coast tick,
      // or it can immediately override 1× when the pilot cancels and returns.
      if (disposed || session.panel !== 'galaxy' || !t.nav.paused || !t.warp(1)) return
      if (t.autopilot?.engaged) t.autopilot.limit(1)
      t.nav.rails = false
      restorePause = false
    },
    look,
    framing,
    read: (): Session => session,
    // The surface deck replaces the ordinary flight log.
    landingHint() {
      const { message } = session
      if (t.nav.paused) return message === pausedHold ? message : ''
      if (message === refusal) return message
      if (message === trimmedHold || message === trimNotice)
        return t.landing?.trimmed ? message : ''
      return message === landingHold || message === levelNotice ? message : ''
    },
    assign(hint: string) {
      session.assignment = hint
    },
    watchSurveySave(
      read: NonNullable<Session['surveySave']>,
      when: NonNullable<Session['saveWhen']>,
    ) {
      session.surveySave = read
      session.saveWhen = when
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (session.panel === 'autopilot') quote(null)
      lesson?.dispose()
      // Another owner may keep these ticks. Never leave them flying themselves.
      t.autopilot?.disengage()
      release()
      input.dispose()
      audio.dispose()
      game.dispose()
      if (!retiring(t)) t.dispose()
    },
  }
}
