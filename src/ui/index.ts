import type { FlightSoundControls } from '../audio/flightSound'
import type {
  AutopilotDisplay,
  BurnPhase,
  Dispatch,
  Hold,
  Hud,
  LandingDisplay,
  Mode,
  SaveWhen,
  Session,
  SurveySave,
} from '../core/contracts'
import { missedBurn } from '../core/burns'
import { wholeReading } from '../core/labels'
import { groundAhead, surfaceReminder } from '../core/landing'
import { bearingSteps, climbSteps } from '../core/missions'
import type { ThrustLink } from '../core/takeover'
import {
  burnArmed,
  complete,
  flightWarning,
  fuelWarning,
  returnHint,
  stationHint,
} from '../game/guide'
import { targetName } from '../game/targetName'
import { controls } from './controls'
import { entryInstruments, type EntrySource } from './entry'
import { glass } from './glass'
import { engaged, guidanceBox } from './guidance'
import { canBrake, inLandingRange, localRange, trimRisk, unassistedRisk } from './landingRisk'
import { lessonView, closedEditor, type LessonAdapter } from './lesson'
import { focusFlight, menus } from './menus'
import {
  adaptAutopilotPath,
  disable,
  key,
  measure,
  write as writeText,
  writeReading,
} from './readings'
import { createSettings } from './settings'
import { locationNotice } from './locationNotice'
import { surveyReadout } from './surveyReadout'
import { flightPress } from './touch'
import type { createAutopilot } from './autopilot'
import type { createOrbit } from './orbit'
import type { createSystem } from './system'
import './hud.css'
import './compact.css'
import './flightSpace.css'
import './guidance.css'
import './surveyReadout.css'

export { createAtlas } from './atlas'
export { createFlightEnd, createFlightMenu } from './flightMenu'
export { createJournal } from './journal'
export { createPhotoPanel, type PhotoSample } from './photo'
export type { JournalSample } from './codex'
export type { LessonAdapter, LessonDisplay, LessonEdge, LessonEditor } from './lesson'

type ChartPanel = 'orbit' | 'system' | 'autopilot'
const charts = {
  orbit: ['Orbit planner', 'Chart'],
  system: ['System chart', 'Chart'],
  autopilot: ['Autopilot', 'Autopilot'],
} as const
const cancelReminder = ' · scan again to cancel'

// Periapsis assumes a coast. A surface controller can coast deliberately
// before braking, while Manual and Level leave the throttle to the pilot.
function controlledLanding(landing: LandingDisplay) {
  const { mode, reading, throttle, hover } = landing
  if (landing.settling) return true
  if (landing.fuel <= 0 || !landing.canFly) return false
  if (mode === 'ascent') return true
  const upright = Math.cos((reading.tilt * Math.PI) / 180)
  if (mode === 'approach' || mode === 'rate') {
    // The landing pilot inhibits thrust below this vertical projection.
    return !landing.message.startsWith('Impact ') && upright >= 0.7
  }
  return !trimRisk(reading, throttle, hover, upright)
}

// A field mission leaves by a burn from a coast that falls back.
function leavingAction(planned: boolean, assignment = '') {
  if (planned) return assignment === bearingSteps.review ? 'Orbit → Review burn' : undefined
  if (assignment === bearingSteps.plan) return 'Orbit → Survey course'
  if (assignment.startsWith(climbSteps.sideways)) return climbSteps.sideways
  if (assignment.startsWith('Coast clear')) return 'Coast clear'
  if (assignment.startsWith('Landing controls → Manual')) return 'Landing → Manual'
  if (assignment.startsWith('Coast until')) return assignment.replace('until Up is below', 'to Up')
  if (assignment.endsWith(climbSteps.refuel)) return 'Flights → ' + climbSteps.refuel
  if (assignment.startsWith(climbSteps.ascend)) return 'Landing → ' + climbSteps.ascend
  // To orbit refuses until the ship is level and slow, so name that first.
  const [first, then] = assignment.split(', then ')
  if (then === climbSteps.ascend) return first
}

// These actions are short enough to keep the risk and the remedy on
// the same line. Never replace another body's forecast or a thrust fault.
function bearingAction({ assignment, flight, planner, firstBearing }: Session) {
  const { id } = flight.primary.body
  if (firstBearing && firstBearing.bodyId !== id) return
  if (planner?.guidance || flight.controls.throttle) return
  if (!firstBearing) return leavingAction(flight.nodes.length > 0, assignment)
  if (flight.nodes.length) {
    if (flight.ship.fuel && assignment === bearingSteps.review) return 'Orbit → Review burn'
    return
  }
  // A reading needs no propellant. At warp the mission asks for 1×
  // before it checks the selected target.
  if (assignment?.endsWith('Return to 1× to scan'))
    return flight.target?.body.id === id ? 'Return to 1× to scan' : bearingSteps.target
  if (assignment?.endsWith(bearingSteps.scan)) return 'Scan at 1×'
  if (assignment?.endsWith(bearingSteps.target)) return bearingSteps.target
  if (!flight.ship.fuel) return
  switch (assignment) {
    case bearingSteps.plan:
      return 'Orbit → Survey course'
    case bearingSteps.brake:
      return 'Brake climb · Check Up'
    case bearingSteps.escape:
      return 'Check escape in Orbit'
    case bearingSteps.prepare:
      return 'Prepare to land'
  }
  return landingStep(assignment)
}

function landingStep(assignment: Session['assignment']) {
  if (assignment === bearingSteps.slow || assignment === bearingSteps.slowing) return assignment
  if (assignment === bearingSteps.land) return 'Landing controls → Approach'
}

