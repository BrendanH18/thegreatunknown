import type { AirReading, ShieldReading } from '../core/contracts'
import { focusFlight } from './menus'
import { writeReading } from './readings'
import './entry.css'

export interface EntrySource {
  sample(): Readonly<AirReading>
  read(): ShieldReading
}

const hull = { '': '', hot: 'Hot', damaging: 'Hull damage', destroyed: 'Hull lost' }
const shield = { '': '', ablating: 'Ablating', low: 'Shield low', depleted: 'Shield depleted' }

function valid(a: Readonly<AirReading>, s: ShieldReading) {
  const gas = a.density + a.dynamicPa + a.pressurePa + a.speed + a.dissipationW
  return (
    Number.isFinite(gas + s.temperatureK + s.shieldKg + s.shieldKgS + s.convectiveWm2 + s.damage) &&
    Number.isFinite(s.radiativeWm2) &&
    Math.min(
      a.density,
      a.dynamicPa,
      a.pressurePa,
      a.speed,
      a.dissipationW,
      s.temperatureK,
      s.shieldKg,
      s.shieldKgS,
      s.convectiveWm2,
      s.damage,
    ) >= 0 &&
    Number.isFinite(s.heat) &&
    s.heat >= 0 &&
    s.heat <= 1 &&
    s.shieldKg <= 24 &&
    Number.isFinite(s.integrity) &&
    s.integrity >= 0 &&
    s.integrity <= 1 &&
    Object.hasOwn(hull, s.hullWarning) &&
    Object.hasOwn(shield, s.shieldWarning) &&
    typeof s.proxy === 'boolean' &&
    (a.bodyId === null
      ? gas === 0 &&
        !s.proxy &&
        s.convectiveWm2 === 0 &&
        s.shieldKgS === 0 &&
        s.shieldWarning !== 'ablating'
      : typeof a.bodyId === 'string' && !!a.bodyId.trim() && a.density > 0)
  )
}

function rate(value: number, unit: string) {
  const scale = value >= 1e9 ? 1e9 : value >= 1e6 ? 1e6 : value >= 1000 ? 1000 : 1
  const prefix = scale === 1e9 ? 'G' : scale === 1e6 ? 'M' : scale === 1000 ? 'k' : ''
  const n = value / scale
  return (n > 0 && n < 1 ? '<1' : String(Math.round(n))) + ' ' + prefix + unit
}

function kg(value: number) {
  return value > 0 && value < 0.1 ? '<0.1' : value.toFixed(1)
}
function write(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text
}

