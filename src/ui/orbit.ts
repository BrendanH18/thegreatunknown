import type { Burn, Dispatch, PlanningDisplay, Session } from '../core/contracts'
import {
  armingReserve,
  burnKeys as fields,
  forecastRange,
  pilotPlan,
  steeringReserve,
} from '../core/burns'
import { wholeReading } from '../core/labels'
import { horizon } from './glass'
import { jumpReserve, reserveWarning } from './jumpReserve'
import { courseDraft } from './lunarDraft'
import { assess, burnName, cost, delay, edit, pathDanger, problem, uncovered } from './orbitPlan'
import { orbitPlot, timeAt, type Track } from './orbitPlot'
import {
  attachScrollCue,
  disable,
  followAutopilotPath,
  key as keyName,
  measure,
  write,
} from './readings'
import type { LessonEditor } from './lesson'
import './system.css'
import './orbit.css'
import './scrollCue.css'

// The chart is recreated when reopened. Remember which delays have actually
// elapsed in this flight. A restored plan with no history gets full precision.
const originalDelay = new WeakMap<Burn, number>()

function preciseDelay(time: number, reference: number) {
  const offset = time - reference
  const rounded = Number(offset.toFixed(6))
  return rounded + reference === time ? rounded : offset
}

// Never present a future burn as zero seconds away.
function shortDelay(seconds: number) {
  return Number(seconds.toFixed(3)) || seconds
}

const teachingSteps = new Set([
  'edit',
  'correct',
  'add',
  'revise',
  'late',
  'replan',
  'update',
  'compare',
  'consent',
  'done',
])

const markup = `
<header><h2>${horizon}Orbit planner</h2><button>Return to flight</button></header>
<section>
  <div class="legs">
    <div class="mapStatus"></div>
    <select aria-label="Forecast leg"></select>
    <button aria-pressed="false">Close-up</button>
  </div>
  <canvas role="img" aria-label="Projected patched conics"></canvas>
  <div class="empty" hidden>Prediction unavailable</div>
  <div class="orbitNotes">
    <div class="legend">Planes unfolded · True radii <span></span></div>
    <div class="geometry"></div>
    <div class="route"></div>
    <div class="approach"></div>
  </div>
</section>
<aside>
  <div class="forecast" role="status"></div>
  <div class="editor">
  <div class="altitudeDetail" aria-hidden="true"></div>
  <div class="live"></div>
  <div class="apsides"></div>
  <details class="manualMoon">
    <summary>How to fly a manual Moon course</summary>
    <p>Start a fresh Exploration · Earth flight with the stock engine. Allow up to 250 kg for steering. This device keeps your previous Exploration · Earth flight. Select Moon, then Orbit → Moon course.</p>
  </details>
  <div class="lunar" hidden></div>
  <div id="burnFields">
  <div class="pick"><select aria-label="Planned burn"></select><button>+ New</button></div>
  <div class="clock"></div>
  ${fields
    .map((key, i) => {
      const label = ['<span class="timeLabel">T+ (s)</span>', 'Prograde', 'Normal', 'Radial'][i]
      const slider = `<input aria-label="Adjust ${key}" type="range" step="1">`
      return `<div class="component"><label>${label}
        <input type="number" name="${key}" step="any" aria-label="${key} ${i ? 'in metres per second' : 'in seconds from reference'}"></label>
        ${i ? slider : `<div class="timeline"><div class="ticks" aria-hidden="true"></div>${slider}</div>`}</div>`
    })
    .join('')}
  <div class="budget"></div>
  </div>
  <div class="jumpReserve" id="burn-reserve" role="status"></div>
  <div class="validation" role="status"></div>
  <div class="actions"><button class="remove">Delete</button><button class="apply" aria-describedby="burn-reserve"></button></div>
  <div class="approval">
    <div class="burnSummary"></div>
    <div class="model" id="burn-model"><span>Preview assumes instant thrust. </span>Execute uses fuel at 1×.</div>
    <button class="execute" aria-describedby="burn-model burn-reserve">Execute next burn</button>
  </div>
  <button class="editPlan" aria-expanded="false" aria-controls="burnFields">Edit plan</button>
  <button class="clearPlan" hidden>Clear all burns</button>
  <div class="message" role="status"></div>
  <details class="flightModel"><summary>Flight model and units</summary>
    <p class="chartData"></p>
    <p><span class="epochNote"></span> T+ is measured from the paused flight time. Velocity components in m/s. Forecast uses instantaneous burns, without atmospheric drag or manual thrust. Pe and Ap mark sampled periapsis and apoapsis. All radii from centre. Each patched conic is shown face-on in the direction of travel. The chart preserves sample radii and swept angles, omitting tilt between planes. Drag a square along the existing forecast or use the time field or slider. Ticks mark planned burns. The ring shows the draft until you apply it. ≈ marks a rounded delay or interpolation between samples.</p>
  </details>
  </div>
  <div class="scrollCue" aria-hidden="true" hidden>More ↓</div>
</aside>`