function heldSurveyWarning(assignment: string, warning: string) {
  // Rate can command zero thrust while gravity slows a climb. The
  // primary's coast forecast still applies in both parts of the hold.
  if (!warning.startsWith('Impact risk') && !warning.startsWith('Terrain risk')) return
  const risk = warning.startsWith('Impact') ? 'Impact risk' : 'Terrain risk'
  if (assignment.endsWith(bearingSteps.scan))
    return (warning.endsWith('without thrust') ? warning : risk) + ' · Scan at 1×'
  if (assignment.endsWith(bearingSteps.target)) return risk + ' · ' + bearingSteps.target
  const step = assignment === bearingSteps.coastFromFlight ? assignment : landingStep(assignment)
  if (step) return risk + ' · ' + step
}

// One borrowed readout per HUD, reused across flight samples.
export function createFlightAlert() {
  const result = {
    throttle: 0,
    message: '',
    warning: undefined as string | undefined,
    critical: false,
  }
  // Without a memory the warning would end as soon as the tow is lost.
  // Only thrust can change it, so it outlasts a pause and the landing deck.
  let leavingId = ''
  return (session: Session, deckOpen: boolean, landing: LandingDisplay | null | undefined) => {
    const { flight } = session
    const { ship, controls } = flight
    const delivered = landing?.throttle ?? controls.throttle
    const dry = ship.fuel === 0
    const throttle = dry ? 0 : 100 * delivered
    const forecast = flightWarning(
      flight,
      landing ? (delivered > 0 && !dry ? 'powered' : 'unpowered') : undefined,
    )
    const auto = engaged(session.autopilot)
    const descent = auto?.request?.program === 'descend'
    const guided = descent && canBrake(flight, landing)
    // A coast through the primary is expected under active braking. Keep
    // independent forecasts for other bodies and failures of the controller.
    // On a trip the pull of the destination bends the path long before it
    // becomes the primary, so the orbit here can seem to meet the ground.
    const { id } = flight.primary.body
    const trip = auto?.request?.program === 'transfer' && auto.request.targetId !== id
    const hazard =
      ((guided || landing?.settling || trip) &&
        (forecast?.startsWith('Impact risk') || forecast?.startsWith('Terrain risk'))) ||
      (trip && forecast?.startsWith('Air entry risk'))
        ? undefined
        : forecast
    const controlled = !!landing && !descent && controlledLanding(landing)
    const fastRate =
      controlled &&
      !landing.settling &&
      landing.mode === 'rate' &&
      landing.vertical < -0.7 &&
      landing.reading.gap < 40
    const landingRisk = !!landing && (!controlled || fastRate)
    const unsafeDescent =
      !deckOpen &&
      !guided &&
      !flight.paused &&
      !ship.landed &&
      ship.integrity > 0 &&
      (landing ? landingRisk && inLandingRange(flight, landing) : unassistedRisk(flight))
    const collision = !!hazard && (hazard.startsWith('Impact ') || hazard.startsWith('Terrain '))
    const fuel = deckOpen ? undefined : fuelWarning(session, delivered, leavingId === id)
    const escaping = !!fuel?.startsWith('Leaving ')
    if (!flight.paused && !deckOpen && delivered > 0) leavingId = escaping ? id : ''
    const leaving = !hazard && escaping
    const critical =
      leaving ||
      (!!fuel && dry) ||
      unsafeDescent ||
      (collision && (!landing || hazard.startsWith('Impact forecast') || landingRisk))
    // During the last metres of a manual descent the trim itself can
    // be insufficient. The ship is already firing, so say what to check.
    const lowTrim =
      critical &&
      (landing?.mode === 'manual' || landing?.mode === 'level') &&
      delivered > 0 &&
      !dry &&
      hazard?.startsWith('Impact risk')
    let warning = dry && fuel && !collision ? fuel : (hazard ?? fuel)
    if (unsafeDescent && fastRate) warning = 'Slow descent to 0.5 m/s'
    else if (unsafeDescent || lowTrim)
      warning = delivered > 0 && !dry ? 'Impact risk · Check thrust' : 'Impact risk · Thrust off'
    const coastRisk =
      warning === 'Impact risk · Check periapsis'
        ? 'Impact risk'
        : warning === 'Terrain risk · Check predicted path'
          ? 'Terrain risk'
          : undefined
    const action = !deckOpen && !landing && !auto && coastRisk ? bearingAction(session) : undefined
    if (action) warning = coastRisk + ' · ' + action
    else if (coastRisk && fuel)
      warning = coastRisk + (dry ? ' · Fuel empty · Saved flights' : ' · Low fuel')
    // Say why warp was refused in the same line as the danger behind it.
    if (unsafeDescent && session.message.startsWith(groundAhead))
      warning = session.message.replace(groundAhead, 'Impact risk')
    // A closed deck leaves Rate in control. Show the next survey step
    // in place of its standing reminder, even if the orbit is now clear.
    const heldAssignment =
      !deckOpen &&
      !auto &&
      !critical &&
      controlled &&
      landing.mode === 'rate' &&
      session.firstBearing?.bodyId === flight.primary.body.id &&
      session.assignment
    const surveyWarning =
      heldAssignment && warning ? heldSurveyWarning(heldAssignment, warning) : undefined
    // Repeating an input (including Scan or a rejected warp request)
    // must not hide a live impact warning for the rest of a descent.
    // A heading refusal is also a status. Keep it visible during a safe
    // hold, then resume the survey cue when the standing reminder returns.
    // Low fuel alone doesn't explain a refused heading either.
    const message =
      leaving ||
      unsafeDescent ||
      (session.messageIsStatus &&
        (critical || (fuel && !session.message.includes('Heading holds off')))) ||
      (heldAssignment && (!warning || surveyWarning) && session.message === surfaceReminder)
        ? ''
        : session.message
    result.throttle = throttle
    // After Cut even the ordinary mission objective may describe a coast.
    result.message =
      action && message === missedBurn
        ? 'Burn missed · ' + action
        : message || (!warning && landing?.settling ? 'Gear settling' : '')
    result.warning = surveyWarning ?? warning
    result.critical = critical
    return result
  }
}

