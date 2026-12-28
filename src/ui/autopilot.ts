import type {
  Apsis,
  AutopilotDraft,
  AutopilotProgramId,
  AutopilotRequest,
  Dispatch,
  Session,
} from '../core/contracts'
import { portNames } from '../core/ports'
import {
  altitudeRange,
  apsisIssue,
  blocked,
  clearances,
  compose,
  count,
  describe,
  destinations,
  duration,
  firstHop,
  initialChoice,
  ownBurns,
  planes,
  progress,
  sameRequest,
  searching,
  span,
  speed,
  stationDeparture,
  titleOf,
  type Choice,
  type Local,
} from './autopilotPrograms'
import { horizon } from './glass'
import { jumpReserve, reserveWarning, transferAlternative, transferReserve } from './jumpReserve'
import { measure, write } from './readings'
import './system.css'
import './autopilot.css'

const programs: readonly (readonly [id: AutopilotProgramId, name: string, options: string])[] = [
  ['transfer', 'Fly to…', '<p class="hop" hidden></p><div class="places"></div>'],
  ['circularize', 'Circularize', '<div class="chips apses"></div>'],
  ['altitude', 'Change altitude', field('altitude', 'Altitude', 'km')],
  ['plane', 'Match plane', '<div class="chips planes"></div>'],
  ['coast', 'Coast to', '<div class="chips apses"></div>'],
  ['plan', 'Fly burn plan', ''],
  ['descend', 'Descend and hover', field('clearance', 'Height above the ground', 'm')],
  ['ascend', 'Climb to orbit', field('ascend', 'Altitude', 'km')],
]

function field(name: string, label: string, unit: string) {
  return `<label class="amount"><span>${label}</span>
    <input type="number" name="${name}" inputmode="decimal" step="any" aria-describedby="autopilot-${name}-range">
    <span>${unit}</span></label><p class="range" id="autopilot-${name}-range"></p>`
}

const markup = `
<header>
  <h2>${horizon}Autopilot</h2>
  <span class="programHint" aria-hidden="true" hidden>More ↓</span>
  <button>Return to flight</button>
</header>
<section aria-label="Programs">
  <p class="orbitNow"></p>
  <div role="group" aria-label="Program">
  ${programs
    .map(
      ([id, name, options]) => `<div class="program" data-program="${id}">
      <label><input type="radio" name="autopilot-program" value="${id}"
        aria-labelledby="autopilot-${id}" aria-describedby="autopilot-${id}-note">
        <b id="autopilot-${id}">${name}</b><span class="note" id="autopilot-${id}-note"></span></label>
      ${options && `<div class="options" role="group" aria-labelledby="autopilot-${id}" hidden>${options}</div>`}
    </div>`,
    )
    .join('')}
  </div>
  <details><summary>How it flies</summary>
    <p>Plans use patched conics, with one body pulling at a time. So do most coasts at 1,000× and
    faster. Slower flight feels every body. The computer plans again after every leg and corrects
    on the way. Close to the moons of a giant planet, slower warp can change the time and Δv of a
    flight.</p>
    <p>Transfer estimates set aside fuel for corrections and steering. You may arrive with
    more fuel if the ship needs fewer corrections. Course changes can take the final orbit
    outside the estimated range. Reaching a station depends on your orbit.
    To jump, you also need a drive
    from Flights → Upgrades.</p>
    <p>Burns and the hover run at 1×, burns after about a minute to align. Use the warp arrows
    or keys to limit the speed of a coast. Reviewing a jump sets this limit to 1× even if you
    cancel. Raise it to speed up again.</p>
    <p>On long transfers, look for Fast → at 100,000×. Increase warp once more to
    fast-forward the quiet stretches. The ship still slows for encounters and burns.
    Decrease warp to cancel. The setting lasts for this transfer only.</p>
    <p>The hover never touches down. Left alone it lasts until only the fuel for the climb back is
    left, and then returns to orbit. The Δv in its plan covers one minute.
    Taking over cuts the engine, so the ship falls until you throttle up.
    To fly the last metres, choose Flights → Landing controls, then Rate or Manual.
    Watch the pad gap, sideways drift and tilt.</p>
    <p>Autopilot is off when you load a flight. Engage it again to continue.</p>
  </details>
  <span class="programEnd" aria-hidden="true"></span>
</section>
<aside aria-label="Flight plan">
  <div class="running" hidden>
    <div><span class="tag">Flying now</span><b></b><span class="leg" role="status"></span></div>
    <button class="disengage">Disengage</button>
  </div>
  <div class="quote">
    <div class="routeHeading"><h3></h3><span class="scrollHint" aria-hidden="true">More ↓</span></div>
    <button class="legs" aria-expanded="false" aria-controls="route-legs">Flight legs</button>
    <p class="verdict" role="status"></p>
    <table id="route-legs" hidden>
      <thead><tr><th scope="col">Leg</th><th scope="col">Δv</th><th scope="col">From now</th></tr></thead>
      <tbody></tbody>
    </table>
  </div>
  <div class="foot">
    <div class="sums">
      <div class="totals"><span class="budgetLabel"></span><span class="needed"></span></div>
      <div class="estimate" hidden>
        <div class="bar" aria-hidden="true"><i></i></div>
        <div class="totals"><span>Est. arrival</span><span class="arrival"></span></div>
      </div>
      <div class="totals" id="route-fuel" hidden><span></span><b></b></div>
    </div>
    <div class="jumpReserve" id="route-reserve" role="status"></div>
    <label class="risk" hidden>
      <input type="checkbox" aria-describedby="route-fuel route-reserve" autocomplete="off">
      <span></span>
    </label>
    <button class="engage" aria-describedby="route-fuel route-reserve" disabled>Engage</button>
    <p class="hint">Steer at any time to take over</p>
    <p class="message" role="status"></p>
  </div>
</aside>`

