import type { DockInput, Settings } from '../core/contracts'
import { axis, createPads } from '../core/input-pads'
import { clamp, contacts, guardFocus, holdable, modal, movementKeys } from './movementKeys'

const jets = [
  ['pitchUp', 'In'],
  ['pitchDown', 'Out'],
  ['yawLeft', 'Left'],
  ['yawRight', 'Right'],
  ['rollLeft', 'Down'],
  ['rollRight', 'Up'],
] as const

export function portInput(
  deck: HTMLElement,
  pad: HTMLElement,
  brake: HTMLButtonElement,
  move: (input: DockInput) => void,
  focus: () => void,
  pause: () => void,
  signal: AbortSignal,
  settings?: Settings,
) {
  const pads = createPads()
  const { held, down, release } = contacts(apply)
  const focused = guardFocus(signal, clear, release, pads.changed)
  const capture = { signal, capture: true }
  let manual = false
  let polling = false
  let tap: number | undefined
  let forward = 0,
    right = 0,
    up = 0
  let previous: DockInput = { forward: 0, right: 0, up: 0 }

  function available() {
    const target = document.activeElement
    return (
      focused() &&
      !signal.aborted &&
      !document.hidden &&
      (target === document.body ||
        target === document.documentElement ||
        target?.id === 'space' ||
        deck.contains(target)) &&
      !deck.closest('[hidden], [inert]') &&
      !document.querySelector(modal)
    )
  }
  function apply() {
    const z = clamp(forward + down('pitchUp') - down('pitchDown'))
    const x = clamp(right + down('yawRight') - down('yawLeft'))
    const y = clamp(up + down('rollRight') - down('rollLeft'))
    if (previous.forward === z && previous.right === x && previous.up === y) return
    if (
      Math.sign(previous.forward) !== Math.sign(z) ||
      Math.sign(previous.right) !== Math.sign(x) ||
      Math.sign(previous.up) !== Math.sign(y)
    ) {
      const on = [z > 0, z < 0, x < 0, x > 0, y < 0, y > 0]
      buttons.forEach((button, i) => button.classList.toggle('held', on[i]))
    }
    previous = { forward: z, right: x, up: y }
    move(previous)
  }
  function clear() {
    window.clearTimeout(tap)
    held.clear()
    forward = right = up = 0
    pads.reset()
    apply()
  }
  const buttons = jets.map(([code, label]) => {
    const button = document.createElement('button')
    button.ariaLabel = 'Move ' + label.toLowerCase()
    button.append(label, document.createElement('kbd'))
    button.onpointerdown = (e) => {
      if (e.button || !manual || signal.aborted) return
      focus()
      if (!available()) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      held.set(e.pointerId, code)
      apply()
    }
    holdable(button, release, (key) => {
      if (!(manual && available())) return
      held.set(key, code)
      apply()
    })
    // Assistive switches can send a click without a release. Bound the pulse.
    button.onclick = (e) => {
      if (e.detail || !manual || !available()) return
      window.clearTimeout(tap)
      held.set('tap', code)
      tap = window.setTimeout(() => release('tap'), 100)
      apply()
    }
    pad.append(button)
    return button
  })

  const keys = movementKeys(jets, buttons, settings)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!manual || e.isComposing || e.defaultPrevented) return
      if (e.altKey || e.ctrlKey || e.metaKey) return clear()
      const action = keys.commands.get(e.code)
      if (!action || !available()) return
      if ((e.key === ' ' || e.key === 'Enter') && deck.contains(document.activeElement)) return
      e.preventDefault()
      if (e.repeat) return
      if (deck.contains(document.activeElement)) focus()
      held.set(e.code, action)
      apply()
    },
    capture,
  )
  document.addEventListener(
    'focusin',
    () => {
      if (!deck.hidden && !available()) clear()
    },
    capture,
  )

  // D-pad navigation uses the same native buttons as Tab. Movement has
  // dedicated stick and shoulder controls. Never default A to spending fuel.
  function navigate(pressed: number) {
    if (pressed & 2 && !brake.closest('[hidden]')) return brake.click()
    if (!(pressed & (1 | (1 << 12) | (1 << 13)))) return
    const list = [...deck.querySelectorAll<HTMLButtonElement>('button:enabled')].filter(
      (b) => !pad.contains(b) && !b.closest('[hidden]'),
    )
    const index = list.findIndex((b) => b === document.activeElement)
    if (pressed & 1 && index >= 0) return list[index]!.click()
    const next =
      pressed & (1 << 12) ? (index <= 0 ? list.length - 1 : index - 1) : (index + 1) % list.length
    list[next]?.focus()
    list[next]?.scrollIntoView({ block: 'nearest' })
  }
  function poll() {
    keys.refresh()
    if (polling) return
    polling = true
    try {
      const gamepad = pads.poll()
      if (!held.size && !pads.stats.armed && !forward && !right && !up) return
      if (!available()) return clear()
      const { pressed } = pads.state
      if (pressed & (1 << 9)) {
        clear()
        focus()
        return pause()
      }
      if (pressed) navigate(pressed)
      // An action can synchronously change the mode, hide the deck or
      // require neutral before accepting another controller sample.
      if (!manual || (pads.state.index < 0 && !(forward || right || up))) return
      forward = gamepad
        ? Number(gamepad.buttons[5]!.pressed) - Number(gamepad.buttons[4]!.pressed)
        : 0
      right = gamepad ? axis(gamepad.axes[0]) : 0
      up = gamepad ? -axis(gamepad.axes[1]) : 0
      apply()
    } finally {
      polling = false
    }
  }
  return {
    get connected() {
      return pads.stats.armed
    },
    poll,
    clear,
    enable(active: boolean) {
      if (active === manual) return
      manual = active
      clear()
    },
    stats: () => ({ contacts: held.size, pad: pads.stats.padStatus }),
  }
}