const navigation = /^(Arrow|Page|Home$|End$)/

function samePlan(nodes: readonly Burn[], plan: Burn[]) {
  if (nodes.length !== plan.length) return false
  for (let i = 0; i < nodes.length; i++)
    for (const key of fields) if (nodes[i]![key] !== plan[i]![key]) return false
  return true
}

function option(select: HTMLSelectElement, i: number, text: string) {
  const item = select.options[i]
  if (item) write(item, text)
  else select.add(new Option(text, String(i)))
}

export function createOrbit(
  dialog: HTMLDialogElement,
  dispatch: Dispatch,
  close: () => void,
  edited?: () => void,
) {
  dialog.className = 'tgu-system tgu-orbit'
  dialog.innerHTML = markup
  const find = <T extends HTMLElement = HTMLButtonElement>(s: string) => dialog.querySelector<T>(s)!
  const legs = find<HTMLSelectElement>('.legs select')
  const pick = find<HTMLSelectElement>('.pick select')
  const zoom = find('.legs button')
  const reset = find('.pick button')
  const apply = find('.apply')
  const remove = find('.remove')
  const clear = find('.clearPlan')
  const execute = find('.execute')
  const editPlan = find('.editPlan')
  const canvas = find<HTMLCanvasElement>('canvas')
  const chart = orbitPlot(canvas)
  const status = find('.validation')
  const warning = find('.jumpReserve')
  let reserve: ReturnType<typeof jumpReserve> = null
  const editor = find<HTMLElement>('.editor')
  const scrollCue = attachScrollCue(editor, find<HTMLElement>('.scrollCue'))
  const tips = dialog.getElementsByClassName('lesson')
  const chartData = find<HTMLElement>('.chartData')
  const readings = dialog.querySelectorAll(
    '.forecast, .live, .apsides, .geometry, .route, .approach',
  )
  const geometry = find<HTMLElement>('.geometry')
  const dragHint = find<HTMLElement>('.legend span')
  const ticks = find<HTMLElement>('.ticks')
  const timeLabel = find<HTMLElement>('.timeLabel')
  let track: Track = []
  let drag:
    | {
        id: number
        x: number
        y: number
        original: string
        epoch: number | undefined
        dirty: boolean
      }
    | undefined
  let plan: Burn[] = []
  let offsets = new Map<number, number>()
  let epoch: number | undefined
  let selected = -1
  let reference = NaN
  let now = 0,
    budget = 0,
    next = 0
  let missing = ''
  let danger = ''
  let ready = false,
    dirty = false,
    detail = false
  let forecast: ReturnType<typeof assess>['forecast'] = null
  let editable = false
  let state: PlanningDisplay['state'] | undefined
  let impulses: number | undefined
  let frame = ''
  let guiding = false
  let lesson = false
  /** The pilot's plan behind a burn of the autopilot's, else null. */
  let own: readonly Burn[] | null = null
  /** What comes back when the computer stops. Not a burn that it has started. */
  let behind: readonly Burn[] | null = null
  let follow = false
  /** An edit was sent, and the plan has yet to change. */
  let submitted = false
  let requested: { time: number; offset: number } | undefined
  let snapshot: LessonEditor | undefined
  const course = courseDraft(find('.lunar'), () => {
    next = 0
  })

  const controls = fields.map((key) => {
    const number = find<HTMLInputElement>(`[name="${key}"]`)
    const slider = number.closest('div')!.querySelector('input[type=range]') as HTMLInputElement
    const change = () => {
      dirty = true
      if (key === 'time') {
        epoch = undefined
        follow = true
        next = Math.min(next, performance.now() + 40)
      }
      validate()
      edited?.()
    }
    number.oninput = () => {
      slider.value = number.value
      change()
    }
    slider.oninput = () => {
      number.value = slider.value
      change()
    }
    return { key, number, slider }
  })
  function draft(): Burn {
    const burn = { time: 0, prograde: 0, normal: 0, radial: 0 }
    for (const c of controls) burn[c.key] = c.number.valueAsNumber
    // Only an actual T+ edit can move a scheduled burn.
    burn.time = epoch ?? burn.time + reference
    return burn
  }
  function populate(node?: Burn) {
    const absolute = node?.time ?? (plan.at(-1)?.time ?? now) + 60
    const offset = absolute - reference
    epoch = absolute
    // Preserve the pilot's decimals at the original pause, including after
    // Reset. Only shorten a computed delay, never a Moon course suggestion.
    const original = offsets.get(absolute)
    const computed = !node || (own !== null && node === plan[0])
    const elapsed = original !== undefined && original + reference !== absolute
    const shown =
      computed || elapsed ? shortDelay(offset) : (original ?? preciseDelay(absolute, reference))
    for (const { key, number, slider } of controls) {
      const value = node?.[key] ?? 0
      // Nobody typed the decimals of a fresh burn or of the autopilot's.
      number.value = String(key === 'time' ? shown : computed ? Number(value.toFixed(1)) : value)
      slider.value = number.value
    }
  }
  function select(index: number) {
    selected = index
    reference = now
    const node = plan[index]
    populate(node)
    pick.selectedIndex = node ? index : plan.length
    write(apply, node ? 'Update burn' : 'Add burn')
    dirty = false
    follow = true
    next = 0
    validate()
  }
  function validate() {
    snapshot = undefined
    course.lock(dirty)
    const node = draft()
    const edited = edit(plan, selected, node)
    // What applying it would leave. The autopilot's burn is not the pilot's to pay.
    const kept = pilotPlan(edited, plan, behind, now)
    const end = forecast?.end ?? now
    // Earlier edits can restore coverage of later nodes. Only execution
    // depends on the current projection's horizon.
    // Only the burn being edited has to fit the range. An older save can hold
    // a later one that the pilot has yet to change.
    // Trimming a plan that is over the limit always helps.
    const current = cost(own ?? plan)
    const refused = (nodes: readonly Burn[]) =>
      cost(nodes) < current
        ? problem(nodes, now, Infinity, Infinity)
        : problem(nodes, now, Infinity, budget, steeringReserve(budget))
    const error =
      refused(kept) || (node.time - now > forecastRange ? 'Choose a time within two years.' : '')
    write(reset, dirty ? 'Reset' : '+ New')
    const which = selected === 0 ? 'this' : 'the first'
    const computer = own ? `The autopilot is flying ${which} burn · any change takes over` : ''
    // A plan from an older save can use the whole tank. Say why it won't start.
    const blocked =
      problem(plan, now, Infinity, budget, armingReserve) &&
      problem(plan, now, Infinity, budget, steeringReserve(budget))
    write(status, dirty ? error || 'Draft burn' : computer || blocked || missing)
    const sum = cost(dirty ? kept : plan)
    const short = sum <= budget ? reserveWarning(reserve, sum) : ''
    write(warning, (!dirty && danger) || short)
    const limit = Math.max(0, budget - steeringReserve(budget))
    // The burns still to come may dip into what is kept for steering.
    const dips = !dirty && !blocked && sum > limit ? ' · using steering reserve' : ''
    write(
      find('.budget'),
      `Δv  ${Number.isFinite(sum) ? sum.toFixed(1) : '—'} / ${limit.toFixed(1)} m/s${dips}`,
    )
    write(find('.clock'), `From now ${delay(node.time - now)} · Δv in m/s`)
    const time = controls[0]!.number
    const approximate = epoch !== undefined && time.valueAsNumber + reference !== epoch
    write(timeLabel, approximate ? 'T+ (s) ≈' : 'T+ (s)')
    const exact = approximate ? ` Exact T+ ${node.time - reference} s.` : ''
    const description = approximate ? 'Rounded.' + exact : null
    if (time.ariaDescription !== description) time.ariaDescription = description
    write(find('.epochNote'), `T₀ ${reference} s from J2000 TDB.${exact}`)
    const timeline = controls[0]!.slider
    const reading = timeline.value + ' seconds from now'
    if (timeline.ariaValueText !== reading) timeline.ariaValueText = reading
    disable(apply, !editable || !!error || !dirty || samePlan(edited, plan))
    const rest = pilotPlan(edit(plan, selected), plan, behind, now)
    disable(remove, !editable || !plan[selected] || !!refused(rest))
    const hideClear = !state || !plan.length
    if (clear.hidden !== hideClear) clear.hidden = hideClear
    disable(reset, !editable)
    disable(
      execute,
      dirty ||
        !ready ||
        !plan.length ||
        !!blocked ||
        !!problem(plan.slice(0, impulses), now, end, budget),
    )
    for (const { number, slider } of controls) {
      disable(number, !editable)
      disable(slider, !editable)
    }
  }
  find('header button').onclick = close
  zoom.onclick = () => {
    detail = !detail
    zoom.ariaPressed = String(detail)
    next = 0
  }
  legs.onchange = () => {
    follow = false
    next = 0
  }
  pick.onchange = () => {
    select(pick.selectedIndex)
    showSelection()
    edited?.()
  }
  function expandEditor(expand: boolean) {
    editPlan.ariaExpanded = String(expand)
    write(editPlan, expand ? 'Hide editor' : 'Edit plan')
  }
  editPlan.onclick = () => {
    const expand = editPlan.ariaExpanded !== 'true'
    expandEditor(expand)
    if (expand) {
      pick.focus({ preventScroll: true })
      showSelection()
    } else editor.scrollTop = 0
  }
  function showSelection() {
    editor.scrollTop = 0
    const bottom = controls[0]!.number.getBoundingClientRect().bottom
    const cutoff = editor.getBoundingClientRect().bottom - 4
    if (bottom > cutoff) editor.scrollTop = Math.ceil(bottom - cutoff)
  }
  /** Bring the answer to a refused edit into view, above the More cue. */
  function showAnswer() {
    const { bottom } = find('.message').getBoundingClientRect()
    editor.scrollTop += Math.max(0, bottom + 40 - editor.getBoundingClientRect().bottom)
  }
  reset.onclick = () => {
    select(dirty ? selected : plan.length)
    controls[0]!.number.focus({ preventScroll: true })
    revealTime()
    edited?.()
  }
  function revealTime() {
    const field = controls[0]!.number
    const bounds = field.getBoundingClientRect(),
      pane = editor.getBoundingClientRect()
    if (bounds.top < pane.top + 4 || bounds.bottom > pane.bottom - 4)
      editor.scrollTop += bounds.top - pane.top - 32
  }
  controls[0]!.number.onfocus = revealTime
  // A ready forecast can wrap after the plan has already been accepted.
  // Keep the selected burn and T+ in view when that or a new hint shrinks
  // the editor, without resetting the user's scroll on ordinary HUD updates.
  const resize = new ResizeObserver(() => {
    // On accepting a lesson burn the picker folds away. Keep the next Tab
    // on Review, without leaving Enter on a button that can arm thrust.
    if (
      tips[0]?.getAttribute('data-stage') === 'compare' &&
      editPlan.ariaExpanded !== 'true' &&
      (document.activeElement === pick || document.activeElement === document.body)
    )
      find<HTMLElement>('.brief').focus({ preventScroll: true })
    if (document.activeElement === pick) showSelection()
    else if (document.activeElement === controls[0]!.number) revealTime()
  })
  resize.observe(editor)
  resize.observe(find('.altitudeDetail'))
  // The Moon course can return after a draft becomes a planned burn.
  // Its row moves the time field without resizing the editor itself.
  resize.observe(find('.lunar'))
  dialog.addEventListener('close', () => resize.disconnect(), { once: true })
  canvas.onpointerdown = (e) => {
    if (!editable || e.button !== 0 || drag) return
    const box = canvas.getBoundingClientRect()
    let best = 22,
      index = -1
    for (const v of track) {
      if (v.burn < 0 || v.x < 0 || v.y < 0 || v.x > canvas.clientWidth || v.y > canvas.clientHeight)
        continue
      const d = Math.hypot(e.clientX - box.left - v.x, e.clientY - box.top - v.y)
      if (d < best) {
        best = d
        index = v.burn
      }
    }
    if (index < 0 || (dirty && index !== selected)) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    if (index !== selected) select(index)
    edited?.()
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      original: controls[0]!.number.value,
      epoch,
      dirty,
    }
    revealTime()
  }
  canvas.onpointermove = (e) => {
    if (e.pointerId !== drag?.id || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return
    const box = canvas.getBoundingClientRect(),
      input = controls[0]!.number
    const time = timeAt(track, e.clientX - box.left, e.clientY - box.top, draft().time)
    input.value = String(Math.max(1, Math.round(time - reference)))
    input.dispatchEvent(new Event('input'))
  }
  canvas.onpointerup = (e) => {
    if (e.pointerId === drag?.id) drag = undefined
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (e.pointerId !== drag?.id) return
    controls[0]!.number.value = controls[0]!.slider.value = drag.original
    epoch = drag.epoch
    dirty = drag.dirty
    drag = undefined
    next = 0
    validate()
    edited?.()
  }
  function submit(nodes: Burn[], focusTime?: number) {
    // Invalidate synchronously, including the gap before the next HUD sample.
    course.invalidate()
    ready = false
    execute.disabled = true
    snapshot = undefined
    requested =
      focusTime === undefined
        ? undefined
        : { time: focusTime, offset: controls[0]!.number.valueAsNumber }
    if (editPlan.ariaExpanded === 'true') expandEditor(false)
    // Apply may become disabled on the very next sample. Keep keyboard
    // focus in the editor without implicitly arming the execution button.
    pick.focus({ preventScroll: true })
    showSelection()
    next = 0
    submitted = true
    dispatch({ type: 'burn', nodes })
  }
  apply.onclick = () => {
    validate()
    if (apply.disabled) return
    const node = draft()
    submit(edit(plan, selected, node), node.time)
  }
  remove.onclick = () => {
    validate()
    if (!remove.disabled) submit(edit(plan, selected))
  }
  clear.onclick = () => submit([])
  execute.onclick = () => {
    validate()
    if (execute.disabled) return
    ready = false
    execute.disabled = true
    snapshot = undefined
    next = 0
    submitted = true
    dispatch({ type: 'execute' })
  }
  dialog.addEventListener('keydown', (e) => {
    if (e.repeat && e.key === 'Enter') e.preventDefault()
  })
  // The flight's own keys are off while this chart is open. Answer Execute
  // here as a press of its button. Escape always closes the chart.
  function keeps(focus: Element | null, key: string) {
    if (!focus || focus === document.body || focus === dialog) return false
    // Enter and Space press what they are on. They must never arm a burn
    // from Add burn or from the list that takes focus after it.
    if (key === 'Enter' || key === ' ') return true
    if (focus === execute) return false
    // A lesson note or another dialog holds focus to be read first.
    if (!dialog.contains(focus) || focus.closest('.lesson')) return true
    if (!focus.matches('button, summary, select, [type=range]')) return true
    // Lists and sliders move on these. A list also finds its items by number,
    // and by any letter of their names, however slowly the pilot types.
    if (navigation.test(key)) return true
    if (!(focus instanceof HTMLSelectElement)) return false
    const letter = key.toLowerCase()
    return /^\d$/.test(key) || [...focus.options].some((o) => o.text.toLowerCase().includes(letter))
  }
  let shortcut = 'Enter'
  const lifetime = new AbortController()
  followAutopilotPath(() => [find('.courseDetail')], lifetime.signal)
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.code !== shortcut ||
        e.key === 'Escape' ||
        e.repeat ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        !dialog.open ||
        keeps(document.activeElement, e.key) ||
        !execute.getClientRects().length
      )
        return
      e.preventDefault()
      execute.click()
    },
    { signal: lifetime.signal },
  )
  find('header button').focus()

  return {
    dispose() {
      scrollCue.dispose()
      lifetime.abort()
      chart.dispose()
    },
    lessonEditor(): LessonEditor {
      return (snapshot ??= Object.freeze({
        draft: dirty ? Object.freeze(draft()) : null,
        newBurn: selected === plan.length,
        canExecute: !execute.disabled && Number.isFinite(reference),
      }))
    },
    samples: 0,
    update(session: Session, stamp: number) {
      const { flight, settings, message, planner } = session
      const { ship, trajectory, nodes, primary, orbit, controls: axes } = flight
      shortcut = settings.bindings.execute ?? 'Enter'
      const label = keyName(settings.bindings, 'execute', 'Enter')
      const usable = shortcut === 'Escape' ? null : label
      if (execute.ariaKeyShortcuts !== usable) execute.ariaKeyShortcuts = usable
      const changed = !samePlan(nodes, plan) || !own !== !planner?.own
      const teaching = teachingSteps.has(tips[0]?.getAttribute('data-stage') ?? '')
      if (
        stamp < next &&
        !changed &&
        teaching === lesson &&
        state === planner?.state &&
        impulses === planner?.impulses &&
        guiding === !!planner?.guidance &&
        !!forecast === !!trajectory &&
        now === flight.time &&
        frame === primary.body.id &&
        budget === ship.deltaV &&
        editable === (!!planner && !ship.landed)
      )
        return
      if (changed || now !== flight.time || frame !== primary.body.id || budget !== ship.deltaV)
        course.invalidate()
      state = planner?.state
      lesson = teaching
      impulses = planner?.impulses
      guiding = !!planner?.guidance
      own = planner?.own ?? null
      behind = own && planner?.guidance?.phase === 'burning' ? [] : own
      frame = primary.body.id
      editable = !!planner && !ship.landed
      now = flight.time
      budget = ship.deltaV
      reserve = jumpReserve(session)
      const points = trajectory?.points ?? []
      danger = pathDanger(planner, points, flight.sources)
      const result = assess(planner, points, nodes, now, frame, danger)
      const coast = planner?.coastRate ?? 1
      write(execute, coast > 1 ? `Coast at ${coast}× and execute next burn` : 'Execute next burn')
      forecast = result.forecast
      missing = uncovered(planner, nodes.length)
      write(find('.forecast'), result.summary)
      write(find('.empty'), state === 'computing' ? 'Computing path…' : 'Prediction unavailable')
      ready =
        result.ready &&
        !!forecast &&
        editable &&
        forecast.legs.every((l) => flight.sources.some((s) => s.body.id === l.id))
      dialog.classList.toggle('teaching', lesson && ready)
      dialog.classList.toggle('danger', !!danger)
      if (lesson) {
        write(
          find('.mapStatus'),
          `${primary.body.name} · ${flight.paused ? 'Paused' : flight.warp + '×'}`,
        )
      }
      const safe = settings.palette === 'colorblind'
      dialog.classList.toggle('safe', safe)
      const thrust =
        ship.fuel > 0
          ? 'Manual thrust ' + wholeReading(100 * axes.throttle) + '%'
          : 'No fuel · No thrust'
      write(
        find('.live'),
        `${primary.body.name} · ${flight.paused ? 'Paused' : flight.warp + '×'} · ${thrust}`,
      )
      write(
        find('.apsides'),
        `From centre · Pe ${measure(orbit.periapsis)} · Ap ${orbit.apoapsis === null ? 'unbound' : measure(orbit.apoapsis)}`,
      )
      write(find('.message'), message)
      if (submitted && !changed && message) showAnswer()
      submitted = false
      const closest = trajectory?.closest
      write(
        find('.approach'),
        closest && flight.target && forecast
          ? `Closest · ${flight.target.body.name} centre · ${measure(closest.distance)} · ${delay(closest.time - now)}`
          : 'Closest approach unavailable',
      )

      if (changed || !Number.isFinite(reference)) {
        drag = undefined
        // Applying a velocity edit replaces all node objects. Match those
        // copies by epoch and drop any offsets no longer in the plan.
        offsets = new Map(
          nodes.map((node) => {
            const initial =
              requested?.time === node.time
                ? requested.offset
                : (offsets.get(node.time) ??
                  originalDelay.get(node) ??
                  preciseDelay(node.time, now))
            originalDelay.set(node, initial)
            return [node.time, initial]
          }),
        )
        plan = nodes.map((n) => ({ ...n }))
        pick.length = 0
        plan.forEach((n, i) => option(pick, i, `${burnName(i, !!own)} · ${delay(n.time - now)}`))
        option(pick, plan.length, 'New burn')
        select(
          Math.max(
            0,
            plan.findIndex((n) => n.time === requested?.time),
          ),
        )
        requested = undefined
        const burn = plan[0]
        const seconds = burn ? shortDelay(burn.time - now) : 0
        const rounded = burn && seconds + now !== burn.time
        const summary = find('.burnSummary')
        const components = burn
          ? [
              burn.prograde && `Prograde ${burn.prograde} m/s`,
              burn.normal && `Normal ${burn.normal} m/s`,
              burn.radial && `Radial ${burn.radial} m/s`,
            ]
              .filter(Boolean)
              .join(' · ')
          : ''
        summary.classList.toggle('surveyTurn', !!(session.firstBearing && burn?.normal))
        write(summary, burn ? `${components} · T+${rounded ? '≈' : ''}${seconds} s` : '')
      }
      const suggestion = course.update(session, ready)
      if (suggestion && !dirty && !plan.length && reference === now) {
        populate(suggestion)
        dirty = follow = true
        pick.focus({ preventScroll: true })
        showSelection()
      }
      const timeline = controls[0]!.slider
      const duration = Math.max(
        1,
        Math.ceil(Math.max(forecast?.end ?? now + 3600, plan.at(-1)?.time ?? now) - reference),
      )
      if (changed || Number(timeline.max) !== duration) {
        ticks.replaceChildren(
          ...plan.map((node) => {
            const mark = document.createElement('i')
            mark.style.left =
              (100 * Math.max(0, node.time - reference - 1)) / Math.max(1, duration - 1) + '%'
            return mark
          }),
        )
      }
      const most = Math.max(0, Math.floor(budget - steeringReserve(budget)))
      for (const { slider, key, number } of controls) {
        const min = String(key === 'time' ? 1 : -most)
        const max = String(key === 'time' ? duration : most)
        if (slider.min !== min) slider.min = min
        if (slider.max !== max) slider.max = max
        if (slider.value !== number.value) slider.value = number.value
      }
      validate()
      if (suggestion) edited?.()
      if (changed && document.activeElement === pick) showSelection()
      const time = draft().time
      const route = find('.route')
      const name = (id: string) => flight.sources.find((s) => s.body.id === id)?.body.name ?? id
      const arcs = forecast?.legs ?? []
      if (legs.length > Math.max(1, arcs.length)) legs.length = Math.max(1, arcs.length)
      arcs.forEach(({ first, last, id }, i) => {
        option(legs, i, `${i + 1} / ${arcs.length} · ${name(id)}`)
        if (follow && time >= points[first]!.time && time <= points[last]!.time)
          legs.selectedIndex = i
      })
      const leg = arcs[legs.selectedIndex]
      disable(legs, !leg)
      const body = flight.sources.find((s) => s.body.id === leg?.id)?.body
      const empty = find('.empty')
      const visible = !!leg && !!body
      if (empty.hidden !== visible) empty.hidden = visible
      if (canvas.hidden === visible) canvas.hidden = !visible
      if (leg && body) {
        const { first, last } = leg
        const incoming = first
          ? `From ${name(points[first - 1]!.frameId)} · SOI in ${delay(points[first]!.time - now)}`
          : ''
        const outgoing =
          last < points.length - 1
            ? `To ${name(points[last + 1]!.frameId)} · SOI out ${delay(points[last]!.time - now)}`
            : 'End ' + delay(points[last]!.time - now)
        write(
          route,
          [body.name + ' radius ' + measure(body.radius), incoming, outgoing]
            .filter(Boolean)
            .join(' · '),
        )
        const view = chart.draw(
          { flight, body, leg, detail, cursor: time, safe, automatic: !!own, lesson },
          changed,
        )
        track = view?.track ?? []
        write(geometry, view?.readout ?? '')
        const draggable = editable && track.some((v) => v.burn >= 0)
        dragHint.classList.toggle('draggable', draggable)
        write(dragHint, draggable ? '■ Drag to adjust burn time' : 'Patched conics')
        disable(zoom, !view?.canZoom)
        if (zoom.disabled) {
          detail = false
          if (zoom.ariaPressed !== 'false') zoom.ariaPressed = 'false'
        }
      } else {
        disable(zoom, !leg)
        track = []
        drag = undefined
        write(geometry, '')
        write(dragHint, '')
        chart.clear()
        option(legs, 0, 'No forecast')
        write(route, primary.body.name + ' radius ' + measure(primary.body.radius))
      }
      if (leg) follow = false
      if (lesson)
        write(
          chartData,
          Array.from(readings, (el) => el.textContent)
            .filter(Boolean)
            .join('\n'),
        )
      next = stamp + 200
      this.samples++
      scrollCue.refresh()
    },
  }
}