function hide(node: HTMLElement, value: boolean) {
  if (node.hidden !== value) node.hidden = value
}

/** A radio that looks like a chip. Text goes through textContent only. */
function chip(group: string, value: string, name: string, color?: number) {
  const label = document.createElement('label')
  label.className = 'chip'
  const input = document.createElement('input')
  input.type = 'radio'
  input.name = 'autopilot-' + group
  input.value = value
  const text = document.createElement('span')
  text.textContent = name
  if (color !== undefined) {
    label.classList.add('body')
    label.style.setProperty('--body', '#' + color.toString(16).padStart(6, '0'))
  }
  label.append(input, text)
  return label
}

const typing = 350
const absent = { request: null, prompt: 'No flight computer here' }
const kilograms = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 }).format

export function createAutopilot(
  dialog: HTMLDialogElement,
  dispatch: Dispatch,
  close: () => void,
  refresh?: () => void,
  destination?: string,
) {
  dialog.className = 'tgu-system tgu-autopilot'
  dialog.innerHTML = markup
  const find = <T extends HTMLElement = HTMLElement>(s: string) => dialog.querySelector<T>(s)!
  const quote = find('.quote')
  const programList = find('section')
  const plan = find('aside')
  const toggleLegs = find<HTMLButtonElement>('.legs')
  const title = find('h3')
  const verdict = find('.verdict')
  const table = find<HTMLTableElement>('table')
  const rows = table.tBodies[0]!
  const sums = find('.sums')
  const budgetLabel = find('.budgetLabel')
  const needed = find('.needed')
  const estimate = find('.estimate')
  const bar = find('.bar i')
  const arrival = find('.arrival')
  const fuel = find('#route-fuel')
  const fuelLabel = find('#route-fuel span')
  const remaining = find('#route-fuel b')
  const warning = find('.jumpReserve')
  const risk = find('.risk')
  const accept = find<HTMLInputElement>('.risk input')
  const acceptance = find('.risk span')
  const engage = find<HTMLButtonElement>('.engage')
  const hint = find('.hint')
  const running = find('.running')
  const places = find('.places')
  const planeChips = find('.planes')
  const hop = find('.hop')
  const inputs = { altitude: 'km', ascend: 'km', clearance: 'm' } as const
  const cards = programs.map(([id]) => {
    const card = find(`[data-program="${id}"]`)
    return {
      id,
      card,
      radio: card.querySelector<HTMLInputElement>(':scope > label input')!,
      note: card.querySelector('.note')!,
      options: card.querySelector<HTMLElement>('.options'),
    }
  })
  let choice: Choice | undefined
  let hopId: string | undefined
  let offered = ''
  let basis = ''
  let sent: AutopilotRequest | null = null
  let armed: AutopilotRequest | null = null
  let transfer = ''
  let askAt = 0
  let askedAt = -Infinity
  let next = 0
  let shownState: AutopilotDraft['state'] | undefined
  let reveal = false

  toggleLegs.onclick = () => {
    toggleLegs.ariaExpanded = String(toggleLegs.ariaExpanded !== 'true')
    toggleLegs.scrollIntoView({ block: 'nearest' })
  }

  // A finished quote or rotation can shorten the list below the chosen chip.
  const resize = new ResizeObserver(() => {
    const target = programList.querySelector(':focus-visible') ?? places.querySelector(':checked')
    target?.scrollIntoView({ block: 'nearest' })
  })
  resize.observe(programList)

  // Like the station panel, signal more below even with hidden scrollbars.
  const overflow = new IntersectionObserver(
    (entries) => plan.classList.toggle('moreBelow', entries.at(-1)!.intersectionRatio < 0.99),
    { root: plan, threshold: 0.99 },
  )
  overflow.observe(engage)
  // The program list scrolls independently. Its last item can expand
  // to several screens of help, so observe the end rather than that item.
  const programHint = find('.programHint')
  const programsBelow = new IntersectionObserver(
    (entries) => hide(programHint, entries.at(-1)!.isIntersecting),
    { root: programList },
  )
  programsBelow.observe(find('.programEnd'))

  for (const name of ['circularize', 'coast'] as const)
    for (const at of ['periapsis', 'apoapsis'] as const)
      find(`[data-program="${name}"] .apses`).append(
        chip(name, at, at === 'periapsis' ? 'Periapsis' : 'Apoapsis'),
      )

  /** Invalidate the old choice before displaying or requesting the next one. */
  function changed(wait = 0) {
    toggleLegs.ariaExpanded = 'false'
    plan.scrollTop = 0
    armed = null
    transfer = ''
    accept.checked = false
    engage.disabled = true
    askAt = wait && performance.now() + wait
    next = 0
  }

  // One listener for every radio, including bodies that appear later.
  dialog.addEventListener('change', (event) => {
    const input = event.target
    if (!choice || !(input instanceof HTMLInputElement) || input.type !== 'radio') return
    const { value } = input
    changed()
    switch (input.name) {
      case 'autopilot-program':
        choice.program = value as AutopilotProgramId
        reveal = true
        break
      case 'autopilot-transfer':
        // Browsing must not retarget: that would cancel a burn or a scan.
        choice.destination = value
        break
      case 'autopilot-plane':
        choice.plane = value || null
        break
      case 'autopilot-circularize':
        choice.circularize = value as Apsis
        break
      case 'autopilot-coast':
        choice.coast = value as Apsis
    }
    refresh?.()
  })
  for (const name of Object.keys(inputs) as (keyof typeof inputs)[]) {
    const input = find<HTMLInputElement>(`[name="${name}"]`)
    input.oninput = () => {
      if (!choice) return
      choice[name] = input.valueAsNumber
      changed(typing)
    }
    input.onchange = () => {
      askAt = next = 0
    }
  }
  find('header button').onclick = close
  accept.onchange = () => {
    next = 0
    refresh?.()
  }
  find('.disengage').onclick = () => {
    dispatch({ type: 'disengage' })
    next = 0
  }
  function start() {
    const request = armed
    if (!request) {
      askAt = 0
      return
    }
    // Re-read the paused computer even between HUD samples. A replacement
    // estimate must be seen and accepted on its own terms.
    if (request.program === 'transfer' && refresh) {
      const reviewed = transfer
      armed = null
      next = 0
      refresh()
      if (!armed || reviewed !== transfer) return
    }
    changed()
    // Target the destination once engaged, but keep a farther target while
    // flying the first hop towards it.
    const target = 'targetId' in request && request.program === 'transfer' ? request.targetId : null
    dispatch({ type: 'engage', request, ...(target && target !== hopId && { target }) })
  }
  engage.onclick = start
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    if (event.repeat) event.preventDefault()
    // Buttons and the disclosure keep their own Enter.
    if (event.repeat || event.isComposing || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    // Only activating the button itself commits a risky flight.
    if (!risk.hidden || event.target === accept) return
    start()
  })

  function pick(name: string, value: string | null) {
    for (const input of dialog.querySelectorAll<HTMLInputElement>(`[name="autopilot-${name}"]`))
      if (input.checked !== (input.value === value)) input.checked = input.value === value
  }

  function enter() {
    const usable = cards.filter(({ radio }) => !radio.disabled)
    const start = usable.find(({ radio }) => radio.checked) ?? usable[0]
    ;(start?.radio ?? find('header button')).focus({ preventScroll: true })
  }

  /** Bodies only change with the primary, a burn or a jump. */
  function offer(flight: Local) {
    const groups = destinations(flight)
    const key = JSON.stringify(groups.map((g) => [g.title, g.bodies.map((b) => b.id)]))
    if (key === offered) return
    offered = key
    // Replacing a focused radio would drop keyboard focus out of the dialog.
    const focused = document.activeElement
    const held = focused instanceof HTMLInputElement ? [focused.name, focused.value] : null
    places.replaceChildren(
      ...groups.map(({ title, bodies, tooSmall }) => {
        const group = document.createElement('div')
        group.role = 'group'
        group.ariaLabel = title
        const heading = document.createElement('span')
        heading.className = 'tag'
        heading.textContent = title
        const list = document.createElement('div')
        list.className = 'chips'
        list.append(...bodies.map((b) => chip('transfer', b.id, b.name, b.color)))
        group.append(heading, list)
        if (tooSmall.length) {
          const note = document.createElement('p')
          note.textContent = 'No stable orbit: ' + tooSmall.join(', ')
          group.append(note)
        }
        return group
      }),
    )
    planeChips.replaceChildren(
      chip('plane', '', flight.primary.body.name + ' equator'),
      ...planes(flight).map((b) => chip('plane', b.id, b.name, b.color)),
    )
    if (held && !dialog.contains(focused))
      for (const input of dialog.querySelectorAll('input'))
        if (input.name === held[0] && input.value === held[1]) input.focus({ preventScroll: true })
  }

  function showHop(flight: Local, preview: string | null) {
    const { target } = flight
    const first = firstHop(flight)
    hopId = first?.body.id
    let text = ''
    if (first && target && first.body.id !== target.body.id)
      text = `${target.body.name} · fly to ${first.body.name} first`
    else if (target?.body.kind === 'star') text = target.body.name + ' · stars are no destination'
    else if (first && !places.querySelector(`[value="${CSS.escape(first.body.id)}"]`))
      text = first.body.name + ' · no stable orbit there'
    // The flight target still owns its first hop if the pilot switches back.
    if (preview && preview !== hopId) text = ''
    write(hop, text)
    hide(hop, !text)
  }

  function showApses(flight: Local) {
    const { orbit, primary } = flight
    for (const name of ['circularize', 'coast'] as const)
      for (const label of dialog.querySelectorAll(`[data-program="${name}"] .chip`)) {
        const input = label.querySelector('input')!
        const at = input.value as Apsis
        const issue = apsisIssue(at, name, flight)
        if (input.disabled !== !!issue) input.disabled = !!issue
        const radius = orbit[at]
        const height = radius === null ? '' : ' · ' + measure(radius - primary.body.radius)
        write(
          label.querySelector('span')!,
          (at === 'periapsis' ? 'Periapsis' : 'Apoapsis') + height,
        )
      }
  }

  function showAmounts(current: Choice, flight: Local) {
    const range = altitudeRange(flight)
    for (const name of Object.keys(inputs) as (keyof typeof inputs)[]) {
      const limits = name === 'clearance' ? clearances : range
      const input = find<HTMLInputElement>(`[name="${name}"]`)
      const value = current[name]
      const text = Number.isFinite(value) ? String(value) : ''
      if (document.activeElement !== input && input.value !== text) input.value = text
      write(find(`#autopilot-${name}-range`), limits ? span(limits, inputs[name]) : '')
      if (limits && input.min !== String(limits.min)) input.min = String(limits.min)
      const most = limits && Number.isFinite(limits.max) ? String(limits.max) : ''
      if (input.max !== most) input.max = most
      const wrong = String(!limits || !(value >= limits.min && value <= limits.max))
      if (input.ariaInvalid !== wrong) input.ariaInvalid = wrong
    }
  }

  function showQuote(
    request: AutopilotRequest | null,
    prompt: string,
    draft: AutopilotDraft | null,
    session: Session,
  ) {
    const { flight } = session
    const current = request && draft && sameRequest(draft.request, request) ? draft : null
    const ready = current?.state === 'ready' ? current.quote : null
    const state = !request
      ? 'idle'
      : ready
        ? 'ready'
        : current?.state === 'refused'
          ? 'refused'
          : 'computing'
    if (quote.dataset.state !== state) quote.dataset.state = state
    write(title, request ? titleOf(request, flight.sources) : 'Flight plan')
    write(
      verdict,
      !request
        ? prompt
        : ready
          ? ready.summary
          : state === 'refused'
            ? 'Unavailable · ' +
              (current!.reason || 'No plan found') +
              (request.program === 'transfer'
                ? transferAlternative(session, request.targetId, current!)
                : '')
            : searching[request.program],
    )
    hide(table, !ready?.legs.length)
    const legs = ready?.legs ?? []
    while (rows.rows.length > legs.length) rows.deleteRow(-1)
    legs.forEach((leg, i) => {
      let row = rows.rows[i]
      if (!row) {
        row = rows.insertRow()
        for (let cell = 0; cell < 3; cell++) row.insertCell()
      }
      write(row.cells[0]!, leg.label)
      write(row.cells[1]!, leg.deltaV > 0 ? speed(leg.deltaV) : '—')
      write(
        row.cells[2]!,
        leg.time === null ? 'if needed' : 'T+ ' + duration(leg.time - flight.time),
      )
    })
    hide(sums, !request)
    const { deltaV } = flight.ship
    // Refusals may state the usable budget after steering margins.
    // The ship reading here always includes that reserve.
    write(budgetLabel, ready ? 'Δv with margins' : 'Ship Δv before margins')
    write(needed, ready ? `${count(ready.deltaV)} of ${speed(deltaV)}` : speed(deltaV))
    hide(estimate, !ready)
    const share = ready && deltaV > 0 ? Math.min(1, ready.deltaV / deltaV) : 0
    const scale = `scaleX(${Math.round(share * 1000) / 1000})`
    if (bar.style.transform !== scale) bar.style.transform = scale
    write(arrival, ready ? 'T+ ' + duration(ready.arrival - flight.time) : '—')
    const trip = request?.program === 'transfer' ? ready : null
    const kg = trip?.fuelAfter
    const known = kg !== undefined && Number.isFinite(kg) && kg >= 0
    hide(fuel, !known)
    write(fuelLabel, known ? 'Est. fuel after margins' : '')
    write(remaining, known ? kilograms(kg) + ' kg' : '')
    const destination = request?.program === 'transfer' ? request.targetId : undefined
    const advice =
      known && destination
        ? transferReserve(session, kg, {
            destination,
            underway: !!trip?.underway,
            captureRisk: !!trip?.captureRisk,
          })
        : null
    const note = trip
      ? (advice?.warning ?? 'Fuel estimate unavailable. Choose another route.')
      : ready
        ? reserveWarning(jumpReserve(session), ready.deltaV)
        : ''
    const departure =
      ready && request
        ? stationDeparture(flight, request, legs[0], session.journal.upgrades.engine)
        : null
    let caution = ''
    if (departure) {
      const path = departure.blocked ? 'is in' : 'may be in'
      const stop = session.autopilot?.engaged ? 'Disengage first. ' : ''
      const clear = ownBurns(flight.nodes, session.autopilot).length
        ? 'Orbit → Clear all burns. '
        : ''
      caution = `${portNames[departure.id]} ${path} the burn path. ${stop}${clear}Flights → Space stations → Move clear. Wait for “Clear of arrays”, then close the station and try again.`
    }
    write(warning, caution && note ? caution + ' ' + note : caution || note)
    hide(hint, !!departure?.blocked)
    // Drafts are borrowed. Keep only a value snapshot, including the
    // destination and the unrounded estimate behind the displayed kg.
    const key = trip ? JSON.stringify([basis, request, trip, note]) : ''
    if (transfer !== key) accept.checked = false
    transfer = key
    write(
      acceptance,
      trip?.captureRisk
        ? 'I accept that I may fly past and be stranded'
        : 'I accept the risk of being stranded',
    )
    hide(risk, !advice?.confirm)
    armed =
      ready && !departure?.blocked && (!trip || known) && (!advice?.confirm || accept.checked)
        ? request
        : null
    if (engage.disabled !== !armed) engage.disabled = !armed
  }

  return {
    samples: 0,
    update(session: Session, stamp: number) {
      const { settings, autopilot } = session
      // Publish a finished search immediately. The 10 Hz readout timer
      // still applies while the estimate and controls are unchanged.
      if (stamp < next && shownState === autopilot?.draft?.state) return
      const flight: Local = {
        ...session.flight,
        nodes: ownBurns(session.flight.nodes, autopilot),
      }
      const first = !choice
      choice ??= initialChoice(flight, !!autopilot?.engaged, destination)
      dialog.classList.toggle('safe', settings.palette === 'colorblind')
      dialog.classList.toggle('still', settings.reducedMotion)

      offer(flight)
      const { request, prompt } = autopilot ? compose(choice, flight) : absent
      const { primary, orbit, ship, nodes } = flight
      // A wrapped orbit summary must keep each unit with its reading.
      const height = (radius: number) =>
        measure(radius - primary.body.radius).replace(' ', '\u00a0')
      const { x, y, z } = ship.position
      write(
        find('.orbitNow'),
        orbit.periapsis < primary.body.radius
          ? `Suborbital over ${primary.body.name} · ${height(Math.hypot(x, y, z))} up`
          : orbit.apoapsis === null
            ? `Passing ${primary.body.name} · Pe\u00a0${height(orbit.periapsis)}`
            : `${primary.body.name} orbit · Pe\u00a0${height(orbit.periapsis)} · Ap\u00a0${height(orbit.apoapsis)}`,
      )
      for (const { id, card, radio, note, options } of cards) {
        const reason = autopilot ? blocked(id, flight) : absent.prompt
        const selected = choice.program === id
        if (radio.disabled !== !!reason) radio.disabled = !!reason
        if (radio.checked !== selected) radio.checked = selected
        card.classList.toggle('selected', selected)
        write(note, reason || describe(id, flight))
        if (options) hide(options, !selected || !!reason)
      }
      pick('transfer', choice.destination)
      pick('plane', choice.plane ?? '')
      pick('circularize', choice.circularize)
      pick('coast', choice.coast)
      showHop(flight, choice.destination)
      showApses(flight)
      showAmounts(choice, flight)

      // A change on board makes an older estimate worthless.
      const state = [
        primary.body.id,
        flight.time,
        ship.fuel,
        ship.deltaV,
        session.journal.upgrades.engine,
        autopilot?.engaged,
        nodes.map((n) => n.time),
      ].join()
      // The flight may also drop an estimate by itself. Ask again, at leisure.
      const lost = !!sent && !autopilot?.draft && stamp > askedAt + 1000
      if (autopilot && stamp >= askAt && (lost || state !== basis || !sameRequest(request, sent))) {
        if (request || sent) {
          sent = request
          askedAt = stamp
          dispatch({ type: 'quote', request })
        }
        basis = state
      }
      const settled = autopilot && stamp >= askAt ? autopilot.draft : null
      showQuote(request, prompt, settled, session)
      shownState = autopilot?.draft?.state
      const engaged = !!autopilot?.engaged
      // Disengage disappears with its box. Keep the keyboard in the dialog.
      const leaving = !engaged && running.contains(document.activeElement)
      hide(running, !engaged)
      if (leaving) enter()
      if (engaged) {
        write(running.querySelector('b')!, autopilot.title)
        write(
          running.querySelector('.leg')!,
          progress(autopilot, flight.time, session.planner?.guidance),
        )
      }
      write(engage, engaged ? 'Engage instead' : 'Engage')
      const clears = nodes.length && request && request.program !== 'plan'
      write(hint, (clears ? 'Clears the burn plan · s' : 'S') + 'teer at any time to take over')
      write(find('.message'), session.message)
      if (first) enter()
      if (reveal) find('.selected').scrollIntoView({ block: 'nearest' })
      reveal = false
      next = stamp + 100
      this.samples++
    },
    /** Listeners and nodes leave with the dialog. Stop observing its layout. */
    dispose() {
      resize.disconnect()
      overflow.disconnect()
      programsBelow.disconnect()
      armed = null
    },
  }
}