const landingHelp =
  'Reloading now can lose progress. Land or reach open space, then wait for autosave.'
const saveHelp: Record<Exclude<SaveWhen, ''>, string> = {
  'Saves after this burn':
    'Reloading now can lose progress since your last save. Wait for autosave before reloading.',
  'Saves after landing': landingHelp,
  'Saves in open space': landingHelp,
  'Dock or close to save':
    'Reloading now can lose progress. Dock or close station controls, then wait for autosave.',
}
const saveWarnings: Record<SurveySave, readonly [string, string]> = {
  ready: ['', ''],
  approach: [
    'Saves after landing',
    'Land or reach open space to save new rewards. Wait for autosave before reloading.',
  ],
  blocked: [
    'Autosave paused',
    'New rewards at risk. Wait for autosave before reloading. Check New & saved flights for details.',
  ],
  blockedWithRewards: [
    'Reload loses rewards',
    'Autosave paused. Wait for autosave before reloading. Check New & saved flights for details.',
  ],
  landingWithRewards: [
    'Land to save rewards',
    'Reload loses rewards. Land or reach open space, then wait for autosave before reloading.',
  ],
  pending: ['Rewards unsaved', 'Wait to reload until the local save finishes.'],
  stale: [
    'Save changed\nReload loses rewards',
    'This tab cannot save. Open Flights, then New & saved flights to load the changed flight.',
  ],
  storage: [
    'Check storage\nReload risks rewards',
    'Autosave unavailable. Check browser storage and free space on this device.',
  ],
  pilot: [
    'Pilot changed\nReload loses rewards',
    'This flight cannot save. Reopen the game with the correct pilot.',
  ],
}
const deckWarning: Record<SurveySave, string> = {
  ready: '',
  approach: 'Saves after landing',
  blocked: 'Autosave paused · Wait to reload',
  blockedWithRewards: 'Reload loses rewards',
  landingWithRewards: 'Unsaved · Land to save rewards',
  pending: 'Rewards unsaved · Wait to reload',
  stale: 'Save changed · Reload loses rewards',
  storage: 'Check storage · Reload risks rewards',
  pilot: 'Pilot changed · Reload loses rewards',
}

