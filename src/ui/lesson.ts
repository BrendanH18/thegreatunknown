import type { Binding, Bindings } from '../core/contracts'
import type { createTutorial, LessonSignals } from '../game/tutorial'
import { focusFlight } from './menus'
import { altitudePlot } from './orbitAltitude'
import { adaptAutopilotPath, key } from './readings'
import { flightPress } from './touch'

export type LessonEditor = Readonly<Pick<LessonSignals, 'draft' | 'canExecute' | 'newBurn'>>
export type LessonEdge = 'compared' | 'replay' | 'review' | 'dismiss'
type Tutorial = ReturnType<typeof createTutorial>
type Hint = NonNullable<ReturnType<Tutorial['observe']>>
type Invitation = NonNullable<ReturnType<Tutorial['invitation']>>
export type LessonDisplay = Hint | Invitation | 'replay' | null
export type LessonAdapter = (editor: LessonEditor, edge?: LessonEdge) => LessonDisplay
export const closedEditor: LessonEditor = Object.freeze({ draft: null, canExecute: false })

const shortcuts: Partial<Record<Hint['action'], Binding>> = {
  scan: 'scan',
  wait: 'scan',
  collect: 'collect',
  orbit: 'orbit',
  pause: 'pause',
  abortBurn: 'pause',
}
const fields: Partial<Record<Hint['stage'], string>> = {
  add: '.apply',
  update: '.apply',
  clearPlan: '.clearPlan',
  consent: '.execute',
  reset: '.pick button',
}
// These match the three steps in the briefing. A warning that interrupts
// the exercise should not look like a completed task.
const phase: Partial<Record<Hint['stage'], number>> = {
  target: 1,
  scan: 1,
  scanning: 1,
  collect: 1,
  orbit: 2,
  computing: 2,
  edit: 2,
  correct: 2,
  revise: 2,
  update: 2,
  replan: 2,
  late: 2,
  add: 2,
  compare: 2,
  consent: 3,
  countdown: 3,
  frozen: 3,
  firing: 3,
  check: 3,
  done: 3,
}
const phases = ['', 'Survey', 'Plan', 'Fly']
const offers = {
  offer: ['Welcome to orbit', 'Scan Earth and try a short burn, or fly on your own.'],
  surveyed: ['Earth surveyed', 'Collect orbital dust to continue.'],
  sampled: ['Dust collected', 'Plan a short burn in Orbit.'],
  retarget: ['Dust collected', 'Select Earth to continue the lesson.'],
  saved: ['Burn planned', '10 m/s prograde. Nothing is armed.'],
  custom: ['Your flight plan', 'Edit in Orbit or skip to keep your plan.'],
  guiding: ['Guidance active', 'Hiding tips keeps the burn armed.'],
} as const satisfies Record<Invitation, readonly [string, string]>

// In compact flight the action and its shortcut sit beside the tip.
// Keep the live region and button descriptions intact on rotation.
type Tip = readonly [string, string]
const completed: Tip = ['Lesson complete', 'Preview in Autopilot. Engage to depart.']
const shortTips: Partial<Record<Invitation | Hint['stage'] | 'replay', Tip>> = {
  offer: [offers.offer[0], 'Scan Earth. Try a short burn.'],
  surveyed: offers.surveyed,
  sampled: offers.sampled,
  // Resume lesson and Skip already sit beside the target cue.
  retarget: ['Target → Earth', ''],
  guiding: ['', 'Burn stays armed.'],
  custom: offers.custom,
  target: ['Select Earth', 'The scanner follows your target.'],
  coast: ['Coast at 1×', 'Release flight controls before planning.'],
  scan: ['Survey Earth', 'Scans go in your journal.'],
  scanning: ['Scanning Earth', 'Keep Earth selected until the scan ends.'],
  collect: ['Collect orbital dust', 'Earth surveyed. Use dust for upgrades.'],
  orbit: ['Dust collected', 'Planning pauses flight.'],
  saved: offers.saved,
  countdown: ['Burn armed', 'Fires at zero. Steering cancels.'],
  firing: ['Δv left', 'Speed to gain. Abort to stop.'],
  stopped: ['Burn stopped', 'Check orbit and fuel before retrying.'],
  review: ['Burn stopped', 'Plan kept. Nothing armed.'],
  expired: ['Missed ignition', 'Replan at T+60 s.'],
  check: ['Burn complete', 'Compare with preview.'],
  done: completed,
}

