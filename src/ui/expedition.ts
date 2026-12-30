import type {
  ExcursionCommand,
  ExcursionDisplay,
  LandingDisplay,
  Settings,
} from '../core/contracts'
import { boardingRadius, sampleLimit, samplingRadius } from '../core/field'
import { expeditionInput } from './expeditionInput'
import { expeditionLog } from './expeditionLog'
import { focusFlight } from './menus'
import { key, writeReading } from './readings'

function bearing(angle: number) {
  return String((Math.round(angle) + 360) % 360).padStart(3, '0') + '°'
}
function range(distance: number) {
  return distance.toFixed(1) + ' m'
}
const returnAdvice = 'Walk within ' + boardingRadius + ' m to board.'
const sampleAdvice = 'Face target, then walk within ' + samplingRadius + ' m.'

function advice(walk: ExcursionDisplay, full: boolean) {
  const site = walk.sites[walk.selected]
  if (walk.message) return walk.message
  if (!walk.sites.length) return 'No sites nearby. Return to the ship.'
  if (!site) return walk.canBoard ? 'Ship in reach. Ready to board.' : returnAdvice
  if (full) return 'Field log full. Return to the ship.'
  if (site.sampled) return 'Sample logged. Choose a site or select Ship.'
  return walk.canSample ? 'In reach. Collect your sample.' : sampleAdvice
}