export function entryInstruments(
  hud: HTMLElement,
  toggle: HTMLElement,
  source: EntrySource,
  signal: AbortSignal,
) {
  hud.classList.add('with-entry')
  const group = document.createElement('div')
  group.className = 'entryBlock'
  group.innerHTML = `<button class="entry" aria-label="Entry instruments · Toggle rates" aria-pressed="false">
    <b></b><span></span><strong></strong><em>Rates ›</em>
  </button><div class="entryWarning" role="status" aria-atomic="true"></div>`
  toggle.before(group)
  group.append(toggle)
  const button = group.querySelector('button')!
  const main = button.querySelector('b')!
  const line = button.querySelector('span')!
  const warning = button.querySelector('strong')!
  const hint = button.querySelector('em')!
  const speech = group.querySelector<HTMLElement>('.entryWarning')!
  const ratesTitle = 'Show convective heating, dynamic pressure and shield loss rate'
  button.title = ratesTitle
  let detail = false
  let changes = 0
  let lastBody: string | null | undefined
  let lastHull = '',
    lastShield = ''
  let lastProxy = false,
    lastLoss = false
  let next = 0
  let temperature = -1,
    mass = -1,
    integrityLeft = -1,
    fluxIn = -1,
    pressure = -1,
    lossRate = -1

  function unavailable() {
    if (lastBody === undefined && main.textContent) return
    lastBody = undefined
    detail = false
    button.classList.remove('vacuum')
    button.ariaPressed = 'false'
    button.title = ratesTitle
    write(hint, 'Rates ›')
    changes++
    write(main, 'Entry unavailable')
    write(line, 'No valid reading')
    write(warning, '')
    write(speech, 'Entry instruments unavailable')
    button.ariaDescription = 'No valid reading'
    button.setAttribute('aria-disabled', 'true')
    hint.hidden = true
  }

  function update(now: number) {
    // Only retain primitives. The entry owner can recycle both readings.
    let air, state
    try {
      air = source.sample()
      state = source.read()
      if (!valid(air, state)) return unavailable()
    } catch {
      return unavailable()
    }
    const { hullWarning, shieldWarning, proxy, shieldKgS, temperatureK, integrity, shieldKg } =
      state
    const loss = shieldKgS > 0
    const changed =
      air.bodyId !== lastBody ||
      proxy !== lastProxy ||
      hullWarning !== lastHull ||
      shieldWarning !== lastShield ||
      loss !== lastLoss
    // No string construction or DOM reads for an unchanged sample, even on pause.
    if (
      !changed &&
      next &&
      (now < next ||
        (temperature === temperatureK &&
          mass === shieldKg &&
          integrityLeft === integrity &&
          fluxIn === state.convectiveWm2 &&
          pressure === air.dynamicPa &&
          lossRate === shieldKgS))
    )
      return
    next = now + 100
    temperature = temperatureK
    mass = shieldKg
    integrityLeft = integrity
    fluxIn = state.convectiveWm2
    pressure = air.dynamicPa
    lossRate = shieldKgS
    if (changed) {
      if (lastBody === undefined) {
        button.removeAttribute('aria-disabled')
        hint.hidden = false
      }
      lastBody = air.bodyId
      lastProxy = proxy
      lastHull = hullWarning
      lastShield = shieldWarning
      lastLoss = loss
      // Low has precedence over ablation in the committed warning enum.
      const danger = [
        hull[hullWarning],
        shield[shieldWarning],
        loss && shieldWarning === 'low' ? 'Ablating' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      write(warning, danger)
      write(speech, danger)
    }
    const environment = air.bodyId === null ? 'Vacuum' : proxy ? 'Earth proxy' : 'Air'
    const temp = Math.round(temperatureK) + ' K'
    const percent = integrity > 0 && integrity < 0.01 ? '<1' : Math.floor(integrity * 100)
    const stock = 'Shield ' + kg(shieldKg) + ' kg · Hull ' + percent + '%'
    const flux = rate(state.convectiveWm2, 'W/m²')
    const load = rate(air.dynamicPa, 'Pa')
    const ablation = kg(shieldKgS) + ' kg/s'
    const first = detail
      ? (proxy ? 'Proxy ' : air.bodyId === null ? 'Vacuum ' : 'Heat ') + flux
      : temp + ' · ' + environment
    const second = detail ? 'Load ' + load + ' · Loss ' + ablation : stock
    if (main.textContent !== first || line.textContent !== second || changed) {
      changes++
      // Residual warmth can decay towards 300 K indefinitely. Use the
      // displayed precision and always give entry and alerts the full panel.
      button.classList.toggle(
        'vacuum',
        air.bodyId === null && Math.round(temperatureK) <= 300 && !hullWarning && !shieldWarning,
      )
      writeReading(main, first)
      writeReading(line, second)
      button.ariaDescription = detail
        ? `${environment} · Convective heat ${flux} · Dynamic pressure ${load} · Shield loss ${ablation} · ${warning.textContent}`
        : `${first} · ${stock} · ${warning.textContent}`
    }
  }

  // WebKit routes a tap's compatibility click to a captured mouse button.
  // Restore flight focus without blurring a key-held steering button.
  let mouse = -1
  hud.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') mouse = e.pointerId
    },
    { signal },
  )

  function switchPage() {
    if (signal.aborted || group.closest('[hidden]') || lastBody === undefined) return
    const active = document.activeElement
    if (active === document.body || active === button || active?.hasPointerCapture(mouse))
      focusFlight()
    detail = !detail
    button.ariaPressed = String(detail)
    write(hint, detail ? '‹ Back' : 'Rates ›')
    button.title = detail ? 'Show temperature, shield mass and hull integrity' : ratesTitle
    next = 0
    update(performance.now())
  }

  // Local readout only. Keep the canvas and every held axis with the pilot.
  let touch: number | undefined
  let direct = false
  button.onpointerdown = (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    direct = e.pointerType === 'touch'
    if (direct) {
      touch = e.pointerId
      button.setPointerCapture(touch)
    }
  }
  button.onpointerup = (e) => {
    if (e.pointerId !== touch) return
    touch = undefined
    if (button.contains(document.elementFromPoint(e.clientX, e.clientY))) switchPage()
  }
  button.onpointercancel = button.onlostpointercapture = (e) => {
    if (e.pointerId === touch) touch = undefined
  }
  button.onclick = (e) => {
    e.stopPropagation()
    if (signal.aborted) return
    if (!direct || !e.detail) switchPage()
    if (document.activeElement === button) focusFlight()
  }
  return {
    update,
    hide() {
      touch = undefined
      next = 0
    },
    stats: () => ({ entryChanges: changes, entryRates: detail }),
  }
}