// Use the coast to explain why the altitude gauge barely moves at ignition.
// Keep live announcements to two cues during the minute before the burn.
function explanation(hint: Hint, tip: Tip | null) {
  if (hint.stage === 'countdown') {
    if (hint.values.seconds <= 10) return 'Watch your speed at zero.'
    if (hint.values.seconds <= 40)
      return tip ? 'Watch for a higher apoapsis.' : 'Watch for a higher apoapsis after the burn.'
  }
  return tip?.[1] ?? hint.reason
}

export function control(hint: Pick<Hint, 'action' | 'stage'>, bindings: Bindings, touch = false) {
  switch (hint.action) {
    case 'target':
      return 'Target → Earth'
    case 'scan':
      return touch ? 'Tap Scan' : 'Scan · ' + key(bindings, 'scan', 'F')
    case 'collect':
      return touch ? 'Tap Collect' : 'Collect · ' + key(bindings, 'collect', 'C')
    case 'pause':
      return touch ? 'Tap Resume' : 'Resume · ' + key(bindings, 'pause', 'Escape')
    case 'orbit':
      return touch ? '' : 'Maps → Orbit · ' + key(bindings, 'orbit', 'M')
    case 'abortBurn':
      if (touch) return ''
      return (hint.stage === 'frozen' ? 'Resume · ' : 'Pause · ') + key(bindings, 'pause', 'Escape')
    case 'wait':
      if (hint.stage !== 'scanning') return ''
      return touch ? 'Tap Cancel to stop' : 'Cancel · ' + key(bindings, 'scan', 'F')
    case 'flight':
      return hint.stage === 'flight' ? '' : 'Return to flight'
    default:
      return ''
  }
}

// Match the flight HUD's precision. Keep the smaller forecast error in metres.
function km(metres: number) {
  return (metres / 1000).toFixed(1)
}

export function apsides(
  { radius, before, predicted, actual }: Hint['values'],
  inset?: HTMLElement | null,
) {
  if (!(predicted > before && before > 0)) return ''
  // Match the 400 km opening altitude. The full chart still uses radii.
  if (inset)
    inset.innerHTML = altitudePlot(
      (before - radius) / 1000,
      (predicted - radius) / 1000,
      actual > 0 ? (actual - radius) / 1000 : undefined,
    )
  const result =
    actual > 0
      ? ` · Measured ${km(actual - radius)} (${(actual - predicted).toFixed(2)} m vs preview)`
      : ''
  return `Ap (km above Earth) · Before ${km(before - radius)} · Preview ${km(predicted - radius)}${result}`
}

