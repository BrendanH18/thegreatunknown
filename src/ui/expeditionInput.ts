import type { ExcursionCommand, ExcursionDisplay, Settings, WalkInput } from '../core/contracts'
import { axis, createPads } from '../core/input-pads'
import { focusFlight } from './menus'
import { clamp, contacts, guardFocus, holdable, modal, movementKeys } from './movementKeys'

const directions = [
  ['rollLeft', 'Strafe left', 'M4 5v14M21 12H8m6-6-6 6 6 6'],
  ['pitchUp', 'Walk forward', 'M12 21V3m-7 7 7-7 7 7'],
  ['rollRight', 'Strafe right', 'M20 5v14M3 12h13m-6-6 6 6-6 6'],
  ['yawLeft', 'Turn left', 'M19 19v-5a7 7 0 0 0-7-7H4m5-5L4 7l5 5'],
  ['pitchDown', 'Walk backward', 'M12 3v18m-7-7 7 7 7-7'],
  ['yawRight', 'Turn right', 'M5 19v-5a7 7 0 0 1 7-7h8m-5-5 5 5-5 5'],
] as const
/** The shortest step a tap or an assistive switch can ask for, in ms. */
const shortest = 150
const rest: WalkInput = { forward: 0, turn: 0, strafe: 0, brisk: false }

