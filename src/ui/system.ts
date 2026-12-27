import type { Dispatch, Flight, Journal, Session } from '../core/contracts'
import { bodyTint } from '../render/skyColour'
import { chartSurface } from './chartSurface'
import { horizon } from './glass'
import { measure, write } from './readings'
import { ellipse, Projection, range } from './systemGeometry'
import { navigate } from './systemInput'
import { nameMarkers, systemMatches } from './systemNames'
import { Marker, plot } from './systemPlot'
import './system.css'

const markup = `
<header><h2>${horizon}System chart</h2><button>Return to flight</button></header>
<section>
  <div class="epoch"><span></span><time></time></div>
  <canvas tabindex="0" aria-label="Ecliptic chart. Arrow keys pan, plus and minus zoom. Select targets in the list."></canvas>
  <small><span>J2000 ecliptic · Schematic markers</span><span></span></small>
  <nav aria-label="Chart view">
    <button>System</button><button>Inner</button><button>Ship</button>
    <button aria-label="Zoom out">−</button><button aria-label="Zoom in">+</button>
  </nav>
</section>
<aside>
  <div class="selection">
    <small>Flight target</small><strong role="status"></strong>
    <button class="focus">Focus</button><button class="clear" aria-label="Clear target">×</button>
    <span></span><span class="period"><bdi></bdi><bdi></bdi></span>
  </div>
  <input type="search" aria-label="Search by name, alias, ID or parent" placeholder="Name, alias, ID or parent" autocomplete="off">
  <div class="headings"><small></small><small>From ship · centre</small></div>
  <div class="results" role="group" aria-label="Select flight target"></div>
</aside>`