export function lessonView(
  hud: HTMLElement,
  observe: LessonAdapter,
  editor: () => LessonEditor,
  open: (destination: 'flight' | 'autopilot' | 'orbit') => void,
) {
  const lifetime = new AbortController()
  const pointer = globalThis.matchMedia?.('(pointer: coarse)')
  const portrait = globalThis.matchMedia?.('(width < 388px) and (480px <= height <= 600px)')
  const shortFinish = globalThis.matchMedia?.('(width <= 470px) and (height <= 600px)')
  const landscape = globalThis.matchMedia?.('(471px <= width < 600px) and (height <= 380px)')
  const box = document.createElement('div')
  box.className = 'lesson'
  box.setAttribute('role', 'group')
  box.ariaLabel = 'First flight lesson'
  box.innerHTML = `<div class="brief" role="status" aria-atomic="true" tabindex="-1"><small></small><b></b><em></em><span></span><div></div></div>
  <button class="lessonStart"></button><button class="lessonSet"></button><button class="lessonFind">Show control</button><button class="lessonCompare">Review burn</button><button class="lessonMoon" aria-haspopup="dialog">Preview Moon trip</button><button class="lessonSkip" aria-label="Skip lesson">Skip</button>`
  const brief = box.querySelector<HTMLElement>('.brief')!
  const progress = brief.querySelector('small')!
  const title = brief.querySelector('b')!
  const cue = brief.querySelector('em')!
  const reason = brief.querySelector('span')!
  const reading = brief.querySelector('div')!
  const start = box.querySelector<HTMLButtonElement>('.lessonStart')!
  const moon = box.querySelector<HTMLButtonElement>('.lessonMoon')!
  moon.setAttribute('aria-description', 'Opens Autopilot. Choose Engage there to depart.')
  const skip = box.querySelector<HTMLButtonElement>('.lessonSkip')!
  const find = box.querySelector<HTMLButtonElement>('.lessonFind')!
  const fill = box.querySelector<HTMLButtonElement>('.lessonSet')!
  let destination: HTMLElement | null = null
  let adjustment: Hint['adjustment']
  // Use the real editor's input handler. This only fills the one indicated
  // field. Adding the plan and arming guidance both stay with the pilot.
  fill.onclick = () => {
    const input = destination
    if (
      fill.hidden ||
      !adjustment ||
      !(input instanceof HTMLInputElement) ||
      !input.isConnected ||
      input.disabled ||
      input.name !== adjustment.field
    )
      return
    input.valueAsNumber = adjustment.value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    brief.focus({ preventScroll: true })
    destination?.scrollIntoView({ block: 'nearest' })
  }
  find.onclick = () => {
    if (find.hidden || !destination?.isConnected) return
    destination.scrollIntoView({ block: 'center' })
    // Locate Execute without leaving a second Enter able to arm thrust.
    // The model note immediately precedes it in tab order.
    if (destination.matches('.pick button, .clearPlan')) {
      // Locate a destructive action without giving it the next Enter.
      brief.focus({ preventScroll: true })
    } else if (destination.matches('.execute')) {
      const note = destination.previousElementSibling as HTMLElement
      note.tabIndex = -1
      note.focus({ preventScroll: true })
    } else {
      destination.focus({ preventScroll: true })
      if (destination instanceof HTMLInputElement) destination.select()
    }
  }
  const compare = box.querySelector<HTMLButtonElement>('.lessonCompare')!
  const header = hud.querySelector('header')!
  let stage = ''
  let plan: Hint['plan'] = null
  let openOrbit = false
  let startEdge: LessonEdge | undefined
  let lastExplanation = ''
  let host: HTMLElement | undefined
  let keys: Bindings = {}
  let binding: string | undefined
  let before = 0,
    predicted = 0,
    actual = 0
  let changes = 0
  let coarse: boolean | undefined
  let short = false
  // Rebuild the measured result on rotation too. A change of viewport
  // must not replace the gain with the generic completion cue.
  function briefing(name: string, hint: Hint | null, text: string, note: string, compact: boolean) {
    short = compact
    if (compact) box.dataset.tip = name
    else delete box.dataset.tip
    const part = hint && phase[hint.stage]
    progress.textContent = part ? part + (compact ? '/3 ' : '/3 · ' + phases[part] + ' ') : ''
    lastExplanation = note
    if (name === 'check') text = `Apoapsis raised by ${km(actual - before)} km`
    if (name === 'compare') note += ` This burn would raise it by ${km(predicted - before)} km.`
    if (name === 'done') {
      text = completed[0]
      const result =
        actual > before
          ? `You raised your apoapsis by ${km(actual - before)} km.`
          : 'Compare your new orbit with the preview.'
      note = result
      if (host !== hud) note += ' Finish to fly freely or preview a Moon trip in Autopilot.'
      else if (!compact) note += ' ' + completed[1]
    }
    title.textContent = text
    reason.textContent = adaptAutopilotPath(note)
  }
  function instruct(hint: Hint | null) {
    coarse = pointer?.matches
    if (host !== hud && hint?.action === 'abortBurn')
      cue.textContent = 'Return to flight → Abort burn'
    else if (
      !hint ||
      (host !== hud && hint.action === 'orbit') ||
      (host === hud && hint.action === 'flight')
    )
      cue.textContent = ''
    else cue.textContent = control(hint, keys, coarse)
  }
  function render(value: LessonDisplay) {
    if (!host || !value) {
      if (stage) cancelPresses()
      destination?.removeAttribute('data-lesson-field')
      destination = null
      adjustment = undefined
      box.remove()
      stage = ''
      return
    }
    const hint = typeof value === 'string' ? null : value
    const name = typeof value === 'string' ? value : value.stage
    const offer = typeof value === 'string' && value !== 'replay'
    const currentPlan =
      hint?.plan ?? (value === 'saved' || value === 'custom' || value === 'guiding' ? value : null)
    const invitation = offer ? value : hint?.stage === 'busy' ? currentPlan : null
    const tipName =
      invitation === 'custom' || invitation === 'saved'
        ? invitation
        : name === 'stopped' && currentPlan === 'saved'
          ? 'review'
          : name
    // On a short landscape phone the burn and its reminder share a column.
    // Keep the full survey instructions and steering warning before ignition.
    const compact =
      portrait?.matches ||
      (tipName === 'done' && shortFinish?.matches) ||
      (landscape?.matches && (tipName === 'guiding' || tipName === 'firing'))
    const tip = host === hud && compact ? shortTips[tipName] : undefined
    const copy = tip ?? (invitation && offers[invitation])
    const headline = copy?.[0] ?? hint?.title ?? ''
    const action = hint?.action
    const shortcut = action && shortcuts[action]
    const currentKey = shortcut && keys[shortcut]
    const values = hint?.values
    const manual = name === 'review' && currentPlan === 'custom'
    const note = manual
      ? 'Choose Clear all burns to try again, or Skip to keep this plan.'
      : name === 'review' && currentPlan === 'saved'
        ? 'Review the saved burn or choose Clear all burns to replan.'
        : hint
          ? explanation(hint, copy)
          : (copy?.[1] ?? '')
    const moved = box.parentElement !== host
    if (moved) {
      if (host === hud) header.after(box)
      else host.append(box)
    }
    if (
      !moved &&
      stage === name &&
      plan === currentPlan &&
      adjustment === hint?.adjustment &&
      binding === currentKey &&
      before === (values?.before ?? 0) &&
      predicted === (values?.predicted ?? 0) &&
      actual === (values?.actual ?? 0)
    ) {
      // A new tip or pointer must not cancel a held Skip or move keyboard focus.
      if (short !== !!tip) briefing(tipName, hint, headline, note, !!tip)
      else {
        const adapted = adaptAutopilotPath(note)
        if (note !== lastExplanation || reason.textContent !== adapted) {
          lastExplanation = note
          reason.textContent = adapted
        }
      }
      if (coarse !== pointer?.matches) instruct(hint)
      return
    }
    // A held press belongs only to the step and forecast the pilot saw.
    cancelPresses()
    changes++
    binding = currentKey
    stage = name
    plan = currentPlan
    adjustment = hint?.adjustment
    before = values?.before ?? 0
    predicted = values?.predicted ?? 0
    actual = values?.actual ?? 0
    box.dataset.stage = offer ? 'offer' : stage
    box.toggleAttribute('data-resumable', currentPlan === 'saved')
    // Reserve the same space for Abort during the lesson and a pilot's own burn.
    box.toggleAttribute('data-guidance', name === 'busy' || action === 'abortBurn')
    const replay = value === 'replay'
    brief.hidden = replay
    briefing(tipName, hint, headline, note, !!tip)
    instruct(hint)
    reading.textContent =
      values && host !== hud && ['compare', 'consent', 'done'].includes(name)
        ? apsides(values, host.closest('dialog')?.querySelector('.altitudeDetail'))
        : ''
    const review = plan === 'saved'
    const inspect = plan === 'custom'
    openOrbit = host === hud && (review || inspect || value === 'sampled' || action === 'orbit')
    startEdge = review ? 'review' : (!hint && !inspect) || name === 'retry' ? 'replay' : undefined
    let label = ''
    if (review) label = 'Review saved burn'
    else if (openOrbit) label = inspect ? 'Inspect plan' : 'Open Orbit'
    else if (name === 'retry') label = 'Try again'
    else if (replay) label = 'Replay lesson'
    else if (offer && !inspect)
      label = value === 'offer' || value === 'guiding' ? 'Start lesson' : 'Resume lesson'
    start.hidden = !label
    start.textContent = label
    start.ariaDescription = value === 'retarget' ? offers.retarget[1] : null
    start.ariaHasPopup = openOrbit ? 'dialog' : null
    const armed = action === 'abortBurn' || plan === 'guiding'
    skip.hidden = replay
    skip.textContent = armed ? 'Hide tips' : name === 'done' ? 'Finish' : 'Skip'
    skip.ariaLabel = armed ? 'Hide tips' : name === 'done' ? 'Finish lesson' : 'Skip lesson'
    skip.ariaDescription =
      action === 'abortBurn'
        ? 'Guidance continues. Use Abort burn to stop it.'
        : armed
          ? 'Guidance continues when you hide these tips.'
          : 'Fly freely. You can replay the lesson later.'
    compare.hidden = name !== 'compare'
    moon.hidden = name !== 'done'
    const selector = adjustment
      ? `input[name="${adjustment.field}"]`
      : manual
        ? '.clearPlan'
        : hint && fields[hint.stage]
    destination?.removeAttribute('data-lesson-field')
    destination = selector
      ? (host.closest('dialog')?.querySelector<HTMLElement>(selector) ?? null)
      : null
    fill.hidden = !adjustment || !destination
    if (adjustment && destination) {
      destination.setAttribute('data-lesson-field', '')
      fill.textContent = 'Use ' + adjustment.value + (adjustment.field === 'time' ? ' s' : ' m/s')
      fill.ariaDescription = adjustment.title + ' in the draft only.'
      if (name !== 'correct') destination.scrollIntoView({ block: 'nearest' })
    }
    find.hidden = !destination
  }
  function update(edge?: LessonEdge) {
    if (!host) return
    const state = editor()
    if (edge === 'compared') {
      // The preview can be replaced between a press and release.
      const current = observe(state)
      if (
        !state.canExecute ||
        !current ||
        typeof current === 'string' ||
        current.stage !== 'compare' ||
        current.values.before !== before ||
        current.values.predicted !== predicted
      )
        return render(current)
    }
    render(observe(state, edge))
    // Release the burn picker before the editor resizes. As long as it
    // owns focus the planner keeps it in view, hiding Execute on phones.
    if (edge === 'compared' && stage === 'consent') {
      brief.focus({ preventScroll: true })
      destination?.scrollIntoView({ block: 'center' })
    }
  }
  function send(button: HTMLButtonElement, edge?: LessonEdge, after?: () => void) {
    // A tap's compatibility click can follow a held mouse axis in WebKit.
    return flightPress(
      button,
      lifetime.signal,
      () => !!host && !button.hidden && box.isConnected && !box.closest('[hidden]'),
      () => {
        const focused = document.activeElement === button
        const leaveChart = button === skip && stage === 'done' && host !== hud
        // Pause and request a fresh forecast before admitting the existing
        // node. This path never dispatches a burn edit or an execution.
        if (button === start && openOrbit) open('orbit')
        update(button === start ? startEdge : edge)
        if (leaveChart) return open('flight')
        if (after) return after()
        if (focused) {
          if (host === hud) focusFlight()
          else if (box.isConnected && !brief.hidden) brief.focus({ preventScroll: true })
          else host?.querySelector('button')?.focus({ preventScroll: true })
        }
      },
    )
  }
  const cancelCompare = send(compare, 'compared')
  const cancelStart = send(start)
  const cancelSkip = send(skip, 'dismiss')
  const cancelMoon = send(moon, 'dismiss', () => open('autopilot'))
  function cancelPresses() {
    cancelCompare()
    cancelStart()
    cancelSkip()
    cancelMoon()
  }
  return {
    refresh: () => update(),
    instructing: () => host === hud && stage !== '' && stage !== 'replay',
    explainsBurn: () => host === hud && (stage === 'countdown' || stage === 'frozen'),
    display(bindings: Bindings, parent?: HTMLElement) {
      keys = bindings
      host = parent
      if (host) update()
      else render(null)
    },
    stats: () => ({ lesson: stage, lessonChanges: changes }),
    dispose() {
      lifetime.abort()
      host = undefined
      box.remove()
    },
  }
}