export function createHud(
  root: HTMLElement,
  dispatch: Dispatch,
  journeys = false,
  lesson?: LessonAdapter,
  photo?: () => void,
  entry?: EntrySource,
  observatory?: () => void,
  refreshChart?: (panel: ChartPanel) => void,
  accounts = false,
  landing?: () => void,
  station?: () => void,
  sound?: FlightSoundControls,
  surface?: () => LandingDisplay | null,
  rejectedLocation?: Mode,
  throttle?: ThrustLink,
): Hud & {
  trayInstruments(paused: boolean): boolean
  dismissPanel(): void
  releaseThrust(): void
  landingVisible(visible: boolean): void
  stationVisible(visible: boolean): void
} {
  const hud = document.createElement('div')
  hud.className = 'tgu'
  hud.hidden = true
  hud.innerHTML = glass(journeys, accounts)
  root.append(hud)
  const lifetime = new AbortController()
  const nodes = new Map<string, Element>()
  function find<T extends Element = HTMLElement>(selector: string) {
    if (!nodes.has(selector)) nodes.set(selector, hud.querySelector(selector)!)
    return nodes.get(selector) as T
  }
  function write(selector: string, text: string) {
    writeText(find(selector), text)
  }
  function instrument(selector: string, text: string) {
    writeReading(find(selector), text)
  }
  function reading(selector: string, value: string) {
    const [number, unit] = value.split(' ')
    instrument(selector, number!)
    write(selector + 'Unit', unit ?? '')
  }
  const tray = find('section')
  const toggle = find('.controls')
  const instruments = entry && entryInstruments(hud, toggle, entry, lifetime.signal)
  const mission = find('.mission')
  const notice = rejectedLocation && locationNotice(mission, rejectedLocation)
  const guidance = find('.guidance')
  const readGuidance = guidanceBox(guidance)
  let phase: BurnPhase | undefined
  let stage: AutopilotDisplay['phase'] | undefined
  let coastSpeed: AutopilotDisplay['fastCoast']
  let leg: string | undefined
  let command: 'abortBurn' | 'disengage' | undefined
  function nearGround({ clearance, altitude }: Session['flight']) {
    return !!surface?.() || (clearance ?? altitude) < localRange
  }
  const pilot = controls(find('.axes'), dispatch, lifetime.signal, throttle)
  const { damp, holds } = pilot
  let attitude: Hold = 'manual'
  const choose = find<HTMLButtonElement>('.choose')
  const frame = find<HTMLButtonElement>('.frameTarget')
  const picker = menus(
    hud,
    (action) => {
      // Wait for flight to publish the selection before framing or surveying.
      if (action.type === 'target') {
        cancelSurvey()
        frame.disabled = scan.disabled = true
        next = 0
      }
      dispatch(action)
    },
    journeys ? photo : undefined,
    journeys ? observatory : undefined,
    journeys ? landing : undefined,
    journeys ? station : undefined,
  )
  let targetId: string | undefined
  const scan = find<HTMLButtonElement>('.scan')
  const saveWait = find('.saveWait')
  const readSurvey = surveyReadout(scan, instrument)
  const slower = find<HTMLButtonElement>('.slower')
  const faster = find<HTMLButtonElement>('.faster')
  const warpControls = find('.warp')
  const navigation = find('header nav')
  const narrow = matchMedia('(max-width: 470px)')
  const short = matchMedia('(480px <= height < 640px)')
  // Credits and sound take the bottom of the paused view, raising the keys.
  const shortPause = matchMedia('(480px <= height <= 830px)')
  const detail = find('.detail')
  // On phones guidance occupies the normal warp row. Replace its duplicate
  // rate with the same controls, keeping their tab order ahead of Disengage.
  function placeWarp(inline: boolean) {
    if (inline === (warpControls.parentElement === guidance)) return
    if (inline) find('.abort').before(warpControls)
    else navigation.before(warpControls)
  }
  // Rotation can cross the phone breakpoint between instrument samples.
  // Move the controls with the layout so they never cover the countdown.
  function placeCoastWarp() {
    const kind = guidance.dataset.auto
    placeWarp(
      !guidance.hidden &&
        (kind === 'coasting' || kind === 'planning') &&
        !paused &&
        tray.hidden &&
        !picker.dialog.open &&
        narrow.matches,
    )
  }
  narrow.addEventListener('change', placeCoastWarp, { signal: lifetime.signal })
  const power = find<SVGElement>('.power')
  const names = new Map<string, string>()
  let indexed: WeakSet<Session['journal']['discoveries']> | undefined
  let checked: WeakSet<Session['journal']['sampled']> | undefined
  let sampled = false
  let next = 0
  let samples = 0
  let lastFuel = 0
  let paused = false
  let cutOnEscape = false
  let displayedView: Session['view'] | undefined
  let firing = false
  let settings: ReturnType<typeof createSettings> | undefined
  let chart: HTMLDialogElement | undefined
  let activeChart: ChartPanel | undefined
  let panelView:
    ReturnType<typeof createSystem | typeof createOrbit | typeof createAutopilot> | undefined
  let survey: 'scan' | 'collect' = 'scan'
  let scanning = false
  let takingReading = false
  let discoveries = 0
  let collected = 0
  let receipt = ''
  let deckReceipt = ''
  function lessonEditor() {
    return panelView && 'lessonEditor' in panelView ? panelView.lessonEditor() : closedEditor
  }
  function chartSamples() {
    return panelView && 'samples' in panelView ? panelView.samples : 0
  }
  let transferDestination: string | undefined
  const guide =
    lesson &&
    lessonView(hud, lesson, lessonEditor, (panel) => {
      if (panel === 'autopilot') transferDestination = 'moon'
      dispatch({ type: 'panel', panel })
    })

  function openChart(panel: ChartPanel) {
    const destination = transferDestination
    transferDestination = undefined
    activeChart = panel
    const [label, name] = charts[panel]
    const dialog = document.createElement('dialog')
    chart = dialog
    dialog.setAttribute('aria-label', label)
    dialog.style.pointerEvents = 'auto'
    const back = document.createElement('button')
    back.textContent = `Loading ${name.toLowerCase()}… Return to flight`
    const close = () => {
      if (chart !== dialog) return
      dispatch({ type: 'panel', panel: 'flight' })
    }
    back.onclick = close
    dialog.oncancel = (e) => {
      e.preventDefault()
      close()
    }
    dialog.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!e.repeat) close()
      }
    }
    dialog.append(back)
    root.append(dialog)
    dialog.showModal()
    const loader =
      panel === 'orbit'
        ? import('./orbit').then((m) => m.createOrbit)
        : panel === 'system'
          ? import('./system').then((m) => m.createSystem)
          : import('./autopilot').then((m) => m.createAutopilot)
    void loader.then(
      (create) => {
        if (chart !== dialog) return
        const refresh = () => {
          if (chart === dialog) refreshChart?.(panel)
        }
        panelView = create(
          dialog,
          dispatch,
          close,
          panel === 'autopilot' ? refresh : guide?.refresh,
          destination,
        )
        // An editor must have a reference epoch and current values before
        // it can receive input. A busy driver may delay the next frame.
        refresh()
      },
      () => {
        back.textContent = name + ' unavailable · Return to flight'
      },
    )
  }
  function dismissPanel() {
    if (panelView && 'dispose' in panelView) panelView.dispose()
    chart?.close()
    chart?.remove()
    chart = panelView = activeChart = undefined
    settings?.dispose()
    settings = undefined
  }
  function expand(open: boolean) {
    tray.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (!open) {
      cancelDamp()
      pilot.clear()
    }
    next = 0
  }
  // A paused landing temporarily hides the steering tray. Keep its open
  // state for Resume and the header layout, but let Escape reach flight.
  function pausedLanding() {
    return paused && hud.classList.contains('landingOpen')
  }
  toggle.onclick = () => expand(!!tray.hidden)
  // W1 suspends flight keys while UI has focus. Keep keyboard focus visible,
  // but release it after pointer activation so the next flight key works.
  hud.onclick = (event) => {
    if (
      event.detail &&
      !picker.dialog.open &&
      document.activeElement instanceof HTMLButtonElement &&
      hud.contains(document.activeElement)
    )
      document.activeElement.blur()
  }
  hud.onkeydown = (event) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault()
    if (
      !event.defaultPrevented &&
      (tray.hidden || pausedLanding()) &&
      event.key === 'Escape' &&
      event.target instanceof HTMLElement
    ) {
      if (event.target === frame || event.target === flights) focusFlight()
      else event.target.blur()
    }
  }
  // Own Escape only for this disclosure. W1 handles all flight bindings,
  // and a pilot who cuts the engine with Escape needs that every time.
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        tray.hidden ||
        event.key !== 'Escape' ||
        pausedLanding() ||
        picker.dialog.open ||
        event.defaultPrevented ||
        event.isComposing ||
        cutOnEscape
      )
        return
      if (
        event.target !== document.body &&
        !(event.target instanceof HTMLCanvasElement) &&
        !(event.target instanceof Node && hud.contains(event.target))
      )
        return
      event.preventDefault()
      if (event.repeat) return
      expand(false)
      focusFlight()
    },
    { capture: true, signal: lifetime.signal },
  )
  const maps = find<HTMLButtonElement>('.maps')
  const flights = hud.querySelector<HTMLButtonElement>('.flights')
  if (flights && photo) flights.title = 'New and saved flights, journal, upgrades and photography'
  if (flights && station && landing) flights.title += ' · Missions'
  if (flights && observatory) flights.title += ' · Observatory'
  if (flights && landing) flights.title += ' · Landing controls'
  if (flights && station) flights.title += ' · Space stations'
  // A primary button tap that becomes a multi-touch gesture is no longer
  // a click, even if the other finger (possibly on the canvas) lifts first.
  let primaryTap: number | undefined
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch' && !event.isPrimary) primaryTap = undefined
    },
    { capture: true, signal: lifetime.signal },
  )
  function bindAction(button: HTMLButtonElement, action: () => void) {
    let secondary: number | undefined
    let allowClick = true
    function activate() {
      if (button.disabled || hud.hidden || picker.dialog.open || lifetime.signal.aborted) return
      // W1 clears held keys when a HUD control takes focus.
      button.focus({ preventScroll: true })
      // Frame and heading selection leave the steering tray available.
      // End captured axes even when the tray stays on screen.
      if (button === frame || button === holds) pilot.clear()
      else if (!pausedLanding()) expand(false)
      action()
    }
    button.onpointerdown = (event) => {
      if (event.button !== 0 || button.disabled) return
      allowClick = event.pointerType !== 'touch'
      if (!allowClick && !event.isPrimary) {
        // No native click is guaranteed for a second finger. Keep the first
        // contact and W1 focus intact until the second finger commits.
        event.preventDefault()
        secondary = event.pointerId
        button.setPointerCapture(secondary)
        return
      }
      // WebKit can route a primary tap's click to a held mouse capture.
      pilot.clear()
      if (event.pointerType === 'touch') {
        primaryTap = event.pointerId
        // Wait for a deliberate native click before suspending W1 input.
        focusFlight()
      } else button.focus({ preventScroll: true })
    }
    button.onpointerup = (event) => {
      if (event.pointerType === 'touch' && event.isPrimary) {
        allowClick =
          primaryTap === event.pointerId &&
          button.contains(document.elementFromPoint(event.clientX, event.clientY))
        primaryTap = undefined
        return
      }
      if (event.pointerId !== secondary) return
      secondary = undefined
      if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) activate()
      else focusFlight()
    }
    button.onpointerleave =
      button.onpointercancel =
      button.onlostpointercapture =
        (event) => {
          if (event.pointerId === primaryTap) primaryTap = undefined
          if (event.pointerId === secondary) {
            secondary = undefined
            focusFlight()
          } else if (
            document.activeElement === button &&
            (event.buttons & 1 || event.type === 'pointercancel')
          ) {
            focusFlight()
          }
        }
    button.onclick = (event) => {
      // Ignore a compatibility click from this gesture. Keyboard and
      // assistive activation have zero detail. A new pointerdown resets it.
      if (event.detail && !allowClick) {
        if (document.activeElement === button) focusFlight()
        return
      }
      allowClick = false
      activate()
    }
  }
  bindAction(frame, () => {
    dispatch({ type: 'frameTarget' })
    focusFlight()
  })
  const cancelDamp = flightPress(
    damp,
    lifetime.signal,
    () => !hud.hidden && !tray.hidden && !picker.dialog.open,
    () => dispatch({ type: 'hold', hold: 'damp' }),
  )
  if (accounts)
    bindAction(find<HTMLButtonElement>('.account'), () =>
      dispatch({ type: 'panel', panel: 'account' }),
    )
  for (const [trigger, kind] of [
    [choose, 'targets'],
    [maps, 'charts'],
    [flights, 'flights'],
    [holds, 'holds'],
  ] as const) {
    if (trigger)
      bindAction(trigger, () => {
        cancelAbort()
        cancelCommands()
        cancelSurvey()
        cancelDamp()
        placeWarp(false) // The picker borrows guidance, but not the warp controls.
        picker.show(kind, choose.value, attitude, command)
      })
  }
  find('.settings').onclick = () => dispatch({ type: 'panel', panel: 'settings' })
  find('.openAutopilot').onclick = () => dispatch({ type: 'panel', panel: 'autopilot' })
  // Each works beside a held jet, where a second finger sends no click.
  const presses = (['recenter', 'slower', 'faster', 'pause', 'cycleView'] as const).map((type) =>
    flightPress(
      find<HTMLButtonElement>('.' + type),
      lifetime.signal,
      () => !hud.hidden && !picker.dialog.open,
      () => dispatch({ type }),
      type !== 'recenter',
    ),
  )
  function cancelCommands() {
    for (const cancel of presses) cancel()
  }
  const cancelAbort = flightPress(
    find<HTMLButtonElement>('.abort'),
    lifetime.signal,
    () => !hud.hidden && !guidance.hidden,
    () => command && dispatch({ type: command }),
  )
  const cancelSurvey = flightPress(
    scan,
    lifetime.signal,
    () => !hud.hidden && !picker.dialog.open,
    () => dispatch({ type: survey }),
  )
  const alert = createFlightAlert()
  function sample(session: Session) {
    const {
      flight,
      view,
      journal,
      settings: { bindings },
      scanProgress,
    } = session
    const { ship, primary, target, sources, warp, rails, controls } = flight
    const { x, y, z } = ship.velocity
    // A pilot may close the landing deck to scan or walk. Keep the
    // instruments relative to the ground while the ship is supported
    // or flying on surface trim, even on a rotating world.
    const deckOpen = hud.classList.contains('landingOpen')
    const gear = surface?.()
    const landing = deckOpen ? null : gear
    const ground = landing?.reading
    // Input stays live at burnout. The instruments describe available
    // thrust, matching the cockpit, plume and engine sound.
    const { throttle, message, warning, critical } = alert(session, deckOpen, landing)
    const dry = ship.fuel === 0
    displayedView = view
    firing = Boolean(controls.throttle)
    samples++
    const burn = session.planner?.guidance
    const auto = engaged(session.autopilot)
    // Guidance is the fallback for standalone HUDs without a live writer.
    const waiting =
      auto?.phase === 'burning' || auto?.phase === 'steering' || burn?.phase === 'burning'
    const risk = journeys ? (session.surveySave?.() ?? (waiting ? 'blocked' : 'ready')) : 'ready'
    const when = risk === 'blocked' || risk === 'blockedWithRewards' ? session.saveWhen?.() : ''
    const quiet = risk === 'approach' || (risk === 'blocked' && !!when)
    const [warningText, warningHelp] = saveWarnings[risk]
    const help = when
      ? quiet
        ? saveHelp[when]
        : when + '. Wait for autosave before reloading.'
      : warningHelp
    write('#save-help', help)
    if (scan.title !== help) {
      scan.title = help
      saveWait.title = help
      saveWait.classList.toggle('quiet', quiet)
      saveWait.classList.toggle('extended', warningText.includes('\n'))
    }
    if (
      samples > 1 &&
      (journal.discoveries.length > discoveries || journal.sampled.length > collected)
    ) {
      receipt = message
      deckReceipt = journal.sampled.length > collected ? 'Sample unsaved' : 'Survey unsaved'
    }
    if (risk === 'ready' || receipt !== message) receipt = ''
    const compact =
      receipt && risk === 'landingWithRewards'
        ? deckReceipt + ' · Land to save'
        : receipt && risk === 'blockedWithRewards'
          ? deckReceipt + ' · Wait to reload'
          : deckWarning[risk]
    writeText(saveWait, quiet && when ? when : deckOpen ? compact : warningText)
    const offered = auto ? 'disengage' : burn ? 'abortBurn' : undefined
    // A held press belongs only to the command the pilot saw.
    if (command && command !== offered) cancelAbort()
    if ((command && !offered) || ship.integrity <= 0) picker.close()
    if (ship.integrity <= 0 && !tray.hidden) expand(false)
    command = offered
    phase = burn?.phase
    stage = auto?.phase
    coastSpeed = auto?.fastCoast
    leg = auto?.label
    readGuidance(session)
    placeCoastWarp()
    const fast = auto?.fastCoast
    const canFastForward = fast === 'available'
    write('.factor', paused ? 'Paused' : fast === 'active' ? 'Fast' : warp + '×')
    const capped = auto && auto.cap < 100000
    write(
      '.warp small',
      capped
        ? 'Max ' + auto.cap + '×'
        : canFastForward
          ? 'Fast →'
          : fast === 'armed'
            ? 'Fast set'
            : 'Time warp',
    )
    // With the autopilot engaged they set its cap, also while it holds 1×.
    disable(slower, paused || (auto?.cap ?? warp) <= 1)
    disable(
      faster,
      paused ||
        (!canFastForward &&
          (auto ? auto.cap : burn && !session.planner?.coasting ? Infinity : warp) >= 100000),
    )
    write('.cycleView span', view)
    hud.classList.toggle('cockpit', view === 'cockpit')
    hud.classList.toggle('walking', !!flight.excursion)
    const fuelHint =
      !message &&
      !warning &&
      !session.assignment &&
      !landing &&
      !hud.classList.contains('landingOpen') &&
      !hud.classList.contains('stationOpen') &&
      !guide?.instructing() &&
      (stationHint(session) ?? returnHint(session))
    const assignment = burn && session.assignment === bearingSteps.review ? '' : session.assignment
    const objective = warning || assignment || fuelHint || journal.objective
    const homecoming = !!fuelHint && primary.body.id === 'earth' && journal.objective === complete
    const objectiveLabel = homecoming ? 'Survey complete' : 'Objective'
    mission.classList.toggle('homecoming', homecoming)
    // A transient log entry can occupy this same status region. Only mark
    // the warning when it is the text actually on the instruments.
    mission.classList.toggle('warning', !message && !!warning)
    mission.classList.toggle('critical', !message && critical)
    write(
      '.mission small',
      message
        ? 'Flight log'
        : warning
          ? 'Flight warning'
          : assignment
            ? 'Mission'
            : objective
              ? objectiveLabel
              : '',
    )
    // Keep the complete status announcement even when the compact Cancel
    // button already gives the pilot the same instruction.
    const reminder = scanProgress > 0 && message.endsWith(cancelReminder)
    write(
      '.objectiveText',
      adaptAutopilotPath(
        receipt
          ? 'Unsaved · ' + receipt
          : reminder
            ? message.slice(0, -cancelReminder.length)
            : message || objective,
      ),
    )
    write('.cancelReminder', reminder ? cancelReminder : '')
    // The lesson already names the armed burn and how to cancel. Keep
    // the log for free flight, hidden tips and any other feedback.
    const duplicate = message === burnArmed && !!guide?.explainsBurn()
    const empty = duplicate || (!message && !warning && (!!offered || !objective))
    mission.classList.toggle('feedback', !!message || !!warning)
    if (mission.hidden !== empty) mission.hidden = empty
    // A jump can change the local catalogue without changing any discoveries.
    // Compare only copied IDs, never retain a borrowed frame.
    let changed = picker.targets.length !== sources.length + 1
    for (let i = 0; !changed && i < sources.length; i++)
      changed = picker.targets[i + 1]!.id !== sources[i]!.body.id
    if (
      changed ||
      discoveries !== journal.discoveries.length ||
      !indexed?.has(journal.discoveries)
    ) {
      names.clear()
      for (const d of journal.discoveries) names.set(d.bodyId, d.name)
      // Slot zero clears the target. Keep aliases on their original IDs.
      for (let i = 0; i < sources.length; i++) {
        const { body } = sources[i]!
        const alias = names.get(body.id)
        const name = alias ? targetName(body, alias, sources) : body.name
        if (alias) names.set(body.id, name)
        picker.targets[i + 1] = { id: body.id, name }
      }
      picker.targets.length = sources.length + 1
      indexed = new WeakSet([journal.discoveries])
    }
    write('.state small', names.get(primary.body.id) ?? primary.body.name)
    attitude = ship.hold
    const unavailable = paused || !!ship.landed
    // Surface assist can keep flying after the pilot closes its deck.
    // The dedicated Damp action can still level a manually trimmed ship.
    const holdsOff = unavailable || !!landing
    disable(holds, holdsOff)
    disable(damp, unavailable)
    if (holdsOff && picker.dialog.open && picker.dialog.dataset.kind === 'holds') picker.close()
    const damping = !command && !landing && attitude === 'damp'
    if (damp.ariaPressed !== String(damping)) damp.ariaPressed = String(damping)
    const steering = auto ? 'Auto' : burn ? 'Guided' : (landing?.mode ?? ship.hold)
    write(
      '.state small:last-child',
      (ship.landed ? 'Landed' : steering) + (rails ? ' · Rails' : ''),
    )
    write('.altLabel', ground ? 'Pad gap' : flight.clearance === undefined ? 'Altitude' : 'AGL')
    write('.flight small:has(+ .speed)', ground ? 'Surface' : 'Speed')
    reading('.alt', measure(ground ? ground.gap : (flight.clearance ?? flight.altitude)))
    reading(
      '.speed',
      measure(
        ground ? Math.hypot(ground.vertical, ground.east, ground.north) : Math.hypot(x, y, z),
        true,
      ),
    )
    lastFuel = ship.fuel
    const fuel = wholeReading(lastFuel)
    instrument('.mass', fuel + ' kg')
    instrument('.reserve', 'Δv  ' + measure(ship.deltaV, true))
    write('.dial small', dry ? 'No fuel' : 'Throttle')
    const thrust = wholeReading(throttle) + '%'
    instrument('.thrust', thrust)
    const arc = Math.round(throttle) + ' 100'
    if (power.getAttribute('stroke-dasharray') !== arc) power.setAttribute('stroke-dasharray', arc)

    const idChanged = targetId !== target?.body.id
    targetId = target?.body.id
    const id = targetId ?? ''
    if (choose.value !== id) choose.value = id
    const name = names.get(id) ?? target?.body.name ?? 'Select'
    write('.name', name)
    const labelForCamera = target ? 'Frame target · ' + name : 'Frame target'
    if (frame.ariaLabel !== labelForCamera) frame.ariaLabel = labelForCamera
    disable(frame, !target)
    disable(scan, !target || paused)
    const known = names.has(id)
    const active = scanProgress > 0
    if (idChanged || collected !== journal.sampled.length || !checked?.has(journal.sampled)) {
      sampled = journal.sampled.includes(id)
      checked = new WeakSet([journal.sampled])
    }
    takingReading = !!session.reading
    const intent = !active && known && !sampled && !takingReading ? 'collect' : 'scan'
    // Never reinterpret a pending Scan as Collect or a pending Cancel as
    // a fresh Scan. A change back to the same target also needs a new press.
    if (idChanged || paused || survey !== intent || scanning !== active) cancelSurvey()
    survey = intent
    scanning = active
    discoveries = journal.discoveries.length
    collected = journal.sampled.length
    const label = survey === 'collect' ? 'Collect' : known && !takingReading ? 'Inspect' : 'Scan'
    readSurvey(session, label)
    write('.scan kbd', key(bindings, survey, survey === 'collect' ? 'C' : 'F'))
    picker.shortcuts.orbit = key(bindings, 'orbit', 'M')
    picker.shortcuts.system = key(bindings, 'system', 'N')
    picker.shortcuts.galaxy = key(bindings, 'galaxy', 'G')
    picker.shortcuts.autopilot = key(bindings, 'autopilot', 'Y')
    for (const [selector, title, shortcut] of [
      ['.pause', paused ? 'Resume' : 'Pause', key(bindings, 'pause', 'Escape')],
      ['.cycleView', 'Change view · ' + view, key(bindings, 'view', 'V')],
      ['.recenter', 'Recentre camera', key(bindings, 'recenter', '0')],
      ['.openAutopilot', 'Autopilot', picker.shortcuts.autopilot],
      ['.settings', 'Settings', key(bindings, 'settings', 'Comma')],
      [
        '.slower',
        fast === 'active' || fast === 'armed' ? 'Cancel fast coasts' : 'Decrease time warp',
        key(bindings, 'slower', 'BracketLeft'),
      ],
      [
        '.faster',
        canFastForward ? 'Fast-forward transfer coasts' : 'Increase time warp',
        key(bindings, 'faster', 'BracketRight'),
      ],
    ] as const) {
      const button = find(selector)
      if (button.ariaLabel !== title) button.ariaLabel = title
      if (button.ariaKeyShortcuts !== shortcut) button.ariaKeyShortcuts = shortcut
      const hint = title + ' (' + shortcut + ')'
      if (button.title !== hint) button.title = hint
    }
    if (!tray.hidden) {
      // The gear holds the ship still until Launch, whatever a jet asks for.
      const grounded = ship.landed
        ? 'Landed · Launch to steer'
        : gear?.settling
          ? 'Gear settling · Wait to launch'
          : ''
      pilot.update(bindings, paused, grounded, nearGround(flight), !ship.landed && gear?.settling)
      detail.classList.toggle('insetReadings', !!session.trayInstruments)
      if (session.trayInstruments) {
        instrument('.trayPe', measure(flight.orbit.periapsis - primary.body.radius))
        instrument('.trayHeat', Math.round(100 * ship.heat) + '%')
        instrument('.trayReserve', measure(ship.deltaV, true))
      } else {
        instrument(
          '.traySummary',
          `${view} · ${dry ? 'No thrust' : thrust + ' throttle'} · Fuel ${fuel} kg · Δv ${measure(ship.deltaV, true)}`,
        )
      }
    }
  }

  return {
    dismissPanel,
    releaseThrust: pilot.cut,
    trayInstruments(paused) {
      return (
        !tray.hidden &&
        narrow.matches &&
        (paused ? shortPause : short).matches &&
        !hud.classList.contains('landingOpen')
      )
    },
    stationVisible(visible) {
      if (visible) expand(false)
      next = 0
      // Station controls hide the entire footer, including the save line.
      if (visible) root.querySelector('.portPanel .dpHeader > div')?.append(saveWait)
      else if (!hud.classList.contains('landingOpen')) scan.after(saveWait)
      hud.classList.toggle('stationOpen', visible)
    },
    landingVisible(visible) {
      if (visible) expand(false)
      next = 0
      // The deck hides Target, but keyboard and gamepad surveys still work.
      if (visible && instruments) find('.entry').after(saveWait)
      else scan.after(saveWait)
      hud.classList.toggle('landingOpen', visible)
    },
    update(session) {
      const now = performance.now()
      if (lifetime.signal.aborted) return
      cutOnEscape = session.settings.bindings.cut === 'Escape'
      if (
        notice?.isConnected &&
        (session.panel !== 'flight' ||
          session.message ||
          session.scanProgress ||
          session.flight.controls.throttle ||
          session.flight.warp !== 1 ||
          session.flight.target?.body.id !== session.flight.primary.body.id)
      )
        notice.remove()
      if ((chart && session.panel !== activeChart) || (settings && session.panel !== 'settings'))
        dismissPanel()
      if (session.panel !== 'flight') {
        if (!hud.hidden) {
          cancelAbort()
          cancelCommands()
          cancelSurvey()
          instruments?.hide()
          picker.close()
          expand(false)
          hud.hidden = true
        }
        if (session.panel === 'settings') {
          settings ??= createSettings(root, dispatch, sound)
          settings.update(session)
        }
        if (
          session.panel === 'system' ||
          session.panel === 'orbit' ||
          session.panel === 'autopilot'
        ) {
          if (!chart) openChart(session.panel)
          panelView?.update(session, now)
        }
        guide?.display(
          session.settings.bindings,
          activeChart === 'orbit' && panelView
            ? (chart?.querySelector('header') ?? undefined)
            : undefined,
        )
        return
      }
      transferDestination = undefined
      pilot.refresh()
      if (!notice?.isConnected) guide?.display(session.settings.bindings, hud)
      instruments?.update(now)
      if (
        now < next &&
        // Show camera switches and ignition/cut on the first presentation.
        // Changes between nonzero analog levels keep the normal cadence.
        displayedView === session.view &&
        (tray.hidden || detail.classList.contains('insetReadings') === !!session.trayInstruments) &&
        firing === Boolean(session.flight.controls.throttle) &&
        scanning === Boolean(session.scanProgress) &&
        takingReading === !!session.reading &&
        discoveries === session.journal.discoveries.length &&
        collected === session.journal.sampled.length &&
        // A paused replacement or refuel can publish within the same HUD interval.
        (lastFuel === session.flight.ship.fuel ||
          (!paused && lastFuel > 0 && session.flight.ship.fuel > 0)) &&
        targetId === session.flight.target?.body.id &&
        paused === session.flight.paused &&
        phase === session.planner?.guidance?.phase &&
        stage === engaged(session.autopilot)?.phase &&
        coastSpeed === engaged(session.autopilot)?.fastCoast &&
        leg === engaged(session.autopilot)?.label
      )
        return
      if (hud.hidden) hud.hidden = false
      paused = session.flight.paused
      if (paused) pilot.clear()
      hud.classList.toggle('paused', paused)
      hud.classList.toggle('safe', session.settings.palette === 'colorblind')
      sample(session)
      next = now + 100
    },
    stats: () => ({
      samples,
      chartSamples: activeChart === 'system' ? chartSamples() : 0,
      orbitSamples: activeChart === 'orbit' ? chartSamples() : 0,
      autopilotSamples: activeChart === 'autopilot' ? chartSamples() : 0,
      ...guide?.stats(),
      ...instruments?.stats(),
    }),
    dispose() {
      lifetime.abort()
      pilot.clear()
      picker.close()
      guide?.dispose()
      dismissPanel()
      hud.remove()
    },
  }
}
