import type {
  GearPhase,
  LandingCommand,
  LandingDisplay,
  LandingMode,
  Session,
  Settings,
} from '../core/contracts'
import { driftRequired, driftWarning } from '../core/landing'
import { bearingSteps, surveyApproachDrift } from '../core/missions'
import { flightWarning } from '../game/guide'
import { createExpedition } from './expedition'
import {
  brakeAdvice,
  climbAdvice,
  canBrake,
  canFinishStop,
  fuelAdvice,
  lowFuelCue,
  lowRateCue,
  panelDescentAdvice,
  roughSite,
  thrustAdvice,
  turnAdvice,
} from './landingRisk'
import { focusFlight } from './menus'
import { modal } from './movementKeys'
import { attachScrollCue, measure, writeReading } from './readings'
import { flightContact } from './touch'
import landingStyles from './landing.css?inline'
import expeditionStyles from './expedition.css?inline'
import cueStyles from './scrollCue.css?inline'

const axes = ['vertical', 'east', 'north'] as const
const driftAdvice = 'Reduce drift below 0.5 m/s'
const rateKeys = ' ↑↓ vertical · ←→ east · Shift ↑↓ north.'
type Axis = (typeof axes)[number]
const names = { vertical: 'Vertical', east: 'East', north: 'North' }
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const modes = {
  manual: 'Manual',
  level: 'Level assist',
  rate: 'Rate assist',
  approach: 'Approach',
  ascent: 'To orbit',
}
const phases = {
  free: '',
  preparing: 'Preparing',
  offline: 'Gear offline',
  contact: 'Gear down',
  supported: 'Landed',
  lifting: 'Liftoff',
  crashed: 'Crashed',
  fault: 'Unavailable',
}

function fixed(value: number, digits = 1) {
  if (!Number.isFinite(value)) return '—'
  const text = value.toFixed(digits)
  return Number(text) === 0 ? Math.abs(value).toFixed(digits) : text
}
function signed(value: number) {
  return (value >= 0.05 ? '+' : '') + fixed(value)
}
function percent(value: number) {
  return fixed(value * 100) + '%'
}
function powerLabel(value: number) {
  return value > 0 && value < 0.001 ? '<0.1%' : percent(value)
}
function coordinates(lat: number, lon: number) {
  return fixed(lat, 5) + '°, ' + fixed(lon, 5) + '°'
}

function externalGuidance(session?: Pick<Session, 'autopilot' | 'planner'>) {
  if (session?.autopilot?.engaged) return 'Autopilot'
  return session?.planner?.guidance ? 'Guidance' : ''
}

