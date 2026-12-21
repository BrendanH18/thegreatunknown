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
  edit: '[name=prograde]',
  correct: '[name=time]',
  add: '.apply',
  consent: '.execute',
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
const moonCourse =
  'Review a Moon transfer in Autopilot. For advanced manual burns, save first. Start a fresh Sol flight with the stock engine and a full tank. Select Moon, then Orbit → Moon course.'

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

export function apsides({ before, predicted, actual }: Hint['values']) {
  if (!(predicted > before && before > 0)) return ''
  const km = (m: number) => (m / 1000).toFixed(2)
  const result =
    actual > 0
      ? ' · Measured ' + km(actual) + ' (' + (actual - predicted).toFixed(2) + ' m vs preview)'
      : ''
  return 'Ap (km from centre) · Before ' + km(before) + ' · Preview ' + km(predicted) + result
}

export function lessonView(
  hud: HTMLElement,
  observe: LessonAdapter,
  editor: () => LessonEditor,
  moonTransfer: () => void,
) {
  const lifetime = new AbortController()
  const pointer = globalThis.matchMedia?.('(pointer: coarse)')
  const box = document.createElement('div')
  box.className = 'lesson'
  box.setAttribute('role', 'group')
  box.ariaLabel = 'First flight lesson'
  box.innerHTML = `<div class="brief" role="status" aria-atomic="true" tabindex="-1"><small></small><b></b><em></em><span></span><div></div></div>
  <button class="lessonStart"></button><button class="lessonFind">Show control</button><button class="lessonCompare">I compared Ap</button><button class="lessonMoon" aria-haspopup="dialog">Fly to the Moon</button><button class="lessonSkip" aria-label="Skip lesson">Skip</button>`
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
  let destination: HTMLElement | null = null
  find.onclick = () => {
    if (find.hidden || !destination?.isConnected) return
    destination.scrollIntoView({ block: 'center' })
    // Locate Execute without leaving a second Enter able to arm thrust.
    // The model note immediately precedes it in tab order.
    if (destination.matches('.execute')) {
      const note = destination.previousElementSibling as HTMLElement
      note.tabIndex = -1
      note.focus({ preventScroll: true })
    } else destination.focus({ preventScroll: true })
  }
  const compare = box.querySelector<HTMLButtonElement>('.lessonCompare')!
  const header = hud.querySelector('header')!
  let stage = ''
  let host: HTMLElement | undefined
  let keys: Bindings = {}
  let binding: string | undefined
  let before = 0,
    predicted = 0,
    actual = 0
  let changes = 0
  function render(value: LessonDisplay) {
    if (!host || !value) {
      if (stage) cancelPresses()
      destination = null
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
    const moved = box.parentElement !== host
    if (moved) {
      if (host === hud) header.after(box)
      else host.append(box)
    }
    if (
      !moved &&
      stage === name &&
      binding === currentKey &&
      before === (values?.before ?? 0) &&
      predicted === (values?.predicted ?? 0) &&
      actual === (values?.actual ?? 0)
    )
      return
    // A held press belongs only to the step and forecast the pilot saw.
    cancelPresses()
    changes++
    binding = currentKey
    stage = name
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
    reason.textContent = hint?.reason ?? invitation
    if (name === 'consent') {
      reason.textContent =
        'Arming resumes flight. This burn uses fuel and changes your orbit. The manual Moon course needs a fresh flight. Return to decline.'
    } else if (name === 'done') {
      title.textContent = 'Lesson complete'
      const result =
        actual > before
          ? 'You raised the far side of your orbit by ' +
            ((actual - before) / 1000).toFixed(2) +
            ' km. '
          : 'Compare your new orbit with the preview. '
      reason.textContent =
        result +
        (host === hud
          ? 'Review the transfer in Autopilot, then choose Engage to depart.'
          : moonCourse)
    }
    cue.textContent = hint
      ? host !== hud && action === 'abortBurn'
        ? 'Return to flight → Abort burn'
        : control(hint, keys, pointer?.matches)
      : ''
    reading.textContent =
      values && ['compare', 'consent', 'check', 'done'].includes(name) ? apsides(values) : ''
    start.hidden = !!hint
    start.textContent = replay ? 'Replay lesson' : 'Start lesson'
    skip.hidden = replay
    skip.textContent = name === 'done' ? 'Finish' : 'Skip'
    skip.ariaLabel = name === 'done' ? 'Finish lesson' : 'Skip lesson'
    skip.ariaDescription = 'Fly freely. You can replay the lesson later.'
    compare.hidden = name !== 'compare'
    moon.hidden = name !== 'done'
    const selector = hint && fields[hint.stage]
    destination = selector
      ? (host.closest('dialog')?.querySelector<HTMLElement>(selector) ?? null)
      : null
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
  }
  function send(button: HTMLButtonElement, edge: LessonEdge, after?: () => void) {
    // A tap's compatibility click can follow a held mouse axis in WebKit.
    return flightPress(
      button,
      lifetime.signal,
      () => !!host && !button.hidden && box.isConnected && !box.closest('[hidden]'),
      () => {
        const focused = document.activeElement === button
        update(edge)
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
  const cancelMoon = send(moon, 'dismiss', moonTransfer)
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
