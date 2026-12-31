import type {
  DockReading,
  Finish,
  Outfit,
  Payload,
  PortCommand,
  PortDisplay,
  PortPanel,
  Settings,
} from '../core/contracts'
import { label } from '../core/labels'
import {
  dockingFuel,
  finishes,
  highOrbitAltitude,
  highOrbitFeeKg,
  payloads,
  pilotRange,
  stagingRange,
} from '../core/ports'
import { relayDiscountPercent, spectrometerBonusPercent } from '../game/payload'
import { tooFastForTug, tooLowForTug } from '../physics/meeting'
import { portInput } from './portInput'
import { adaptAutopilotPath, measure, onAutopilotPathChange, writeReading } from './readings'
import styles from './portPanel.css?inline'

const effects: Record<Payload, string> = {
  standard: 'Stock sensors and drive',
  spectrometer: '+' + spectrometerBonusPercent + '% scan speed and range',
  relay: '−' + relayDiscountPercent + '% jump fuel and cooldown',
}
const paint: Record<Finish, string> = {
  ivory: '#f7f2de;--trim:#ff6815',
  cobalt: '#2356ae;--trim:#f1f4ed',
  vermilion: '#da4025;--trim:#ffcf81',
  graphite: '#434e5f;--trim:#ecd07b',
}
const glyphs: Record<Payload, string> = {
  standard: '<path d="M6 9h28l4 5v12l-4 5H6l-4-5V14Z M8 13h24v14H8Z M14 17v6m6-6v6m6-6v6"/>',
  spectrometer:
    '<path d="M8 8h23l7 7v10l-6 6H8l-6-6V14Z"/><circle cx="14" cy="20" r="8" fill="#235952"/><circle cx="14" cy="20" r="4" fill="#81e5c2"/><circle cx="29" cy="20" r="5" fill="#599ad2"/><path d="M11 5h12" stroke="#81e5c2" stroke-width="3"/>',
  relay:
    '<path d="m10 5 25 25A18 18 0 0 1 10 5Z" fill="#7894a9"/><path d="m10 5 25 25M17 12l14-3-3 14M10 28l-5 7h14l-3-6" stroke="#f5cd8b"/><circle cx="31" cy="9" r="3" fill="#ffca7b"/>',
}
const modes = ['approach', 'manual', 'brake', 'clear', 'retreat'] as const
const modeLabels: Record<PortDisplay['mode'], string> = {
  approach: 'Guided',
  manual: 'Manual',
  brake: 'Brake',
  retreat: 'Abort',
  clear: 'Move clear',
}
const clearHint = 'Uses fuel to move 125\u00a0m sideways and brake.'
const readyHint = 'Ready to dock. Press Capture.'
const transferHint = `Two-body assist · Skip to ${stagingRange} m, then dock.`
const towHint = `Free tow · Skip to ${stagingRange} m, then dock.`
const quantity = new Intl.NumberFormat('en-CA')
const approachFuel = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 })
// Keep the units and precision chosen by measure and the exact hundredths on a quote.
const groupDigits = (digits: string) => quantity.format(Number(digits))
const grouped = (reading: string) => reading.replace(/^-?\d{4,}/, groupDigits)
const highOffer = `Tug for long transfers · ${highOrbitFeeKg}\u00a0kg fee. Full tank required.`
const highTitle = `${quantity.format(highOrbitAltitude / 1000)} km above Jupiter`
const highHint = 'Two-body tug · Skip the coast, then use Autopilot → Fly to…'
const closingWarning = 'Brake to 0.30 m/s or less'
const closingLimit = 'Capture limit · 0.30 m/s closing speed'
function rangeChange(rate: number) {
  if (Math.abs(rate) < 0.005) return 'Steady'
  return (rate > 0 ? 'Opening ' : 'Closing ') + measure(Math.abs(rate), true)
}
const bearings = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘']
const point = (x: number, y: number) =>
  Math.hypot(x, y) < 0.005 ? '' : bearings[(Math.round((Math.atan2(y, x) * 4) / Math.PI) + 8) % 8]!
