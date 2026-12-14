import { relativeState } from '../core'
import type { BurnPhase, Dispatch, Hud, Session } from '../core/contracts'
import { controls } from './controls'
import { glass } from './glass'
import { menus } from './menus'
import { key, measure } from './readings'
import { createSettings } from './settings'
import type { createOrbit } from './orbit'
import type { createSystem } from './system'
import './hud.css'

export function createHud(root: HTMLElement, dispatch: Dispatch): Hud {
  const hud = document.createElement('div')
  hud.className = 'tgu'
  hud.hidden = true
  hud.innerHTML = glass
  root.append(hud)
  const lifetime = new AbortController()
  const nodes = new Map<string, Element>()
  function find<T extends Element = HTMLElement>(selector: string) {
    if (!nodes.has(selector)) nodes.set(selector, hud.querySelector(selector)!)
    return nodes.get(selector) as T
  }
  function write(selector: string, text: string) {
    const node = find(selector)
    if (node.textContent !== text) node.textContent = text
  }
  function reading(selector: string, value: string) {
    const [number, unit] = value.split(' ')
    write(selector, number!)
    write(selector + 'Unit', unit ?? '')
  }
  const tray = find('section')
  const toggle = find('.controls')
  const mission = find('.mission')
  const guidance = find('.guidance')
  let phase: BurnPhase | undefined
  const pilot = controls(find('.axes'), dispatch, lifetime.signal)
  const picker = menus(hud, dispatch)
  const choose = find<HTMLButtonElement>('.choose')
  const scan = find<HTMLButtonElement>('.scan')
  const slower = find<HTMLButtonElement>('.slower')
  const faster = find<HTMLButtonElement>('.faster')
  const power = find<SVGElement>('.power')
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  const names = new Map<string, string>()
  let next = 0
  let samples = 0
  let paused = false
  let settings: ReturnType<typeof createSettings> | undefined
  let chart: HTMLDialogElement | undefined
  let activeChart: 'orbit' | 'system' | undefined
  let panelView: ReturnType<typeof createSystem | typeof createOrbit> | undefined
  let survey: 'scan' | 'collect' = 'scan'

  function disable(button: HTMLButtonElement, value: boolean) {
    if (button.disabled !== value) button.disabled = value
  }
  function openChart(panel: 'orbit' | 'system') {
    activeChart = panel
    const dialog = document.createElement('dialog')
    chart = dialog
    dialog.setAttribute('aria-label', panel === 'orbit' ? 'Orbit planner' : 'System chart')
    dialog.style.pointerEvents = 'auto'
    const back = document.createElement('button')
    back.textContent = 'Loading chart… Return to flight'
    const close = () => dispatch({ type: 'panel', panel: 'flight' })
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
        : import('./system').then((m) => m.createSystem)
    void loader.then(
      (create) => {
        if (chart === dialog) panelView = create(dialog, dispatch, close)
      },
      () => {
        back.textContent = 'Chart unavailable · Return to flight'
      },
    )
  }
  function closeChart() {
    chart?.close()
    chart?.remove()
    chart = panelView = activeChart = undefined
  }
  function expand(open: boolean) {
    tray.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (!open) pilot.clear()
    next = 0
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
      tray.hidden &&
      event.key === 'Escape' &&
      event.target instanceof HTMLElement
    )
      event.target.blur()
  }
  // Own Escape only for this disclosure. W1 handles all flight bindings.
  window.addEventListener(
    'keydown',
    (event) => {
      if (tray.hidden || event.key !== 'Escape') return
      if (
        event.target !== document.body &&
        !(event.target instanceof HTMLCanvasElement) &&
        !(event.target instanceof Node && hud.contains(event.target))
      )
        return
      event.preventDefault()
      expand(false)
      toggle.focus()
    },
    { capture: true, signal: lifetime.signal },
  )
  const maps = find('.maps')
  // WebKit can route a tap's compatibility click to a held mouse capture.
  // Release it on contact, before waiting for the deliberate click.
  maps.onpointerdown = choose.onpointerdown = pilot.clear
  choose.onclick = () => {
    expand(false)
    picker.show(choose.value)
  }
  maps.onclick = () => {
    expand(false)
    picker.show()
  }
  find('.settings').onclick = () => dispatch({ type: 'panel', panel: 'settings' })
  find('.abort').addEventListener('click', () => dispatch({ type: 'abortBurn' }), {
    signal: lifetime.signal,
  })
  scan.onclick = () => dispatch({ type: survey })
  for (const type of ['slower', 'faster', 'pause', 'cycleView'] as const)
    find('.' + type).onclick = () => dispatch({ type })

  function sample(session: Session) {
    const {
      flight,
      view,
      journal,
      settings: { bindings },
      message,
      scanProgress,
    } = session
    const { ship, primary, target, sources, warp, rails, controls } = flight
    const { x, y, z } = ship.velocity
    const throttle = Math.round(100 * controls.throttle)
    samples++
    const burn = session.planner?.guidance
    if (phase && !burn) picker.close()
    phase = burn?.phase
    if (guidance.hidden === !!burn) guidance.hidden = !burn
    if (burn) {
      // Announce phase changes only. The four readings are available on demand.
      write('.phase', 'Guidance · ' + burn.phase + (paused ? ' · Paused' : ''))
      const until = Math.max(0, burn.ignition - flight.time)
      write('.ignition', burn.phase === 'burning' ? 'Firing' : until.toFixed(1) + ' s')
      write('.duration', burn.duration.toFixed(1) + ' s')
      write('.pointing', ((burn.pointing * 180) / Math.PI).toFixed(2) + '°')
      write('.remaining', burn.error.toFixed(2) + ' m/s')
    }
    write('.factor', paused ? 'Paused' : warp + '×')
    disable(slower, paused || warp <= 1)
    disable(faster, !!burn || paused || warp >= 100000)
    write('.cycleView span', view)
    write('.mission small', message ? 'Flight log' : journal.objective ? 'Objective' : '')
    write('.objective', message || journal.objective)
    const empty = !message && (!!burn || !journal.objective)
    mission.classList.toggle('feedback', !!message)
    if (mission.hidden !== empty) mission.hidden = empty
    write('.state small', primary.body.name)
    write(
      '.state small:last-child',
      (ship.landed ? 'Landed' : ship.hold) + (rails ? ' · Rails' : ''),
    )
    reading('.alt', measure(flight.altitude))
    reading('.speed', measure(Math.hypot(x, y, z), true))
    write('.fuel', 'Fuel  ' + Math.round(ship.fuel) + ' kg')
    write('.reserve', 'Δv  ' + measure(ship.deltaV, true))
    write('.thrust', throttle + '%')
    const arc = throttle + ' 100'
    if (power.getAttribute('stroke-dasharray') !== arc) power.setAttribute('stroke-dasharray', arc)

    names.clear()
    for (const d of journal.discoveries) names.set(d.bodyId, d.name)
    picker.targets.clear()
    picker.targets.set('', 'No target')
    for (const { body } of sources) picker.targets.set(body.id, names.get(body.id) ?? body.name)
    const id = target?.body.id ?? ''
    if (choose.value !== id) choose.value = id
    write('.name', names.get(id) ?? target?.body.name ?? 'Select')
    let range = 'No target'
    if (target) {
      relativeState(target.frame, primary.frame, offset)
      const p = ship.position,
        q = offset.position
      const distance = measure(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z))
      range = names.has(id)
        ? distance + ' · ' + Math.round(target.body.temperature) + ' K'
        : 'To centre · ' + distance
    }
    write('.range', range)
    disable(scan, !target || paused)
    const known = names.has(id)
    survey = known && !journal.sampled.includes(id) ? 'collect' : 'scan'
    const label = survey === 'collect' ? 'Collect' : known ? 'Inspect' : 'Scan'
    write(
      '.scan span',
      scanProgress > 0 ? 'Cancel · ' + Math.floor(scanProgress * 100) + '%' : label,
    )
    write('.scan kbd', key(bindings, survey, survey === 'collect' ? 'C' : 'F'))
    picker.shortcuts.orbit = key(bindings, 'orbit', 'M')
    picker.shortcuts.system = key(bindings, 'system', 'N')
    picker.shortcuts.galaxy = key(bindings, 'galaxy', 'G')
    for (const [selector, title, shortcut] of [
      ['.pause', paused ? 'Resume' : 'Pause', key(bindings, 'pause', 'Escape')],
      ['.cycleView', 'Change view · ' + view, key(bindings, 'view', 'V')],
      ['.settings', 'Settings', key(bindings, 'settings', 'Comma')],
      ['.slower', 'Decrease time warp', key(bindings, 'slower', 'BracketLeft')],
      ['.faster', 'Increase time warp', key(bindings, 'faster', 'BracketRight')],
    ] as const) {
      const button = find(selector)
      if (button.ariaLabel !== title) button.ariaLabel = title
      const hint = title + ' (' + shortcut + ')'
      if (button.title !== hint) button.title = hint
    }
    if (!tray.hidden) {
      pilot.update(bindings, paused)
      write(
        '.detail',
        `${view} · ${throttle}% throttle · Fuel ${Math.round(ship.fuel)} kg · Δv ${measure(ship.deltaV, true)}`,
      )
    }
  }

  return {
    update(session) {
      const now = performance.now()
      if (lifetime.signal.aborted) return
      if (chart && session.panel !== activeChart) closeChart()
      if (settings && session.panel !== 'settings') {
        settings.dispose()
        settings = undefined
      }
      if (session.panel !== 'flight') {
        if (!hud.hidden) {
          picker.close()
          expand(false)
          hud.hidden = true
        }
        if (session.panel === 'settings') {
          settings ??= createSettings(root, dispatch)
          settings.update(session)
        }
        if (session.panel === 'system' || session.panel === 'orbit') {
          if (!chart) openChart(session.panel)
          panelView?.update(session, now)
        }
        return
      }
      if (
        now < next &&
        paused === session.flight.paused &&
        phase === session.planner?.guidance?.phase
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
      chartSamples: activeChart === 'system' ? (panelView?.samples ?? 0) : 0,
      orbitSamples: activeChart === 'orbit' ? (panelView?.samples ?? 0) : 0,
    }),
    dispose() {
      lifetime.abort()
      pilot.clear()
      picker.close()
      closeChart()
      settings?.dispose()
      hud.remove()
    },
  }
}