export function createSystem(dialog: HTMLDialogElement, dispatch: Dispatch, close: () => void) {
  dialog.className = 'tgu-system'
  dialog.innerHTML = markup
  const find = (selector: string) => dialog.querySelector<HTMLElement>(selector)!
  const canvas = dialog.querySelector('canvas')!
  const view = new Projection()
  const surface = chartSurface(canvas)
  const chart = plot(surface, view)
  const caption = find('section small span')
  const scaleNote = find('section small span:last-child')
  const time = find('time')
  const origin = find('.epoch span')
  const results = find('.results')
  const count = find('.headings small')
  const heading = find('strong')
  const details = find('.selection span')
  const parent = find('.period bdi')
  const period = find('.period bdi:last-child')
  const search = dialog.querySelector('input')!
  const focus = dialog.querySelector<HTMLButtonElement>('.focus')!
  const clear = dialog.querySelector<HTMLButtonElement>('.clear')!
  const markers: Marker[] = []
  const rows: HTMLButtonElement[] = []
  let indexed: WeakSet<Journal['discoveries']> | undefined
  const ship = new Marker('')
  ship.name = 'Ship'
  const byId = new Map<string, Marker>()
  let anchor: Marker
  type Preset = 'all' | 'inner' | 'ship' | Marker
  const presets = ['all', 'inner', 'ship'] as const
  const buttons = dialog.querySelectorAll<HTMLButtonElement>('nav button')
  let preset: Preset | undefined = 'inner'
  let target = ''
  let pausedAt = NaN
  let frame = ''
  let colorblind = false
  let next = 0
  const dirty = () => {
    preset = undefined
    next = 0
  }
  function show(value: Preset) {
    preset = value
    next = 0
  }
  function choose(m: Marker) {
    if (!m.visible) show(m.star ? 'all' : m)
    dispatch({ type: 'target', id: m.id })
  }

  function filter() {
    const matches = systemMatches(markers, search.value)
    const found = matches.length
    if (
      results.children.length !== found ||
      matches.some((m, i) => results.children[i] !== rows[m.index])
    )
      results.replaceChildren(...matches.map((m) => rows[m.index]!))
    write(count, found ? found + (found === 1 ? ' body' : ' bodies') : 'No matches')
  }
  search.oninput = filter
  search.onkeydown = (e) => {
    const first = results.querySelector('button')
    if (e.key === 'ArrowDown') first?.focus()
    if (e.key === 'Enter' && !e.repeat && !e.isComposing) first?.click()
  }
  find('header button').onclick = close
  focus.onclick = () => show(byId.get(target)!)
  clear.onclick = () => dispatch({ type: 'target', id: null })
  buttons.forEach((button, i) => {
    button.onclick = () => {
      if (i < 3) return show(presets[i]!)
      view.zoom(i === 3 ? 0.5 : 2)
      dirty()
    }
  })
  navigate(canvas, view, dirty, (x, y) => {
    const m = chart.hit(markers, x, y)
    if (m) choose(m)
  })
  canvas.focus()

  function populate(sources: Flight['sources']) {
    byId.clear()
    markers.length = 0
    rows.length = 0
    indexed = undefined
    for (const { body } of sources) {
      const m = new Marker(body.id, bodyTint(body))
      m.star = body.kind === 'star'
      m.index = markers.length
      m.radius = body.radius
      m.catalogueName = body.name
      if (body.parentId && body.orbit) {
        m.parent = byId.get(body.parentId)!
        m.path = ellipse(body.orbit, body.mu + sources[m.parent.index]!.body.mu)
      }
      markers.push(m)
      byId.set(body.id, m)
      const row = document.createElement('button')
      if (m.star && m.parent) row.className = 'companion'
      if (m.parent?.parent) row.className = 'moon'
      const name = document.createElement('span')
      name.style.setProperty('--body', m.color)
      row.append(name, document.createElement('span'))
      row.onclick = () => choose(m)
      rows.push(row)
    }
    const last = markers.at(-1)
    write(
      caption,
      last?.star && last.parent
        ? 'B orbit relative to primary · Primary light only'
        : 'J2000 ecliptic · Schematic markers',
    )
    show(last?.star && last.parent ? 'all' : 'inner')
  }

  function rename(discoveries: Journal['discoveries']) {
    nameMarkers(byId, discoveries)
    for (const m of markers) {
      const row = rows[m.index]!
      row.title = m.label
      row.classList.toggle('qualified', m.label !== m.catalogueName)
      write(row.firstElementChild!, m.label)
    }
    indexed = new WeakSet([discoveries])
    filter()
    next = 0
  }

  function centre(flight: Flight, request: Preset) {
    const primary = byId.get(flight.primary.body.id)!
    const root = markers[0]!
    anchor = request === 'ship' ? primary : typeof request === 'string' ? root : request
    let radius = anchor.parent?.parent ? anchor.path!.extent : 3 * anchor.radius
    if (request === 'ship') {
      const { x, y, z } = flight.ship.position
      radius = Math.max(primary.radius, Math.hypot(x, y, z))
    } else if (request === 'inner') {
      // Resolve the inner planets without assuming any particular object IDs.
      radius =
        markers.reduce(
          (r, m) => (m.parent === root && !m.star ? Math.min(r, m.path!.extent) : r),
          Infinity,
        ) * 4
      if (!Number.isFinite(radius)) radius = 3 * root.radius
    } else {
      for (const m of markers) if (m.parent === anchor) radius = Math.max(radius, m.path!.extent)
    }
    view.x = view.y = 0
    // Keep the wide orbit above the scale bar even in short landscapes.
    const span = Math.min(view.width, view.height) * 0.4
    view.scale =
      (request === 'all' ? Math.min(span, Math.max(24, view.height / 2 - 56)) : span) / radius
  }

  return {
    samples: 0,
    dispose: surface.dispose,
    update({ flight, settings, journal }: Session, now: number) {
      const id = flight.target?.body.id ?? ''
      if (now < next && target === id && indexed?.has(journal.discoveries)) return
      const { sources, primary, ship: craft } = flight
      if (
        markers.length !== sources.length ||
        sources.some(({ body }, i) => {
          const m = markers[i]!
          return (
            body.id !== m.id ||
            body.name !== m.catalogueName ||
            m.star !== (body.kind === 'star') ||
            m.tint !== bodyTint(body) ||
            body.radius !== m.radius ||
            (m.parent?.id ?? null) !== body.parentId ||
            !!body.orbit !== !!m.path ||
            (body.orbit &&
              !m.path?.matches(body.orbit, body.mu + sources[m.parent!.index]!.body.mu))
          )
        })
      )
        populate(sources)
      // A rename replaces the discovery list without changing its length.
      // Keep the current marker, focus, projection and selected body ID.
      if (!indexed?.has(journal.discoveries)) rename(journal.discoveries)
      const resized = surface.prepare()
      view.width = surface.width
      view.height = surface.height
      if (!view.width || !view.height) return
      const safe = settings.palette === 'colorblind'
      let moved = ship.moved(craft.position)
      for (const m of markers) if (m.moved(sources[m.index]!.frame.position)) moved = true
      // Input handlers and populate() clear the deadline on any view change.
      const reuse =
        next !== 0 &&
        !resized &&
        !moved &&
        flight.paused &&
        pausedAt === flight.time &&
        target === id &&
        frame === primary.body.id &&
        colorblind === safe
      next = now + 100
      if (reuse) return
      pausedAt = flight.paused ? flight.time : NaN
      frame = primary.body.id
      colorblind = safe
      if (preset) centre(flight, preset)
      presets.forEach((p, i) => {
        if (buttons[i]!.ariaPressed !== String(preset === p))
          buttons[i]!.ariaPressed = String(preset === p)
      })
      const reference = sources[anchor.index]!.frame
      view.locate(primary.frame, reference, ship, craft.position)
      for (const m of markers) {
        const source = sources[m.index]!
        view.locate(source.frame, reference, m)
        const row = rows[m.index]!
        if (row.ariaPressed !== String(m.id === id)) row.ariaPressed = String(m.id === id)
        const metres = range(source.frame, primary.frame, craft.position)
        m.distance =
          metres >= 1e12 ? (metres / 149_597_870_700).toFixed(2) + ' AU' : measure(metres)
        write(row.lastElementChild!, m.distance)
      }
      const selected = byId.get(id)
      if (focus.disabled !== !selected) focus.disabled = clear.disabled = !selected
      write(heading, selected?.label ?? 'No target')
      heading.classList.toggle('qualified', selected?.label !== selected?.catalogueName)
      heading.classList.toggle('companion', !!selected?.star && !!selected.parent)
      write(
        details,
        selected
          ? `Radius ${measure(selected.radius)} · ${selected.distance} to centre`
          : 'Select a marker or a body below',
      )
      const seconds = selected?.path?.period
      write(
        parent,
        seconds && selected.parent && !selected.star ? `Orbits ${selected.parent.name}` : '',
      )
      write(
        period,
        seconds && selected.parent
          ? selected.star
            ? `Binary period · ${(seconds / 31557600).toFixed(1)} yr`
            : ` every ${seconds < 86400 ? (seconds / 3600).toFixed(2) + ' h' : (seconds / 86400).toFixed(2) + ' d'}`
          : '',
      )
      write(origin, anchor.name + ' frame')
      write(time, (flight.paused ? 'Paused · ' : '') + flight.time.toFixed(1) + ' s from J2000 TDB')
      dialog.classList.toggle('safe', safe)
      write(scaleNote, chart.draw(markers, ship, selected, safe) ? ' · Mean limbs to scale' : '')
      target = id
      this.samples++
    },
  }
}