export function expeditionInput(
  deck: HTMLElement,
  pad: HTMLElement,
  send: (command: ExcursionCommand) => void,
  signal: AbortSignal,
  settings?: Settings,
) {
  const pads = createPads()
  const capture = { signal, capture: true }
  const { held, down, release } = contacts(apply)
  const focused = guardFocus(signal, clear, release, pads.changed)
  const brisk = pad.querySelector('button')!
  let fast = false
  let enabled = false
  let polling = false
  let previous = rest
  let ahead = 0,
    right = 0,
    turn = 0,
    trigger = false

  function owns(element: Element | null) {
    return (
      element === document.body ||
      element === document.documentElement ||
      element?.id === 'space' ||
      (deck.contains(element) && element instanceof HTMLButtonElement)
    )
  }
  function available() {
    return (
      enabled &&
      focused() &&
      !document.hidden &&
      !signal.aborted &&
      !pad.closest('[hidden], [inert]') &&
      !document.querySelector(modal)
    )
  }
  function apply() {
    const forward = clamp(ahead + down('pitchUp') - down('pitchDown'))
    const strafe = clamp(right + down('rollRight') - down('rollLeft'))
    const yaw = clamp(turn + down('yawRight') - down('yawLeft'))
    const quick = fast || trigger || !!down('ShiftLeft') || !!down('ShiftRight')
    if (
      previous.forward === forward &&
      previous.strafe === strafe &&
      previous.turn === yaw &&
      previous.brisk === quick
    )
      return
    if (previous.brisk !== quick) brisk.ariaPressed = String(quick)
    if (
      Math.sign(previous.strafe) !== Math.sign(strafe) ||
      Math.sign(previous.forward) !== Math.sign(forward) ||
      Math.sign(previous.turn) !== Math.sign(yaw)
    ) {
      const lit = [strafe < 0, forward > 0, strafe > 0, yaw < 0, forward < 0, yaw > 0]
      buttons.forEach((button, i) => button.classList.toggle('held', lit[i]))
    }
    const command = { type: 'walk', forward, strafe, turn: yaw, brisk: quick } as const
    previous = command
    send(command)
  }
  function clear() {
    held.clear()
    fast = trigger = false
    ahead = right = turn = 0
    pads.reset()
    apply()
  }
  const buttons = directions.map(([code, label, path]) => {
    const button = document.createElement('button')
    button.ariaLabel = label
    // A step is one more contact. Another tap restarts it, never adds to it.
    const tap = 'tap ' + code
    let timer: number | undefined
    let pressed = 0
    function step(length: number) {
      window.clearTimeout(timer)
      held.set(tap, code)
      timer = window.setTimeout(release, length, tap)
    }
    button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg><kbd></kbd>`
    button.onpointerdown = (e) => {
      if (e.button !== 0 || !available()) return
      e.preventDefault()
      focusFlight()
      button.setPointerCapture(e.pointerId)
      pressed = performance.now()
      held.set(e.pointerId, code)
      apply()
    }
    holdable(button, release, (key) => {
      if (!available()) return
      held.set(key, code)
      apply()
    })
    // A quick tap can fall between two ticks of the walk. Let it finish the
    // shortest step. A longer hold ends with the finger.
    button.onpointerup = (e) => {
      const left = pressed + shortest - performance.now()
      if (left > 0 && held.has(e.pointerId)) step(left)
      release(e.pointerId)
    }
    // Switch controls and screen readers may activate a button with no
    // press/release pair. Give that single click a short, bounded step.
    button.onclick = (e) => {
      if (e.detail || !available()) return
      step(shortest)
      apply()
    }
    pad.insertBefore(button, brisk)
    return button
  })
  const keys = movementKeys(directions, buttons, settings)
  brisk.onclick = () => {
    if (!available()) return
    fast = !fast
    apply()
  }

  // The flight input listens on window in the bubble phase. Claim only
  // walking keys, leaving Pause, menus and native select editing alone.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!enabled || e.isComposing || e.defaultPrevented) return
      if (e.ctrlKey || e.metaKey || e.altKey) return clear()
      const action = e.key === 'Shift' ? e.code : keys.commands.get(e.code)
      if (!action || !owns(document.activeElement) || !available()) return
      if ((e.key === ' ' || e.key === 'Enter') && deck.contains(document.activeElement)) return
      e.preventDefault()
      if (e.repeat) return
      // Walking again returns control to the canvas. Otherwise the button
      // restored by a closed dialog would swallow the next Pause shortcut.
      if (e.key !== 'Shift' && deck.contains(document.activeElement)) focusFlight()
      held.set(e.code, action)
      apply()
    },
    capture,
  )
  document.addEventListener(
    'focusin',
    () => {
      if (enabled && (!owns(document.activeElement) || !available())) clear()
    },
    capture,
  )

  // The host presents synchronously after a command. Read a gamepad only
  // once per outer presentation, even when the command changes the deck.
  function poll(walk: ExcursionDisplay) {
    keys.refresh()
    enabled = true
    if (polling) return
    polling = true
    try {
      const gamepad = pads.poll()
      // A neutral presentation with no controller or held keys needs no
      // DOM queries, input reconstruction or style changes.
      if (!held.size && !fast && !pads.stats.armed && !ahead && !right && !turn && !trigger) return
      if (!owns(document.activeElement) || !available()) return clear()
      if (!gamepad && !ahead && !right && !turn && !trigger) return
      const { pressed, throttle } = pads.state
      ahead = gamepad ? -axis(gamepad.axes[1]) : 0
      right = gamepad ? axis(gamepad.axes[0]) : 0
      turn = gamepad ? axis(gamepad.axes[2]) : 0
      trigger = throttle > 0.25
      apply()
      if (pressed & ((1 << 4) | (1 << 5))) {
        const count = walk.sites.length + 1
        const step = pressed & (1 << 5) ? 1 : -1
        send({ type: 'guide', index: ((walk.selected + 1 + step + count) % count) - 1 })
      } else if (pressed & (1 << 12)) send({ type: 'face' })
      else if (pressed & (1 << 13)) {
        if (walk.canSample) send({ type: 'sample' })
        else if (walk.canBoard) send({ type: 'board' })
      }
    } finally {
      polling = false
    }
  }
  return {
    poll,
    clear,
    stop() {
      enabled = false
      clear()
    },
    stats: () => ({ contacts: held.size, pad: pads.stats.padStatus }),
  }
}