export function createExpedition(
  deck: HTMLElement,
  send: (command: ExcursionCommand) => void,
  signal: AbortSignal,
  settings?: Settings,
) {
  const field = document.createElement('div')
  field.className = 'ldField'
  field.hidden = true
  field.innerHTML = `
    <div class="ldRoute">
      <div class="ldPlace"><b></b><span></span></div>
      <div class="ldChoice">
        <select aria-label="Choose site"><option value="-1">Ship</option></select>
        <button aria-label="Field log" aria-haspopup="dialog">Field log<small></small></button>
      </div>
      <div class="ldDirection">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="18"/><path d="M20 2v3M2 20h3m30 0h3M20 35v3"/>
          <path class="ldNeedle" d="m20 8 8 21-8-5-8 5Z"/>
        </svg>
        <div role="group" aria-label="Target range, bearing and turn"><b></b><span></span></div>
        <button aria-label="Guide to ship" title="Select the ship as your target">Ship <b></b><span></span></button>
      </div>
      <div class="ldHint" role="status"></div>
      <div class="ldActions">
        <button title="Turn in place to face your selection">Face target</button>
        <button title="Collect within ${samplingRadius} m">Collect sample <kbd aria-hidden="true"></kbd></button>
        <button title="Board within ${boardingRadius} m of the ship">Board</button>
      </div>
    </div>
    <div class="ldPad" role="group" aria-label="Walking controls">
      <button aria-label="Brisk pace" title="Toggle brisk pace or hold Shift" aria-pressed="false">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 7-7 7 7M5 20l7-7 7 7"/></svg>
        Brisk<kbd>Shift</kbd>
      </button>
    </div>`
  deck.append(field)
  const find = (selector: string) => field.querySelector<HTMLElement>(selector)!
  const select = field.querySelector('select')!
  const progress = find('.ldChoice small')
  const journal = find('.ldChoice button')
  const place = find('.ldPlace b'),
    motion = find('.ldPlace span')
  const arrow = field.querySelector<SVGPathElement>('.ldNeedle')!
  const target = find('.ldDirection div b'),
    relative = find('.ldDirection div span')
  const ship = field.querySelector<HTMLButtonElement>('.ldDirection button')!
  const shipRange = ship.querySelector('b')!,
    shipBearing = ship.querySelector('span')!
  const hint = find('.ldHint')
  const actions = field.querySelectorAll<HTMLButtonElement>('.ldActions button')
  const face = actions[0]!,
    sample = actions[1]!,
    board = actions[2]!
  const shortcut = sample.querySelector('kbd')!
  const book = expeditionLog(deck, settings)
  const onboard = deck.querySelector<HTMLButtonElement>('.ldLog')!
  let current: LandingDisplay | undefined
  let next = 0,
    selected = -2,
    entries = -1
  function command(action: ExcursionCommand) {
    if (signal.aborted || deck.hidden || field.hidden) return
    if (action.type === 'sample' && sample.disabled) return
    if (action.type === 'board') input.clear()
    if (action.type !== 'walk') next = 0
    send(action)
  }
  const input = expeditionInput(deck, find('.ldPad'), command, signal, settings)
  onboard.onclick = journal.onclick = (event) => {
    if (!current || deck.hidden || signal.aborted) return
    input.clear()
    if (event.detail) focusFlight()
    book.open(current)
  }
  select.onchange = () => {
    command({ type: 'guide', index: Number(select.value) })
    if (!select.matches(':focus-visible')) focusFlight()
  }
  ship.onclick = () => command({ type: 'guide', index: -1 })
  face.onclick = () => command({ type: 'face' })
  sample.onclick = () => command({ type: 'sample' })
  board.onclick = () => command({ type: 'board' })

  function read(display: LandingDisplay, walk: ExcursionDisplay, full: boolean, message: string) {
    const sites = walk.sites
    selected = walk.selected
    let taken = 0
    if (select.options.length !== sites.length + 1) select.options.length = sites.length + 1
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!
      const option = select.options[i + 1]!
      if (site.sampled) taken++
      const name = (site.sampled ? '✓ ' : '') + site.name
      if (option.text !== name) option.text = name
      if (option.value !== String(i)) option.value = String(i)
    }
    if (select.selectedIndex !== selected + 1) select.selectedIndex = selected + 1
    writeReading(progress, taken + '/' + sites.length + ' sites')
    journal.ariaDescription = taken + ' of ' + sites.length + ' sites sampled'
    writeReading(place, display.reading.name)
    writeReading(
      motion,
      range(walk.walker.distance) + ' walked · ' + walk.speed.toFixed(1) + ' m/s',
    )
    const delta = Math.round(((walk.bearing - walk.walker.heading + 540) % 360) - 180)
    const direction = !delta ? 'Ahead' : Math.abs(delta) + '° ' + (delta < 0 ? 'left' : 'right')
    arrow.style.transform = 'rotate(' + delta + 'deg)'
    writeReading(target, range(walk.distance))
    writeReading(relative, bearing(walk.bearing) + ' · ' + direction)
    writeReading(shipRange, range(walk.shipDistance))
    writeReading(shipBearing, bearing(walk.shipBearing))
    ship.ariaPressed = String(selected === -1)
    ship.ariaDescription = shipRange.textContent + ' at bearing ' + shipBearing.textContent
    writeReading(hint, message)
    hint.classList.toggle('ldAttention', !!walk.message || full)
    const collect = settings ? key(settings.bindings, 'collect', 'C') : 'C'
    if (shortcut.textContent !== collect) {
      writeReading(shortcut, collect)
      sample.setAttribute('aria-keyshortcuts', collect)
    }
    sample.disabled = full || !walk.canSample
    board.disabled = !walk.canBoard
  }
  function hide() {
    current = undefined
    book.close()
    if (field.hidden) return
    input.stop()
    field.hidden = true
    deck.classList.remove('onFoot')
    deck.ariaLabel = 'Surface flight'
    next = 0
  }
  function update(display: LandingDisplay, assignment = '') {
    const walk = display.excursion
    const total = display.samples?.length ?? 0
    const changed = entries !== total
    entries = total
    if (changed || onboard.hidden !== (display.samples === undefined)) {
      onboard.hidden = display.samples === undefined
      writeReading(onboard, 'Field log · ' + total + (total === 1 ? ' sample' : ' samples'))
      onboard.ariaDescription = total + (total === 1 ? ' sample' : ' samples')
    }
    if (!walk && !field.hidden) hide()
    current = display
    if (!walk) return false
    if (field.hidden) {
      deck.classList.add('onFoot')
      deck.ariaLabel = 'Surface expedition'
      field.hidden = false
      focusFlight()
    }
    // Keep refusals, sample findings and a deliberately selected route back to
    // the ship ahead of the assignment. Both views share one live status line.
    const full = total >= sampleLimit
    const message =
      assignment && !walk.message && !full && walk.sites[walk.selected]
        ? assignment
        : advice(walk, full)
    const now = performance.now()
    const refresh =
      changed ||
      now >= next ||
      selected !== walk.selected ||
      sample.disabled === (walk.canSample && !full) ||
      board.disabled === walk.canBoard ||
      hint.textContent !== message
    if (refresh) {
      next = now + 100
      read(display, walk, full, message)
    }
    input.poll(walk)
    return refresh
  }
  return {
    update,
    hide,
    get walking() {
      return !field.hidden
    },
    stats: input.stats,
  }
}
