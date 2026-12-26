import type { Binding, Bindings } from '../core/contracts'
import type { createTutorial, LessonSignals } from '../game/tutorial'
import { focusFlight } from './menus'
import { key } from './readings'
import { flightPress } from './touch'

export type LessonEditor = Readonly<Pick<LessonSignals, 'draft' | 'canExecute'>>
export type LessonEdge = 'compared' | 'replay' | 'dismiss'
type Hint = NonNullable<ReturnType<ReturnType<typeof createTutorial>['observe']>>
export type LessonDisplay = Hint | 'offer' | 'replay' | null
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
  consent: '.execute',
  review: '.clearPlan',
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
const invitation = 'Scan Earth and try a short burn, or fly on your own.'

// Use the coast to explain why the altitude gauge barely moves at ignition.
// Keep live announcements to two cues during the minute before the burn.
function explanation(hint: Hint | null) {
  if (hint?.stage === 'countdown') {
    if (hint.values.seconds <= 10) return 'Watch your speed at zero. Steer to cancel.'
    if (hint.values.seconds <= 40) return 'The burn lifts the far side first. Steer to cancel.'
  }
  return hint?.reason ?? invitation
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
      return touch ? 'Tap Maps → Orbit' : 'Maps → Orbit · ' + key(bindings, 'orbit', 'M')
    case 'abortBurn':
      if (touch) return hint.stage === 'frozen' ? 'Abort burn · Resume' : 'Abort burn · Pause'
      return (
        'Abort burn · ' +
        (hint.stage === 'frozen' ? 'Resume' : 'Pause') +
        ' · ' +
        key(bindings, 'pause', 'Escape')
      )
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

export function apsides({ radius, before, predicted, actual }: Hint['values']) {
  if (!(predicted > before && before > 0)) return ''
  // Match the 400 km opening altitude. The full chart still uses radii.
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
  finish: (destination: 'flight' | 'autopilot') => void,
) {
  const lifetime = new AbortController()
  const pointer = globalThis.matchMedia?.('(pointer: coarse)')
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
    if (destination.matches('.clearPlan, .pick button')) {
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
  let lastExplanation = ''
  let host: HTMLElement | undefined
  let keys: Bindings = {}
  let binding: string | undefined
  let before = 0,
    predicted = 0,
    actual = 0
  let changes = 0
  let coarse: boolean | undefined
  function instruct(hint: Hint | null) {
    coarse = pointer?.matches
    cue.textContent = hint
      ? host !== hud && hint.action === 'abortBurn'
        ? 'Return to flight → Abort burn'
        : control(hint, keys, coarse)
      : ''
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
    const name = hint?.stage ?? String(value)
    const action = hint?.action
    const shortcut = action && shortcuts[action]
    const currentKey = shortcut && keys[shortcut]
    const values = hint?.values
    const note = explanation(hint)
    const moved = box.parentElement !== host
    if (moved) {
      if (host === hud) header.after(box)
      else host.append(box)
    }
    if (
      !moved &&
      stage === name &&
      adjustment === hint?.adjustment &&
      binding === currentKey &&
      before === (values?.before ?? 0) &&
      predicted === (values?.predicted ?? 0) &&
      actual === (values?.actual ?? 0)
    ) {
      // A new tip or pointer must not cancel a held Skip or move keyboard focus.
      if (coarse !== pointer?.matches) instruct(hint)
      if (note !== lastExplanation) reason.textContent = lastExplanation = note
      return
    }
    // A held press belongs only to the step and forecast the pilot saw.
    cancelPresses()
    changes++
    binding = currentKey
    stage = name
    adjustment = hint?.adjustment
    before = values?.before ?? 0
    predicted = values?.predicted ?? 0
    actual = values?.actual ?? 0
    box.dataset.stage = stage
    // Reserve the same space for Abort during the lesson and a pilot's own burn.
    box.toggleAttribute('data-guidance', name === 'busy' || action === 'abortBurn')
    const replay = value === 'replay'
    brief.hidden = replay
    const part = hint && phase[hint.stage]
    progress.textContent = part ? part + '/3 · ' + phases[part] + ' ' : ''
    title.textContent = hint?.title ?? 'Welcome to orbit'
    reason.textContent = lastExplanation = note
    if (hint?.stage === 'compare') {
      const gain = km(predicted - before)
      reason.textContent = `${hint.reason} This burn would raise it by ${gain} km.`
    } else if (name === 'check') {
      title.textContent = `Far side raised by ${km(actual - before)} km`
    } else if (name === 'done') {
      title.textContent = 'Lesson complete'
      const result =
        actual > before
          ? `You raised the far side of your orbit by ${km(actual - before)} km. `
          : 'Compare your new orbit with the preview. '
      reason.textContent =
        result +
        (host === hud
          ? 'Review the transfer in Autopilot, then choose Engage to depart.'
          : 'Finish to fly freely or preview a Moon trip in Autopilot.')
    }
    instruct(hint)
    reading.textContent =
      values && host !== hud && ['compare', 'consent', 'done'].includes(name) ? apsides(values) : ''
    start.hidden = !!hint && name !== 'retry'
    start.textContent = name === 'retry' ? 'Try again' : replay ? 'Replay lesson' : 'Start lesson'
    skip.hidden = replay
    skip.textContent = name === 'done' ? 'Finish' : 'Skip'
    skip.ariaLabel = name === 'done' ? 'Finish lesson' : 'Skip lesson'
    skip.ariaDescription = 'Fly freely. You can replay the lesson later.'
    compare.hidden = name !== 'compare'
    moon.hidden = name !== 'done'
    const selector = adjustment ? `input[name="${adjustment.field}"]` : hint && fields[hint.stage]
    destination?.removeAttribute('data-lesson-field')
    destination = selector
      ? (host.closest('dialog')?.querySelector<HTMLElement>(selector) ?? null)
      : null
    fill.hidden = !adjustment || !destination
    if (adjustment && destination) {
      destination.setAttribute('data-lesson-field', '')
      fill.textContent = 'Use ' + adjustment.value + (adjustment.field === 'time' ? ' s' : ' m/s')
      fill.ariaDescription = adjustment.title + ' in the draft only.'
      if (name === 'edit') destination.scrollIntoView({ block: 'nearest' })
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
  function send(button: HTMLButtonElement, edge: LessonEdge, after?: () => void) {
    // A tap's compatibility click can follow a held mouse axis in WebKit.
    return flightPress(
      button,
      lifetime.signal,
      () => !!host && !button.hidden && box.isConnected && !box.closest('[hidden]'),
      () => {
        const focused = document.activeElement === button
        const leaveChart = button === skip && stage === 'done' && host !== hud
        update(edge)
        if (leaveChart) return finish('flight')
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
  const cancelStart = send(start, 'replay')
  const cancelSkip = send(skip, 'dismiss')
  const cancelMoon = send(moon, 'dismiss', () => finish('autopilot'))
  function cancelPresses() {
    cancelCompare()
    cancelStart()
    cancelSkip()
    cancelMoon()
  }
  return {
    refresh: () => update(),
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