const seconds = (value: number) => {
  const total = Math.ceil(value)
  const days = Math.floor(total / 86400)
  const clock = [Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
  return days ? quantity.format(days) + ' d ' + clock : clock
}

// The pilot plans before the next step. Use the current capture gate even
// when the pilot's routine message still describes the previous reading.
// Keep refusals, fender contacts and other flight notices verbatim.
function notice(data: PortDisplay, ready: boolean) {
  const { message } = data
  switch (message) {
    case 'Choose guided approach or fly the last kilometre by hand':
    case 'Manual · release to coast':
    case 'Approach · lining up':
    case 'Approach · closing':
    case 'Ready · choose Capture':
      return ''
    case 'Braking · matching port speed':
    case 'Port speed matched':
      return ready ? '' : message
    case closingWarning:
      return data.mode === 'manual' ? message : closingLimit
    default:
      return message
  }
}

function advice(data: PortDisplay, r: Readonly<DockReading>, leaving: boolean) {
  if (data.mode === 'clear') return clearHint
  if (data.mode === 'retreat') return 'Backing away and braking.'
  if (r.ready) return readyHint
  if (r.gap < -0.3)
    return data.mode === 'approach'
      ? 'Guidance will bring you back around the station.'
      : 'Behind the port. Choose Guided approach to go around.'
  if (data.mode === 'approach') return 'Guidance brakes for you. Press Capture when ready.'
  if (data.mode === 'brake') return 'Matching port speed.'
  if (leaving) return 'To leave, use Move clear before a retrograde burn.'
  if (r.gap < 5 && r.closing > 0.3) return 'Brake now or Abort to back away.'
  if (r.gap > 5 && r.closing > 0.1) return 'Brake early. Coast in below 0.2 m/s.'
  if (r.gap > 5) return 'You control braking. Release jets to coast.'
  return !data.align && r.angle > 5
    ? 'Use Align to point the nose. You control braking.'
    : 'Centre the diamond. Coast in below 0.2 m/s.'
}

function captureCue(data: PortDisplay, r: Readonly<DockReading>, leaving: boolean) {
  const { mode, message } = data
  if (mode === 'clear') return ''
  if (data.fuel <= 0) {
    if (r.ready && mode !== 'retreat') return readyHint
    return message === 'Out of propellant' ? '' : notice(data, r.ready)
  }
  if (r.ready || (message && message === r.warning)) return ''
  if (mode === 'retreat') return 'Choose Guided approach to try again.'
  if (leaving && r.warning === 'Moving away · match speed')
    return message.startsWith('Released') ? '' : 'To dock, match the port’s speed.'
  // Normal guided flight exceeds capture speed. Describe the target without
  // telling the pilot to counteract the jets. Capture still exposes the gate.
  if (mode === 'approach' && r.gap < -0.3) return 'Wait for the collar to come into view.'
  if (mode === 'approach' && r.gap > 0.85) {
    if (message === 'Approach · lining up') return 'Lining up · Target gap 0.4 m'
    if (message === 'Approach · closing' && r.closing > 0) return 'Closing · Target gap 0.4 m'
    return 'Target gap 0.4 m'
  }
  if (r.warning === closingWarning) return closingLimit
  return r.warning ? 'Capture check · ' + r.warning : ''
}

function controlHint(mode: PortDisplay['mode'], leaving: boolean, clear: boolean) {
  if (clear) return 'Close station controls to return to flight.'
  if (mode === 'clear' || leaving)
    return 'Keep station controls open until you’re clear of the arrays.'
  if (mode === 'brake') return 'Choose Guided approach or Manual to resume.'
  if (mode === 'manual')
    return 'Jets use fuel. Hold to accelerate. Align turns the nose. Pulse to centre the diamond.'
  return 'Jets use fuel. Brake matches motion. Abort backs away and brakes.'
}

// +X is screen right. SVG +Y points down. The inner ring marks 65 cm.
// Keep the diamond at the rim when off scale and retain the metric offset.
function sight() {
  return `<svg class="dpScope" viewBox="-48 -48 96 96" aria-hidden="true">
    <circle r="44" fill="#051320" stroke="#658498"/>
    <circle r="40" stroke="#83a6b9" stroke-dasharray="1 6.85" stroke-width="3"/>
    <path d="M-35 0h23m24 0h23M0-35v23M0 12v23" stroke="#526f84"/>
    <circle r="32" stroke="#cbe1e9" stroke-width="2.5" stroke-dasharray="39 11.265" transform="rotate(10)"/>
    <path d="M-44 0h12m64 0h12" stroke="#ffbc69" stroke-width="4"/>
    <circle class="dpRing" r="10"/><path d="M-3 0h6M0-3v6"/>
    <path class="dpShip" d="m0-6 6 6-6 6-6-6Z" fill="currentColor" stroke="#051320" stroke-width="1.5"/>
  </svg>`
}

export function createPortPanel(
  root: HTMLElement,
  issue: (c: PortCommand) => void,
  focus: () => void,
  settings?: Settings,
  checkpoint?: { available(): boolean; review(): void },
): PortPanel {
  const deck = document.createElement('section')
  deck.className = 'portPanel'
  deck.ariaLabel = 'Station controls'
  deck.hidden = true
  // Only fixed control names and geometry enter this template.
  deck.innerHTML = `
    <div class="dpHeader">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <path d="m11 4 10 0 7 7v10l-7 7H11l-7-7V11Z" stroke-width="2"/>
        <circle cx="16" cy="16" r="7"/><path d="M1 16h7m16 0h7" stroke="#ffbc69" stroke-width="3"/>
        <path d="M16 1v8m0 14v8"/>
      </svg>
      <div><b class="dpName"></b><small><strong class="dpMode"></strong> · <span class="dpState"></span></small></div>
      <button class="dpRetreat" aria-label="Abort" title="Back away from the collar and brake">Abort</button>
      <button class="dpClose" aria-label="Close station" title="Return to flight">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12m0-12L4 16"/></svg>
        <span>Close</span>
      </button>
      <span class="dpVisits"></span>
    </div>
    <button class="dpSupply dpPrimary" hidden aria-description="Free station supply for the approach. Dock for full service.">Request ${dockingFuel} kg of emergency fuel</button>
    <div class="dpBody">
      <div class="dpLocal">
        <div class="dpTelemetry">
          <div class="dpInstruments">
            ${sight()}
            <div><small>Probe gap</small><b class="dpGap"></b></div>
            <div><small class="dpTrend">Closing</small><b class="dpClosing"></b></div>
            <div><small>Offset <span></span></small><b class="dpOffset"></b></div>
            <div><small>Drift <span></span></small><b class="dpDrift"></b></div>
          </div>
          <div class="dpAttitude"><span>Range <b></b></span><span>Tilt <b></b></span><span>Spin <b></b></span></div>
        </div>
        <div class="dpGuidance" role="status" aria-atomic="true">
          <div class="dpAdvice"></div>
          <div class="dpLimit"></div>
        </div>
      </div>
      <div class="dpRemote">
        <div class="dpOrbit"></div>
        <div class="dpTransit" id="port-trip">
          <b class="dpTrip"></b>
          <p class="dpRoute"></p>
          <div class="dpCost">
            <div><small>Elapsed time</small><b></b></div>
            <div><small class="dpFuelLabel"></small><b></b></div>
            <div><small class="dpDeltaLabel"></small><b></b></div>
            <div class="dpRemaining"><small>Fuel left</small><b></b></div>
          </div>
        </div>
      </div>
      <div class="dpMessage" id="port-message" role="status"></div>
      <div class="dpTools">
        <div class="dpRow" role="group" aria-label="Docking mode">
          <button class="dpApproach">Guided approach</button>
          <button class="dpManual">Manual</button>
          <button class="dpBrake" title="Match the port’s motion">Brake</button>
        </div>
        <div class="dpRow dpClearRow">
          <button class="dpClear" aria-description="${clearHint}">Move clear</button>
          <span class="dpClearHint" role="status">${clearHint}</span>
        </div>
        <div class="dpRow">
          <button class="dpAlign" aria-label="Align" title="Point the nose along the port axis"></button>
          <button class="dpPace" aria-label="Pace" title="Change the number of flight steps per frame"></button>
          <button class="dpCapture">Capture</button>
        </div>
        <div class="dpJets" role="group" aria-label="Hold to fire jets"></div>
        <div class="dpHint"></div>
      </div>
      <div class="dpTransfer">
        <button class="dpQuote dpPrimary">Quote transfer</button>
        <button class="dpRewind" aria-haspopup="dialog" hidden>Earlier checkpoint</button>
        <button class="dpCancel">Cancel transfer</button>
        <button class="dpConfirm dpPrimary">Confirm transfer</button>
        <button class="dpConfirmTow dpPrimary">Confirm tow</button>
        <button class="dpConfirmHigh dpPrimary" aria-describedby="port-trip port-message">Confirm departure</button>
      </div>
      <div class="dpBay">
        <div class="dpServiceRow"><button class="dpService dpPrimary">Service ship</button><span>Refill the tank and restore hull and shield at no charge.</span></div>
        <div class="dpServiceRow dpHighOffer"><button class="dpQuoteHigh" aria-description="${highOffer}">Quote high orbit</button><span>${highOffer}</span></div>
        <small>Hull finish</small>
        <div class="dpPaint" role="group" aria-label="Hull finish">
          ${finishes.map((id) => `<button class="dp${label(id)}"><i style="--hull:${paint[id]}"></i>${label(id)}</button>`).join('')}
        </div>
        <small>Fitting bay · One payload</small>
        <div class="dpPayload" role="group" aria-label="Payload">
          ${payloads
            .map(
              (
                id,
              ) => `<button class="dp${label(id)}" aria-label="${label(id)}" aria-description="${effects[id]}">
            <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true">${glyphs[id]}</svg>
            <span><b>${label(id)}</b>${effects[id]}</span></button>`,
            )
            .join('')}
        </div>
      </div>
      <div class="dpGamepad" hidden>Pad ↑↓ select · A activate</div>
      <div class="dpPeriod"></div>
    </div>
    <div class="dpLeave">
      <button class="dpFlights" aria-label="Saves" aria-haspopup="dialog" aria-description="Check autosave status and open new or saved flights">Saves<span>Check autosave</span></button>
      <button class="dpMissions" aria-label="Missions" aria-haspopup="dialog" aria-describedby="port-mission">Missions<span id="port-mission"></span></button>
      <button class="dpDepart" aria-label="Depart" aria-description="Release at 0.55 m/s, then use Move clear to pass the arrays">Depart<span>0.55 m/s</span></button>
    </div>`
  const style = document.createElement('style')
  style.textContent = styles
  deck.prepend(style)
  root.append(deck)
  const lifetime = new AbortController()
  const find = (selector: string) => deck.querySelector<HTMLElement>('.dp' + selector)!
  const button = (id: string) => deck.querySelector<HTMLButtonElement>('.dp' + label(id))!
  const name = find('Name'),
    activeMode = find('Mode'),
    state = find('State'),
    visits = find('Visits')
  const body = find('Body'),
    local = find('Local'),
    tools = find('Tools'),
    bay = find('Bay'),
    leave = find('Leave')
  const message = find('Message'),
    tip = find('Advice'),
    clearNote = find('ClearHint'),
    limit = find('Limit'),
    hint = find('Hint')
  const jets = find('Jets'),
    gamepad = find('Gamepad')
  const gap = find('Gap'),
    closing = find('Closing'),
    trend = find('Trend'),
    offset = find('Offset'),
    drift = find('Drift')
  const direction = deck.querySelectorAll('.dpInstruments small span')
  const ship = deck.querySelector('.dpShip')!
  const attitude = deck.querySelectorAll('.dpAttitude b')
  const remote = find('Remote'),
    orbit = find('Orbit'),
    period = find('Period'),
    transit = find('Transit')
  const transfer = find('Transfer'),
    tripTitle = find('Trip'),
    route = find('Route'),
    fuelLabel = find('FuelLabel'),
    deltaLabel = find('DeltaLabel'),
    cost = find('Cost'),
    values = cost.querySelectorAll('b')
  const align = button('align'),
    requestFuel = button('supply'),
    pace = button('pace'),
    capture = button('capture')
  const service = button('service'),
    highRow = find('HighOffer'),
    quoteHigh = button('quoteHigh'),
    mission = find('Missions span'),
    depart = button('depart')
  const quote = button('quote'),
    rewind = button('rewind'),
    cancel = button('cancel'),
    confirm = button('confirm'),
    confirmTow = button('confirmTow'),
    confirmHigh = button('confirmHigh')
  let enableConfirmation = 0
  function guardConfirmation() {
    // Touch hit testing can reach Confirm even just outside its bounds,
    // including below Quote high orbit on a compact phone.
    // Cancel stays available and telemetry updates never restart the delay.
    clearTimeout(enableConfirmation)
    confirm.disabled = confirmTow.disabled = confirmHigh.disabled = true
    enableConfirmation = window.setTimeout(() => {
      confirm.disabled = confirmTow.disabled = confirmHigh.disabled = false
    }, 450)
  }
  const close = button('close'),
    abort = button('retreat')
  const modeButtons = modes.map(button)
  const finishesUI = finishes.map(button),
    payloadsUI = payloads.map(button)
  let outfit: Outfit
  let view = '',
    station = '',
    mode = '',
    lastMessage = '',
    lastWarning = ''
  let commands = 0,
    samples = 0,
    next = 0,
    rate = 0,
    autoAlign = false,
    rebounds: number | undefined
  let moving = false
  // Some mobile browsers hide the scroll bar between touches. Keep
  // the same hint for keyboard pilots without reading layout every frame.
  function scrollHint() {
    if (!deck.hidden)
      deck.classList.toggle('moreBelow', body.scrollTop + body.clientHeight < body.scrollHeight - 1)
  }
  const overflow = new ResizeObserver(scrollHint)
  for (const element of [body, tools, bay, limit, tip, message, hint, gamepad, find('Period')])
    overflow.observe(element)
  body.addEventListener('scroll', scrollHint, { passive: true, signal: lifetime.signal })
  onAutopilotPathChange(() => {
    if (!deck.hidden && deck.classList.contains('highOrbit'))
      writeReading(route, adaptAutopilotPath(highHint))
  }, lifetime.signal)
  function send(c: PortCommand) {
    commands++
    if (c.type !== 'move') next = 0
    issue(c)
  }
  const input = portInput(
    deck,
    jets,
    button('brake'),
    (axes) => {
      // Sending the final neutral sample may itself synchronously present.
      moving = true
      try {
        send({ type: 'move', ...axes })
      } finally {
        moving = false
      }
    },
    focus,
    () => send({ type: 'pause' }),
    lifetime.signal,
    settings,
  )
  function action(target: HTMLButtonElement, command: () => PortCommand) {
    target.onclick = (e) => {
      if (lifetime.signal.aborted || target.disabled || target.closest('[hidden], [inert]')) return
      const c = command()
      if (c.type !== 'align' && c.type !== 'pace') input.clear()
      send(c)
      if (e.detail && view !== 'highOrbit' && deck.contains(document.activeElement)) focus()
      if (e.detail && c.type === 'mode' && c.mode === 'manual' && !jets.hidden)
        jets.scrollIntoView({ block: 'nearest' })
    }
  }
  modes.forEach((key, i) => action(modeButtons[i]!, () => ({ type: 'mode', mode: key })))
  rewind.onclick = () => {
    if (!rewind.hidden && !deck.hidden && checkpoint?.available()) checkpoint.review()
  }
  for (const type of [
    'align',
    'pace',
    'capture',
    'supply',
    'quote',
    'quoteHigh',
    'cancel',
    'confirm',
    'confirmTow',
    'confirmHigh',
    'service',
    'flights',
    'missions',
    'depart',
    'close',
  ] as const)
    action(button(type), () => ({ type }))
  finishes.forEach((finish, i) =>
    action(finishesUI[i]!, () => ({ type: 'fit', outfit: { ...outfit, finish } })),
  )
  payloads.forEach((payload, i) =>
    action(payloadsUI[i]!, () => ({ type: 'fit', outfit: { ...outfit, payload } })),
  )
  deck.onkeydown = (event) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
    if (event.key === 'Escape' && !event.isComposing) {
      if (view !== 'highOrbit') return focus()
      event.preventDefault()
      if (!event.repeat) cancel.click()
    }
  }

  function instruments(data: PortDisplay, r: Readonly<DockReading>) {
    const scale = 10 / Math.max(0.65, r.offset / 3.6)
    ship.setAttribute(
      'transform',
      'translate(' + (r.right * scale).toFixed(1) + ' ' + (-r.up * scale).toFixed(1) + ')',
    )
    writeReading(gap, measure(r.gap))
    writeReading(trend, r.closing < -0.005 ? 'Opening' : 'Closing')
    writeReading(closing, measure(Math.abs(r.closing), true))
    writeReading(direction[0]!, point(r.right, r.up))
    writeReading(offset, measure(r.offset))
    writeReading(direction[1]!, point(r.across, r.vertical))
    writeReading(drift, measure(r.drift, true))
    writeReading(attitude[0]!, measure(r.range))
    writeReading(attitude[1]!, r.angle.toFixed(1) + '°')
    writeReading(attitude[2]!, r.spin.toFixed(1) + '°/s')
    // Suggest the side step when drifting out beyond the capture speed.
    const leaving = mode === 'manual' && r.closing < -0.08 && r.gap >= -0.3 && data.fuel > 0
    const clearing = mode === 'clear'
    const ready = r.ready && mode !== 'retreat' && !clearing
    const clear = clearing && data.message === 'Clear of arrays · speed matched'
    const feedback = notice(data, r.ready)
    const cue =
      data.fuel <= 0
        ? 'Out of propellant · Jets unavailable.'
        : feedback || advice(data, r, leaving)
    writeReading(tip, clearing ? '' : cue)
    writeReading(clearNote, clearing ? cue : clearHint)
    writeReading(message, '')
    writeReading(limit, captureCue(data, r, leaving))
    writeReading(hint, controlHint(data.mode, leaving, clear))
    local.classList.toggle('ready', ready)
    capture.classList.toggle('dpPrimary', ready)
    local.classList.toggle('leaving', leaving)
    close.classList.toggle('dpPrimary', clear)
    clearNote.classList.toggle('danger', clearing && data.fuel <= 0)
    const gate = mode !== 'manual' && r.warning === closingWarning ? closingLimit : r.warning
    if (capture.ariaDescription !== gate) capture.ariaDescription = gate
    tip.classList.toggle(
      'danger',
      data.fuel <= 0 ||
        r.gap < -0.3 ||
        feedback.startsWith('Safety fender') ||
        feedback.startsWith('Visit log full') ||
        feedback.startsWith('Too fast') ||
        feedback.startsWith('Brake now') ||
        (mode === 'manual' && r.gap < 5 && r.closing > 0.3),
    )
  }

  function controls(data: PortDisplay) {
    rate = data.pace
    autoAlign = data.align
    capture.disabled = !data.reading?.ready
    local.classList.toggle('clearing', mode === 'clear')
    modeButtons.forEach((node, i) => (node.ariaPressed = String(modes[i] === mode)))
    align.disabled = mode === 'approach'
    align.ariaPressed = String(align.disabled || data.align)
    writeReading(align, align.disabled ? 'Auto align' : data.align ? 'Align on' : 'Align off')
    writeReading(pace, 'Pace ' + data.pace + '×')
    pace.ariaDescription = data.pace + ' steps per frame'
    jets.hidden = mode !== 'manual'
  }

  function update(data: PortDisplay, visible: boolean, reportReady = false) {
    if (moving || lifetime.signal.aborted) return
    if (!visible) {
      if (!deck.hidden) {
        deck.hidden = true
        input.enable(false)
        input.clear()
      }
      return
    }
    if (rebounds !== data.rebounds) {
      rebounds = data.rebounds
      input.clear()
    }
    const { port, reading, berth, canPilot, canTransfer, quote: trip } = data
    const near = !!(canPilot && reading && port && !berth && !trip)
    const offerSupply = near && data.canSupply
    const stormwatch = berth && port?.bodyId === 'jupiter'
    const high = stormwatch && trip?.highOrbit === true
    const canQuoteHigh = stormwatch && data.canDepart && data.fuel === 18_000
    const atBay = berth && !high
    const flightView = near ? 'approach' : 'transfer'
    const quoteView = trip?.tow ? 'tow' : 'quote'
    const phase = berth ? (high ? 'highOrbit' : 'berthed') : trip ? quoteView : flightView
    const changed = deck.hidden || station !== (port?.bodyId ?? '') || phase !== view
    const now = performance.now()
    const controlsChanged =
      changed ||
      requestFuel.hidden === offerSupply ||
      mode !== data.mode ||
      (near &&
        (capture.disabled === reading?.ready || autoAlign !== data.align || rate !== data.pace)) ||
      (atBay &&
        (service.disabled === data.canService ||
          depart.disabled === data.canDepart ||
          quoteHigh.disabled === canQuoteHigh ||
          outfit.finish !== data.outfit.finish ||
          outfit.payload !== data.outfit.payload)) ||
      (!berth && !trip && quote.disabled === canTransfer)
    const refresh =
      controlsChanged ||
      now >= next ||
      lastMessage !== data.message ||
      lastWarning !== (reading?.warning ?? '')
    if (refresh) {
      samples++
      next = now + 100
      const returning =
        changed && view === 'highOrbit' && atBay && deck.contains(document.activeElement)
      if (changed) {
        input.clear()
        body.scrollTop = 0
        deck.hidden = false
        station = port?.bodyId ?? ''
        view = phase
        local.hidden = tools.hidden = abort.hidden = !near
        bay.hidden = visits.hidden = leave.hidden = !atBay
        highRow.hidden = !stormwatch
        close.hidden = berth || !!trip
        close.classList.remove('dpPrimary')
        remote.hidden = near || atBay
        orbit.hidden = high
        deck.classList.toggle('highOrbit', high)
        confirmHigh.hidden = !high
        cancel.hidden = cost.hidden = !trip
        if (trip) cancel.setAttribute('aria-describedby', 'port-trip port-message')
        else cancel.removeAttribute('aria-describedby')
        confirm.hidden = !trip || !!trip.tow || !!trip.highOrbit
        confirmTow.hidden = !trip?.tow || !!trip.highOrbit
        if (trip) guardConfirmation()
        writeReading(cancel, high ? 'Cancel' : trip?.tow ? 'Cancel tow' : 'Cancel transfer')
        writeReading(tripTitle, high ? highTitle : trip?.tow ? 'Station tow' : 'Two-burn transfer')
        writeReading(
          route,
          high ? adaptAutopilotPath(highHint) : trip?.tow ? towHint : transferHint,
        )
        writeReading(deltaLabel, high || trip?.tow ? 'Tug Δv' : 'Δv')
        period.hidden = !port || berth || !!trip
        if (port)
          writeReading(
            period,
            port.world +
              ' orbit · ' +
              measure(Math.sqrt(port.mu / port.radius), true) +
              ' · ' +
              quantity.format(Math.round(port.period / 60)) +
              ' min',
          )
      }
      mode = data.mode
      lastMessage = data.message
      rewind.hidden = !(
        canTransfer &&
        !trip &&
        (data.message === tooFastForTug || data.message === tooLowForTug) &&
        checkpoint?.available()
      )
      lastWarning = reading?.warning ?? ''
      outfit = data.outfit
      writeReading(name, port?.name ?? 'Orbital ports')
      if (high) {
        writeReading(activeMode, 'Flight held')
        writeReading(state, 'High orbit')
        message.classList.remove('confirmed')
        writeReading(message, 'There is no station in high orbit.')
      } else {
        // A fraction short of a full tank still needs service at Stormwatch.
        const kg = stormwatch ? Math.floor(data.fuel) : Math.round(data.fuel)
        const fuel = (data.fuel > 0 && data.fuel < 1 ? '<1' : quantity.format(kg)) + '\u00a0kg'
        writeReading(
          activeMode,
          berth ? 'Berthed' : near ? modeLabels[data.mode] : (port?.world ?? 'Station'),
        )
        writeReading(state, 'Fuel ' + fuel)
      }
      if (!near && !high) {
        // Only the flight menu has the verified autosave result. A fitting
        // message confirms the change to the ship currently at the berth.
        const fitted = berth && data.message.startsWith('Fitted · ')
        message.classList.toggle(
          'confirmed',
          berth &&
            (fitted ||
              data.message.startsWith('Docked at ') ||
              data.message.startsWith('Berth restored') ||
              data.message.startsWith('Service complete')),
        )
        writeReading(
          message,
          fitted
            ? `Refit applied · ${label(outfit.finish)} · ${label(outfit.payload)}`
            : data.message,
        )
      }
      if (controlsChanged) {
        requestFuel.hidden = !offerSupply
        transfer.hidden = atBay || (!trip && !canTransfer && near)
        quote.hidden = !!trip
        quote.disabled = !canTransfer
        if (near) controls(data)
        input.enable(near && mode === 'manual')
      }
      if (near) instruments(data, reading!)
      else if (atBay) {
        writeReading(mission, reportReady ? 'File report' : 'Review')
        mission.classList.toggle('ready', reportReady)
        if (controlsChanged) {
          const count = data.calls.find((call) => call.bodyId === station)?.count
          writeReading(visits, count ? 'Visit ' + quantity.format(count) : '')
          service.disabled = !data.canService
          depart.disabled = !data.canDepart
          quoteHigh.disabled = !canQuoteHigh
          finishesUI.forEach(
            (node, i) => (node.ariaPressed = String(finishes[i] === outfit.finish)),
          )
          payloadsUI.forEach(
            (node, i) => (node.ariaPressed = String(payloads[i] === outfit.payload)),
          )
        }
      } else {
        writeReading(
          orbit,
          port && reading
            ? 'Range ' + grouped(measure(reading.range)) + ' · ' + rangeChange(reading.rangeRate)
            : 'Local guidance begins within ' + measure(pilotRange) + '.',
        )
        transit.hidden = !canTransfer && !trip
        if (trip) {
          writeReading(values[0]!, seconds(trip.arrival - trip.departure))
          const supply = trip.tow?.supply
          const kg = supply || trip.fuel
          writeReading(fuelLabel, supply ? 'Fuel added' : 'Fuel cost')
          writeReading(
            values[1]!,
            (kg > 0 && kg < 0.01
              ? '<0.01'
              : (supply ? '+' : '') + grouped(kg.toFixed(high ? 0 : 2))) + ' kg',
          )
          writeReading(values[2]!, measure(trip.deltaV, true))
          // The quote ends at staging. The jets still need fuel to dock.
          const left = data.fuel - trip.fuel + (supply ?? 0)
          writeReading(values[3]!, approachFuel.format(left) + ' kg')
        }
      }
      // The host may present synchronously inside a click. Never let a held
      // key or a second activation of the quote button spend propellant.
      if (changed && high) cancel.focus({ preventScroll: true })
      if (returning) (canQuoteHigh ? quoteHigh : service).focus()
    }
    input.poll()
    const padChanged = gamepad.hidden === input.connected
    if (padChanged) gamepad.hidden = !input.connected
    if (input.connected && (padChanged || refresh))
      writeReading(
        gamepad,
        'Pad ↑↓ select · A activate · Start pause' +
          (near
            ? ' · B brake' + (mode === 'manual' ? ' · Stick moves ◇ · LB out / RB in' : '')
            : ''),
      )
  }
  return {
    update,
    stats: () => ({ samples, commands, visible: !deck.hidden, view, mode, ...input.stats() }),
    dispose() {
      clearTimeout(enableConfirmation)
      lifetime.abort()
      overflow.disconnect()
      input.clear()
      deck.hidden = true
      deck.remove()
    },
  }
}