export function createLandingPanel(
  root: HTMLElement,
  send: (command: LandingCommand) => void,
  settings?: Settings,
) {
  const deck = document.createElement('section')
  deck.className = 'landingDeck'
  deck.ariaLabel = 'Surface flight'
  deck.hidden = true
  // Only fixed instrument labels and geometry. All flight data is written as text.
  deck.innerHTML = `
    <div class="ldHead">
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26">
        <path d="M13 2v12m-5-5 5 5 5-5M3 14v5h20v-5M6 23h14"/>
      </svg>
      <button class="ldFold" aria-label="Surface flight controls" title="Show or hide controls" aria-expanded="true">
        <span><b class="ldBody"></b><small class="ldStatus" role="status"></small></span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="m2 5 5 5 5-5"/></svg>
      </button>
      <button class="ldMark" aria-label="Surface mark" title="Coordinates and surface mark">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
          <path d="M5 18V2m0 1c4-4 6 3 11 0v8c-5 3-7-4-11 0"/>
        </svg><span>Mark</span>
      </button>
      <button class="ldCut" aria-label="Cut thrust" title="Cut thrust and cancel assist">Cut</button>
      <button class="ldClose" aria-label="Close surface flight" title="Close surface flight">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="m4 4 12 12m0-12L4 16"/></svg>
      </button>
      <small class="ldPausedLabel">Paused</small>
    </div>
    <div class="ldReadings">
      <div class="ldMotion" role="group" aria-label="Pad gap and speeds relative to the ground">
        <div><small>Pad gap</small><b></b> <span></span></div>
        <div><small>Vertical</small><b></b> <span></span></div>
        <div><small>Drift</small><b></b> <span></span></div>
      </div>
      <div class="ldWarn" role="status"></div>
      <div class="ldLine"><span>Tilt <b class="ldTilt"></b></span><span>Slope <b class="ldSlope"></b></span><b class="ldSite"></b></div>
      <div class="ldLine"><span>Throttle <b class="ldPower"></b></span><span>Hover <b class="ldHover"></b></span><span>Fuel <b class="ldFuel"></b></span></div>
      <div class="ldGauge" aria-hidden="true"><i></i><span></span></div>
      <div class="ldPilot" role="status"></div>
      <div class="ldForecast" role="status"></div>
      <div class="ldMission" role="status" hidden>Mission · <span></span></div>
      <div class="ldBearing"></div>
    </div>
    <div class="ldTools">
    <div class="ldModes" role="group" aria-label="Flight mode">
      <button class="ldManual">Manual</button><button class="ldLevel">Level</button>
      <button class="ldRate">Rate</button><button class="ldAuto">Auto ▾</button>
    </div>
    <div class="ldCommands">
      <button class="ldMatch">Set hover throttle</button>
      <button class="ldSettle" title="Descend at 0.5 m/s with zero sideways speed">Settle −0.5</button>
      <button class="ldZero">Zero rates</button>
      <button class="ldApproach">Approach</button>
      <button class="ldAscent">To orbit</button>
      <button class="ldPace" title="Requested simulation ticks per frame"></button>
      <button class="ldNight" title="Show ground relief and range rings below the ship"></button>
      <button class="ldRetry">Retry gear</button>
      <button class="ldStep">Step outside</button>
      <button class="ldLaunch">Launch</button>
    </div>
    <div class="ldAdjust">
      <button class="ldLess">−</button>
      <div class="ldAxes" role="group" aria-label="Target velocity in metres per second">
        ${axes.map((axis) => `<button title="Adjust ${axis} speed target"><small>${names[axis]}</small><b></b> m/s</button>`).join('')}
      </div>
      <button class="ldMore">+</button>
      <span class="ldTrim" aria-hidden="true"></span>
      <input type="range">
    </div>
    <form hidden>
      <div class="ldLocation"></div>
      <div class="ldFields">
        <label>Latitude °N<input name="latitude" spellcheck="false"></label>
        <label>Longitude °E<input name="longitude" spellcheck="false"></label>
      </div>
      <div class="ldLine"><button type="button" class="ldHere">Use here</button>
        <button class="ldSet">Set mark</button><button type="button" class="ldRemove">Remove</button></div>
      <div class="ldError" role="alert"></div>
      Negative for south or west. Marks give directions only.
    </form>
    <div class="ldNote"></div>
    <div class="ldHelp"></div>
    <div class="ldLinks">
      <button class="ldLog" aria-label="Field log" aria-haspopup="dialog" hidden></button>
      <a class="ldEarth" href="/play?intro=1" hidden>Fly from Earth</a>
    </div>
    </div>
    <div class="scrollCue" aria-hidden="true" hidden>More ↓</div>`
  // A retried module request must also recover its styles. The deck owns
  // the node, including when a replacement flight retires this panel.
  const style = document.createElement('style')
  style.textContent = [landingStyles, expeditionStyles, cueStyles].join('\n')
  deck.prepend(style)
  root.append(deck)
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    deck.querySelector<T>(selector)!
  const button = (key: string) => find<HTMLButtonElement>('.ld' + key)
  const title = find('.ldBody'),
    status = find('.ldStatus')
  const tilt = find('.ldTilt'),
    slope = find('.ldSlope'),
    site = find('.ldSite')
  const thrust = find('.ldPower'),
    hover = find('.ldHover'),
    fuel = find('.ldFuel')
  const bar = find('.ldGauge i'),
    tick = find('.ldGauge span')
  const warning = find('.ldWarn'),
    pilot = find('.ldPilot'),
    forecast = find('.ldForecast'),
    mission = find('.ldMission'),
    missionText = find('.ldMission span'),
    bearing = find('.ldBearing')
  const note = find('.ldNote'),
    help = find('.ldHelp')
  const motion = [...deck.querySelectorAll('.ldMotion div')].map((node) => ({
    label: node.querySelector('small')!,
    value: node.querySelector('b')!,
    unit: node.querySelector('span')!,
  }))
  const mark = button('Mark'),
    cut = button('Cut'),
    close = button('Close')
  const fold = button('Fold'),
    tools = find('.ldTools')
  const readings = find('.ldReadings')
  attachScrollCue(
    () => {
      const overflow = getComputedStyle(deck).overflowY
      return overflow === 'auto' || overflow === 'scroll' ? deck : tools
    },
    find('.scrollCue'),
    lifetime.signal,
    [deck, readings, tools, ...tools.querySelectorAll<HTMLElement>(':scope > *')],
  )
  const modeRow = find('.ldModes'),
    auto = button('Auto')
  const direct = { manual: button('Manual'), level: button('Level'), rate: button('Rate') }
  const adjust = find('.ldAdjust'),
    trimLabel = find('.ldTrim'),
    choices = find('.ldAxes')
  const targets = [...choices.querySelectorAll('button')].map((node, index) => ({
    node,
    axis: axes[index]!,
    value: node.querySelector('b')!,
  }))
  const range = find<HTMLInputElement>('input[type=range]')
  const less = button('Less'),
    more = button('More')
  const match = button('Match'),
    settle = button('Settle'),
    zero = button('Zero')
  const approach = button('Approach'),
    ascent = button('Ascent'),
    pace = button('Pace')
  const night = button('Night')
  const launch = button('Launch')
  const outside = button('Step')
  const earth = find('.ldEarth')
  const retry = button('Retry')
  const form = find<HTMLFormElement>('form')
  const latitude = find<HTMLInputElement>('[name=latitude]'),
    longitude = find<HTMLInputElement>('[name=longitude]')
  const location = find('.ldLocation'),
    error = find('.ldError')
  const remove = button('Remove')
  let samples = 0,
    commands = 0,
    next = 0
  let phase: GearPhase = 'free',
    mode: LandingMode = 'manual',
    external = '',
    axis: Axis = 'vertical'
  let flying = false,
    paused = false,
    enabled = false,
    autoMenu = false
  let body = '',
    hazard = '',
    lastAssignment = '',
    lat = 0,
    lon = 0,
    targetLat = NaN,
    targetLon = NaN
  let throttleDemand = 0,
    hoverLevel = 0,
    hasFuel = false,
    ticks = 1,
    nearGround = false,
    inFinalApproach = false,
    stopPending = false,
    roughApproach = false,
    settling = false,
    nightOn = false,
    rings = 0,
    alarm = 0,
    yieldTimer: ReturnType<typeof setTimeout> | undefined
  const demand = { vertical: 0, east: 0, north: 0 }
  const field = createExpedition(
    deck,
    (command) => {
      commands++
      send(command)
    },
    lifetime.signal,
    settings,
  )

  function issue(command: LandingCommand) {
    if (paused || deck.hidden || field.walking || lifetime.signal.aborted) return
    if (command.type !== 'close' && !enabled) return
    commands++
    next = 0
    send(command)
  }

  function syncTrim() {
    const rate = mode === 'rate'
    const name = rate ? names[axis] + ' velocity' : 'Throttle'
    const limit = axis === 'vertical' ? 10 : 5
    range.ariaLabel = name
    less.ariaLabel = 'Decrease ' + name.toLowerCase()
    more.ariaLabel = 'Increase ' + name.toLowerCase()
    range.min = String(rate ? -limit : 0)
    range.max = String(rate ? limit : 1)
    range.step = rate ? '0.1' : '0.001'
    range.value = String(rate ? demand[axis] : throttleDemand)
    const value = rate ? signed(demand[axis]) + ' m/s' : powerLabel(throttleDemand)
    range.ariaValueText = value
    if (rate) writeReading(trimLabel, names[axis] + '\n' + value)
    for (const target of targets) {
      target.node.ariaPressed = String(target.axis === axis)
      writeReading(target.value, signed(demand[target.axis]))
    }
  }

  function guidance() {
    if (!enabled || !form.hidden || !hasFuel) return ''
    if (phase === 'offline')
      return 'Keep clear of the ground. Hover uses fuel. Climb away if retry fails.'
    if (phase === 'supported')
      return hoverLevel < 1 ? 'Launch sets a 3 m/s climb. Choose Zero rates to hover.' : ''
    if (settling) return 'Wait for stable support before launch.'
    if (mode === 'ascent')
      return 'To orbit guides the climb, coast and final burn. Cut cancels ascent.'
    if (mode === 'approach' && roughApproach)
      return 'At hover, choose Rate. Adjust East or North to find a clear site.'
    if (mode === 'approach') return 'At a low hover, choose Rate and Settle −0.5 over clear ground.'
    if (lastAssignment === bearingSteps.zero || lastAssignment === bearingSteps.slowing)
      return `Zero rates can take minutes. Drift may rise at first. At ${surveyApproachDrift} m/s or less, choose Auto → Approach.`
    if (lastAssignment === bearingSteps.coastDown)
      return 'Choose Cut to stop Rate. Watch Pad gap as you coast down to 4.5 km.'
    if (lastAssignment === bearingSteps.coastFree)
      return 'Choose Cut to stop Rate. Close this panel to scan.'
    if (lastAssignment === bearingSteps.approach)
      return 'Choose Auto → Approach to reach a low hover.'
    if (autoMenu)
      return 'Approach slows to a low hover. To orbit guides ascent. Neither follows a mark.'
    if (external) return 'Manual cuts thrust. Adjusting throttle takes control.'
    if (mode === 'rate') {
      if (roughApproach)
        return 'Watch Pad gap. Climb if needed, then try another direction.' + rateKeys
      if (demand.vertical > 0)
        return '↑↓ adjust climb. Zero rates to hover. On airless worlds, try Auto → To orbit once clear.'
      if (demand.vertical < 0)
        return 'Aim for 0.5 m/s down, drift below 0.5 m/s and tilt below 5°.' + rateKeys
      if (demand.east || demand.north)
        return 'Zero rates stops drift in a hover. Settle slows drift as you descend.' + rateKeys
      return 'Hover uses fuel. Choose Settle −0.5 to land on clear ground.' + rateKeys
    }
    return (
      (mode === 'level' ? 'Level keeps you upright. ' : 'Choose Level to stop spinning. ') +
      '↑↓ trim thrust. Hover balances weight when upright.'
    )
  }

  // On a short phone only the first row may be visible. Reserve the
  // same spot for Settle before and after selecting Rate, so a repeated
  // tap on Rate never starts the descent. Keep one button and tab stop.
  const short = window.matchMedia?.(
    '(orientation: portrait) and (300px <= width) and (height < 700px)',
  )
  function placeSettle() {
    if (short?.matches) auto.before(settle)
    else zero.before(settle)
  }
  if (short?.matches) placeSettle()
  short?.addEventListener(
    'change',
    () => {
      placeSettle()
      controls()
    },
    options,
  )

  function controls() {
    const pilot = mode === 'approach' || mode === 'ascent'
    const guided = pilot || autoMenu
    const rate = mode === 'rate'
    const edit = !form.hidden
    const fly = flying && !edit
    fold.ariaExpanded = String(!paused && !tools.hidden)
    fold.disabled = paused
    close.hidden = paused
    mark.hidden = paused || !enabled
    mark.ariaExpanded = String(edit)
    cut.hidden = paused || !flying
    modeRow.hidden = !fly
    for (const key of ['manual', 'level', 'rate'] as const)
      direct[key].ariaPressed = String(!external && mode === key)
    direct.manual.ariaDescription = external ? 'Take control and cut thrust' : ''
    auto.ariaExpanded = String(guided)
    auto.ariaPressed = String(pilot)
    auto.disabled = pilot
    adjust.hidden = !fly || guided
    choices.hidden = !rate
    match.hidden = adjust.hidden || rate
    match.disabled = !(hoverLevel >= 0 && hoverLevel <= 1)
    zero.hidden = adjust.hidden || !rate
    settle.disabled = zero.hidden || phase === 'offline'
    settle.hidden = short?.matches ? !fly || autoMenu : settle.disabled
    approach.hidden = ascent.hidden = !fly || !guided
    approach.ariaPressed = String(mode === 'approach')
    ascent.ariaPressed = String(mode === 'ascent')
    retry.hidden = !fly || phase !== 'offline'
    pace.hidden = !fly || phase === 'offline' || (!settling && !pilot && (!rate || autoMenu))
    pace.disabled = !settling && nearGround
    writeReading(pace, 'Pace ' + ticks + '×')
    night.hidden = !enabled || !rings || edit
    night.ariaPressed = String(nightOn)
    writeReading(night, nightOn ? 'Night ' + rings + '\u00a0m' : 'Night view')
    night.ariaDescription = nightOn ? 'Range rings every ' + rings + ' metres' : ''
    outside.hidden = launch.hidden = !enabled || phase !== 'supported' || edit
    launch.disabled = !hasFuel
    launch.ariaDescription = hasFuel ? '' : 'No fuel for liftoff'
    if (!adjust.hidden) syncTrim()
    writeReading(help, guidance())
  }

  function trim(value: number) {
    if (paused || !flying || adjust.hidden) return
    if (mode === 'rate') {
      demand[axis] = value
      issue({ type: 'rate', ...demand })
    } else {
      throttleDemand = value
      issue({ type: 'throttle', value })
    }
    syncTrim()
  }
  function step(direction: number) {
    range.stepUp(direction)
    trim(range.valueAsNumber)
  }
  range.addEventListener('input', () => trim(range.valueAsNumber), options)
  less.onclick = (event) => {
    if (!repeatedChoice(event)) step(-1)
  }
  more.onclick = (event) => {
    if (!repeatedChoice(event)) step(1)
  }
  match.onclick = () => trim(hoverLevel)
  function preset(vertical: number) {
    if (mode !== 'rate') return
    axis = 'vertical'
    demand.east = demand.north = 0
    trim(vertical)
  }
  settle.onclick = (event) => {
    if (!repeatedChoice(event)) preset(-0.5)
  }
  zero.onclick = (event) => {
    if (repeatedChoice(event)) return
    preset(0)
    // On a short screen only one row may fit. Keep the axes in reach
    // over rough ground and bring back Settle once the site clears.
    if (short?.matches && (nearGround || inFinalApproach) && event.detail) {
      rememberChoice(event)
      revealChoice(roughApproach ? choices : settle)
    }
  }
  for (const target of targets)
    target.node.onclick = (event) => {
      if (repeatedChoice(event)) return
      axis = target.axis
      syncTrim()
    }
  // On a short phone the direct keys replace the Auto choices in place.
  // Quick repeats stay with the original spot, even in a burst of taps.
  // Leave Cut, keyboard input and taps elsewhere available immediately.
  let lastChoice: { x: number; y: number; at: number } | undefined
  function rememberChoice(event: MouseEvent) {
    lastChoice =
      event.detail > 0 ? { x: event.clientX, y: event.clientY, at: event.timeStamp } : undefined
  }
  function repeatedChoice(event: MouseEvent) {
    if (
      lastChoice &&
      event.detail > 0 &&
      event.timeStamp - lastChoice.at < 500 &&
      Math.hypot(event.clientX - lastChoice.x, event.clientY - lastChoice.y) <= 12
    ) {
      lastChoice.at = event.timeStamp
      return true
    }
    lastChoice = undefined
    return false
  }
  for (const key of ['manual', 'level', 'rate'] as const)
    direct[key].onclick = (event) => {
      if (repeatedChoice(event)) return
      autoMenu = false
      if (key === 'rate' && lastAssignment === bearingSteps.zero && short?.matches)
        rememberChoice(event)
      if (key !== mode || external) issue({ type: 'mode', mode: key })
      else controls()
    }
  const autoLabel = document.createElement('span')
  autoLabel.textContent = auto.textContent
  const backLabel = document.createElement('span')
  backLabel.textContent = '‹ Modes'
  auto.replaceChildren(autoLabel, backLabel)
  function revealChoice(choice: HTMLElement) {
    // The pilot may have scrolled down to a mark or mission. Reveal
    // command feedback on a tap, without fighting later scrolling.
    deck.scrollTop = readings.scrollTop = 0
    choice.scrollIntoView({ block: 'nearest' })
  }
  auto.onclick = (event) => {
    if (autoMenu) rememberChoice(event)
    else lastChoice = undefined
    autoMenu = !autoMenu
    controls()
    revealChoice(autoMenu ? approach : auto)
  }
  for (const [choice, program] of [
    [approach, 'approach'],
    [ascent, 'ascent'],
  ] as const)
    choice.onclick = (event) => {
      rememberChoice(event)
      revealChoice(choice)
      issue({ type: 'mode', mode: program })
    }
  flightContact(cut, lifetime.signal, () => {
    issue({ type: 'cut' })
    closeMark()
  })
  close.onclick = () => {
    issue({ type: 'close' })
    if (deck.contains(document.activeElement)) focusFlight()
  }
  launch.onclick = () => issue({ type: 'launch' })
  outside.onclick = () => {
    if (!outside.hidden) issue({ type: 'disembark' })
  }
  pace.onclick = (event) => {
    if (!repeatedChoice(event)) issue({ type: 'pace' })
  }
  night.onclick = () => issue({ type: 'night' })
  retry.onclick = () => issue({ type: 'retry' })
  fold.onclick = () => {
    tools.hidden = !tools.hidden
    form.hidden = true
    autoMenu = false
    controls()
    tools.scrollTop = 0
  }

  // The form covers the flight controls. Give them back when the pilot has
  // to fly, without leaving the keyboard in a field that is gone.
  function closeMark() {
    if (form.hidden) return
    const typing = form.contains(document.activeElement)
    form.hidden = true
    controls()
    tools.scrollTop = 0
    if (typing) focusFlight()
  }
  // The form can close under a finger that is on its way to Set mark. Ignore
  // the controls that take its place until that tap or Enter has passed. Enter
  // on Cut and the rest of the header still works.
  function yieldMark() {
    if (form.hidden) return
    closeMark()
    tools.inert = true
    clearTimeout(yieldTimer)
    yieldTimer = setTimeout(() => {
      yieldTimer = undefined
      tools.inert = paused
    }, 500)
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || yieldTimer === undefined) return
      if (deck.contains(document.activeElement)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    { signal: lifetime.signal, capture: true },
  )
  function fill(lat: number, lon: number) {
    latitude.value = fixed(lat, 7)
    longitude.value = fixed(lon, 7)
    writeReading(error, '')
  }
  mark.onclick = () => {
    form.hidden = !form.hidden
    tools.hidden = false
    if (!form.hidden)
      fill(
        Number.isFinite(targetLat) ? targetLat : lat,
        Number.isFinite(targetLon) ? targetLon : lon,
      )
    controls()
    tools.scrollTop = 0
  }
  button('Here').onclick = () => fill(lat, lon)
  remove.onclick = () => {
    form.hidden = true
    controls()
    issue({ type: 'mark', site: null })
  }
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (form.hidden || !enabled) return
      const parse = (input: HTMLInputElement) => {
        const text = input.value.trim().replace('−', '-').replace(',', '.')
        return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN
      }
      const x = parse(latitude),
        y = parse(longitude)
      if (!(Math.abs(x) <= 90 && Math.abs(y) <= 180)) {
        writeReading(error, 'Use −90 to 90° latitude and −180 to 180° longitude.')
        const invalid = Math.abs(x) <= 90 ? longitude : latitude
        invalid.focus()
        return
      }
      form.hidden = true
      controls()
      issue({ type: 'mark', site: { latitude: x, longitude: y } })
      focusFlight()
    },
    options,
  )

  deck.addEventListener(
    'click',
    (event) => {
      if (
        event.detail &&
        event.target instanceof Element &&
        event.target.closest('button, input[type=range]') &&
        deck.contains(document.activeElement)
      )
        focusFlight()
    },
    options,
  )
  deck.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault()
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      if (!form.hidden) mark.click()
      else if (autoMenu) auto.click()
      focusFlight()
    },
    options,
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        paused ||
        !flying ||
        deck.hidden ||
        root.hidden ||
        document.hidden ||
        adjust.hidden ||
        tools.hidden ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        (event.target !== document.body && event.target !== document.getElementById('space'))
      )
        return
      if (
        event.key !== 'ArrowUp' &&
        event.key !== 'ArrowDown' &&
        (mode !== 'rate' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight'))
      )
        return
      if (document.querySelector(modal)) return
      event.preventDefault()
      if (mode === 'rate') {
        axis =
          event.key === 'ArrowRight' || event.key === 'ArrowLeft'
            ? 'east'
            : event.shiftKey
              ? 'north'
              : 'vertical'
        syncTrim()
      }
      step(event.key === 'ArrowDown' || event.key === 'ArrowLeft' ? -1 : 1)
    },
    options,
  )

  function read(index: number, value: number) {
    const item = motion[index]!
    // Keep room for the unit even during a high orbital pass.
    const [amount, unit] = (
      Math.abs(value) >= 1e6 && Math.abs(value) < 1e9
        ? fixed(value / 1e6) + (index ? ' Mm/s' : ' Mm')
        : measure(value, index > 0)
    ).split(' ')
    writeReading(item.value, amount!)
    writeReading(item.unit, unit ?? '')
  }

  function update(
    display: LandingDisplay,
    visible: boolean,
    assignment = '',
    flightPaused = false,
    holdHint = '',
    session?: Pick<Session, 'flight' | 'autopilot' | 'planner' | 'journal'>,
  ) {
    if (lifetime.signal.aborted) return
    if (!visible || !display.active) {
      if (!deck.hidden) {
        field.hide()
        deck.hidden = true
        next = 0
      }
      return
    }
    const pausedFlight = flightPaused ? session?.flight : undefined
    const pauseChanged = paused !== flightPaused
    if (pauseChanged) {
      paused = flightPaused
      deck.classList.toggle('ldPaused', paused)
      // Leave the pilot's draft, fold state, scroll position and selected
      // axis alone. The readouts and safety notices stay accessible.
      tools.inert = paused || yieldTimer !== undefined
    }
    const fuelAvailable = display.fuel > 0
    const critical =
      display.phase === 'crashed' ||
      display.phase === 'fault' ||
      display.phase === 'offline' ||
      !fuelAvailable
    // A dry tank rules out liftoff. It does not prevent a field
    // excursion or filing the report that survived a reload.
    let instruction = !critical || display.phase === 'supported' ? assignment : ''
    // Once Approach is flying, its hover and Settle prompts take over.
    const recovering =
      display.mode === 'approach' ||
      (display.mode === 'rate' && display.vertical <= 0 && display.reading.gap < 40)
    if (
      (recovering || display.settling) &&
      (instruction === bearingSteps.approach ||
        instruction === bearingSteps.approaching ||
        instruction === bearingSteps.zero ||
        instruction === bearingSteps.slowing ||
        instruction === bearingSteps.brake ||
        instruction === bearingSteps.climb ||
        instruction === bearingSteps.check)
    )
      instruction = ''
    const returning = field.walking
    if (display.excursion) {
      phase = display.phase
      mode = display.mode
      if (!returning) {
        deck.hidden = false
        flying = enabled = false
        form.hidden = true
      }
      if (field.update(display, instruction)) samples++
      return
    }
    field.update(display)
    const ground = display.reading
    const ready =
      display.canFly &&
      display.phase !== 'crashed' &&
      display.phase !== 'fault' &&
      display.phase !== 'preparing'
    const now = performance.now()
    // Manual means no local assist. A program started outside the deck can
    // still own the ship. Orbital Approach uses the same computer itself.
    const controller = display.mode === 'manual' ? externalGuidance(session) : ''
    const changed =
      returning ||
      external !== controller ||
      mode !== display.mode ||
      phase !== display.phase ||
      enabled !== ready ||
      body !== ground.bodyId
    const near = ground.gap <= 4 || display.phase !== 'free'
    // The ship's centre can shift as the pads settle on a slope.
    const siteHazard = display.siteHazard || ground.hazard
    // Changes to the available controls bypass the telemetry sampling interval.
    const hoverUnavailable = !(display.hover >= 0 && display.hover <= 1)
    const requested = display.throttleDemand ?? display.throttle
    const refresh =
      changed ||
      pauseChanged ||
      hasFuel !== fuelAvailable ||
      lastAssignment !== assignment ||
      settling !== display.settling ||
      deck.hidden ||
      near !== nearGround ||
      ticks !== display.pace ||
      nightOn !== !!display.night ||
      rings !== (display.nightRings ?? 0) ||
      match.disabled !== hoverUnavailable
    if (
      !refresh &&
      now < next &&
      hazard === siteHazard &&
      Boolean(throttleDemand) === Boolean(requested) &&
      Object.is(targetLat, display.target?.latitude ?? NaN) &&
      Object.is(targetLon, display.target?.longitude ?? NaN)
    )
      return
    samples++
    next = now + 100
    if (changed || deck.hidden) {
      stopPending = false
      // A fuel check can outlast the repeat window. Time the replacement
      // from when the direct keys actually return under the pilot's finger.
      if (deck.hidden) lastChoice = undefined
      else if (autoMenu && lastChoice && (display.mode === 'approach' || display.mode === 'ascent'))
        lastChoice.at = now
      if (returning || deck.hidden || !ready || body !== ground.bodyId || phase !== display.phase) {
        form.hidden = true
        if (returning || deck.hidden || phase !== display.phase) tools.hidden = false
        tools.scrollTop = 0
      }
      autoMenu = false
      axis = 'vertical'
    }
    if (deck.hidden) deck.hidden = false
    const showRates =
      mode !== 'rate' && (assignment === bearingSteps.zero || assignment === bearingSteps.slowing)
    const showAuto = lastAssignment === bearingSteps.slowing && assignment === bearingSteps.approach
    mode = display.mode
    external = controller
    phase = display.phase
    body = ground.bodyId
    hazard = siteHazard
    lastAssignment = assignment
    roughApproach = roughSite(ground.gap, hazard)
    enabled = ready
    flying = ready && phase !== 'supported'
    ticks = display.pace
    nearGround = near
    inFinalApproach = ground.gap <= 40
    settling = display.settling
    nightOn = !!display.night
    rings = display.nightRings ?? 0
    lat = ground.latitude
    lon = ground.longitude
    targetLat = display.target?.latitude ?? NaN
    targetLon = display.target?.longitude ?? NaN
    const sync =
      (requested !== throttleDemand && mode !== 'rate') ||
      display.vertical !== demand.vertical ||
      display.east !== demand.east ||
      display.north !== demand.north
    throttleDemand = requested
    hoverLevel = display.hover
    hasFuel = fuelAvailable
    const power = hasFuel ? display.throttle : 0
    for (const key of axes) demand[key] = display[key]
    if (refresh) {
      earth.hidden =
        phase !== 'supported' || body !== 'moon' || session?.journal?.mode !== 'sandbox'
      controls()
    } else {
      if (!adjust.hidden && sync) syncTrim()
      writeReading(help, guidance())
    }

    const drift = Math.hypot(ground.east, ground.north)
    const hovering =
      enabled &&
      phase === 'free' &&
      mode === 'rate' &&
      power > 0 &&
      !hoverUnavailable &&
      !display.vertical &&
      !display.east &&
      !display.north &&
      Math.abs(ground.vertical) < 0.08 &&
      drift < 0.08 &&
      ground.tilt < 5
    const assist = external || modes[mode]
    const state = settling
      ? 'Settling'
      : phases[phase] || (paused && hovering ? 'Rate assist · Hover' : enabled ? assist : 'Standby')
    if (refresh || title.textContent !== ground.name)
      fold.ariaDescription = ground.name + ' · ' + state
    writeReading(title, ground.name)
    writeReading(status, state)
    read(0, ground.gap)
    const vertical = motion[1]!
    writeReading(
      vertical.label,
      ground.vertical < -0.005 ? 'Down' : ground.vertical > 0.005 ? 'Up' : 'Vertical',
    )
    read(1, Math.abs(ground.vertical))
    const direction = Math.round((4 * Math.atan2(ground.east, ground.north)) / Math.PI)
    writeReading(
      motion[2]!.label,
      drift >= 0.1 ? 'Drift ' + directions[(direction + 8) % 8] : 'Drift',
    )
    read(2, drift)
    writeReading(tilt, fixed(ground.tilt) + '°')
    writeReading(slope, fixed(ground.slope) + '°')
    writeReading(site, hazard || !ground.eligible ? 'Check site' : '✓ Clear site')
    site.classList.toggle('ldCaution', !!hazard || !ground.eligible)
    writeReading(thrust, powerLabel(power))
    writeReading(hover, powerLabel(hoverLevel))
    writeReading(
      fuel,
      (display.fuel > 0 && display.fuel < 1 ? '<1' : fixed(display.fuel, 0)) + ' kg',
    )
    bar.style.width = percent(power)
    if (tick.hidden !== match.disabled) tick.hidden = match.disabled
    tick.style.left = percent(hoverLevel)
    const final = flying && ground.gap < 40 && ground.vertical <= 0
    const descent = flying ? panelDescentAdvice(display, session) : ''
    const sideways = final && drift >= 0.5
    const tipped = final && ground.tilt >= 5
    vertical.value.classList.toggle('ldCaution', !!descent)
    motion[2]!.value.classList.toggle('ldCaution', sideways)
    tilt.classList.toggle('ldCaution', tipped)
    const urgent =
      descent === brakeAdvice ||
      descent === thrustAdvice ||
      descent === turnAdvice ||
      (!!descent && descent === display.message)
    deck.classList.toggle('ldCritical', critical || urgent)
    const advice = descent || (sideways ? driftAdvice : tipped ? 'Level to under 5° tilt' : '')
    // Above the 5 km local approach, the site under the orbit can change
    // every second. Keep “Check site” but give the command status its line.
    const notice = display.refused || display.approachNotice
    const deferSite = notice && flying && phase === 'free' && hasFuel && ground.gap > 5000
    let caution = (!deferSite && hazard) || (!ground.eligible ? 'Landing unavailable' : advice)
    if (phase === 'offline')
      caution = hasFuel ? 'Landing gear offline · climb or retry' : 'Landing gear offline · retry'
    // The site still reads “Check site”. Keep a forecast or the brake
    // command visible above the changing terrain during a fast fall.
    else if (descent && (!final || urgent)) caution = descent
    if (phase === 'crashed' || phase === 'fault') caution = display.message || phases[phase]
    else if (!hasFuel) {
      const empty = throttleDemand > 0 ? 'No fuel · Thrust off' : 'Fuel exhausted'
      // On the pads the mission can pair the empty tank warning with
      // an action the pilot can still take, such as Scan. Keep one line.
      if (
        phase === 'supported' &&
        !caution &&
        !throttleDemand &&
        assignment.startsWith('Out of fuel · ')
      ) {
        caution = assignment
        instruction = ''
      } else caution = caution ? caution + ' · ' + empty : empty
    }
    let showStop = false
    if (
      !critical &&
      flying &&
      (phase === 'free' || phase === 'contact') &&
      !external &&
      !settling &&
      mode !== 'ascent' &&
      (descent === fuelAdvice || (!descent && display.message.startsWith('Low fuel')))
    ) {
      showStop =
        stopPending &&
        mode === 'rate' &&
        phase === 'free' &&
        !paused &&
        !autoMenu &&
        !notice &&
        !!session &&
        canFinishStop(display, session.flight)
      caution = showStop
        ? 'Low fuel · Zero rates to stop'
        : lowFuelCue(display, session?.flight, autoMenu, short?.matches)
    }
    // The mission below the gauges can be unrelated to the landing.
    // Rate holds altitude. Keep the next step visible over falling terrain
    // and warn in time to stop a sideways move into rising ground.
    let landingStep = ''
    if (
      !paused &&
      flying &&
      !autoMenu &&
      inFinalApproach &&
      phase === 'free' &&
      !notice &&
      hasFuel &&
      descent !== fuelAdvice &&
      !display.message.startsWith('Low fuel')
    ) {
      const rough = roughApproach && caution === hazard
      const translating = mode === 'rate' && (demand.east || demand.north)
      const lowRate = lowRateCue(display)
      if (lowRate) caution = lowRate
      else if (
        mode === 'rate' &&
        ground.gap <= 5 &&
        !hoverUnavailable &&
        ((rough && (demand.vertical < 0.8 || translating)) || (!caution && translating))
      ) {
        caution = translating ? 'Low gap · Zero rates, then climb' : climbAdvice
      } else if (mode === 'approach' && display.message.startsWith('Hover ·')) {
        if (rough) caution += ' · Rate to move'
        else landingStep = 'To land · Rate → Settle −0.5'
      } else if (hovering) {
        if (rough) caution += ' · Adjust East or North'
        else landingStep = 'To land · choose Settle −0.5 below'
      } else if (translating && !demand.vertical) {
        // The drift caution replaces the pilot line as the site clears.
        // Keep the command visible without displacing a landing hazard.
        const stop = 'Zero rates to stop drift'
        if (rough) caution += ' · Zero rates to stop'
        else if (caution === driftAdvice && power > 0 && !hoverUnavailable) caution = stop
        else landingStep = stop
        showStop = !hazard && ((!caution && !holdHint) || caution === stop)
      }
    }
    stopPending = showStop
    // A new danger names a control to use now. Show it in place of the form.
    // The pilot can still open the form again while the same danger lasts.
    if (!paused) {
      const impact = urgent || caution.startsWith('Impact risk')
      const danger = !flying ? 0 : impact ? 2 : caution.startsWith('Low fuel') ? 1 : 0
      if (danger > alarm) yieldMark()
      alarm = danger
    }
    // Short phones have space for one line above the thrust readout.
    const heavy =
      caution === thrustAdvice && display.refused && display.message === 'Too heavy to hover'
    writeReading(warning, heavy ? 'Impact risk · ' + display.message : caution)
    // The normal objective strip is hidden while the landing panel owns the HUD.
    // Keep mission instructions separate from terrain and gear warnings.
    const modesMenu = autoMenu && short?.matches
    const backToRate = 'Modes → Rate → Zero rates'
    if (instruction === bearingSteps.zero && modesMenu) instruction = backToRate
    if (
      instruction === bearingSteps.slowing &&
      !paused &&
      !tools.hidden &&
      !pace.hidden &&
      !pace.disabled &&
      mode === 'rate' &&
      ticks === 1
    )
      instruction += ' · Pace 4×'
    writeReading(missionText, instruction)
    if (mission.hidden === !!instruction) mission.hidden = !instruction
    // A short portrait screen may fit only one row. Reveal the next
    // command once at each handover. Leave later scrolling and edits alone.
    if (
      (showRates || showAuto) &&
      short?.matches &&
      mode === 'rate' &&
      !paused &&
      !tools.hidden &&
      !zero.hidden &&
      !display.vertical &&
      !display.east &&
      !display.north
    ) {
      if (showRates) revealChoice(zero)
      else if (zero.getBoundingClientRect().bottom > tools.getBoundingClientRect().top)
        revealChoice(auto)
    }
    // On short phones the Auto buttons can scroll the note out of view.
    // Show the result once beside the instruments, behind safety warnings.
    const showNotice = !critical && !caution && notice
    const feedback =
      modesMenu && display.message === driftRequired
        ? driftWarning + ' · ' + backToRate
        : display.message
    writeReading(
      note,
      heavy || showNotice || display.message === warning.textContent ? '' : display.message,
    )
    // A refused request has its own line, so it never hides a danger.
    writeReading(
      pilot,
      showNotice
        ? feedback
        : flying && hasFuel && !paused && !form.hidden
          ? 'Close ⚑ Mark for flight controls'
          : holdHint || (!critical && !caution && landingStep) || (paused ? note.textContent : ''),
    )
    // A zero sample can be a deliberate coast. Level leaves thrust to
    // the pilot, and a scheduled burn need not brake the ship.
    const autopilot = session?.autopilot
    const local =
      flying &&
      !autopilot?.engaged &&
      !session?.planner?.guidance &&
      (mode === 'ascent' || mode === 'approach' || mode === 'rate')
    const guided =
      pausedFlight &&
      (autopilot?.engaged
        ? autopilot.request?.program === 'descend' ||
          (autopilot.request?.program === 'ascend' && autopilot.phase === 'steering')
        : local) &&
      canBrake(pausedFlight, display, local ? 'local' : 'orbital')
    // Pausing can retain the last local burn even when it will run dry.
    const conditional = guided || (!local && power > 0 && !urgent && descent !== fuelAdvice)
    const prediction =
      pausedFlight && !settling && phase !== 'supported'
        ? (flightWarning(pausedFlight, conditional ? 'powered' : 'unpowered') ?? '')
        : ''
    const checkThrust = power > 0 && prediction === 'Impact risk · Thrust off'
    writeReading(forecast, checkThrust ? thrustAdvice : prediction)
    // Keep independent alerts (e.g. a collision with another body) amber.
    forecast.classList.toggle(
      'ldCaution',
      paused && (!power || checkThrust) && !prediction.endsWith('without thrust'),
    )
    writeReading(location, 'Here · ' + coordinates(lat, lon))
    if (remove.hidden !== (display.target === null)) remove.hidden = display.target === null
    writeReading(
      bearing,
      display.target
        ? '⚑ ' +
            (Number.isFinite(display.bearing)
              ? String((Math.round(display.bearing) + 360) % 360).padStart(3, '0') + '°'
              : '—') +
            ' · ' +
            measure(display.distance) +
            ' to mark'
        : '',
    )
  }

  return {
    update,
    /** Whether Zero rates is on the deck and would change anything. */
    zeroReady(reveal: boolean) {
      if (paused || mode !== 'rate' || (!demand.vertical && !demand.east && !demand.north))
        return false
      if (!zero.getClientRects().length) return false
      if (reveal) zero.scrollIntoView({ block: 'nearest' })
      return true
    },
    stats: () => ({
      samples,
      commands,
      visible: !deck.hidden,
      mode,
      phase,
      walking: field.walking,
      ...field.stats(),
    }),
    dispose() {
      field.hide()
      lifetime.abort()
      deck.hidden = true
      deck.remove()
    },
  }
}
