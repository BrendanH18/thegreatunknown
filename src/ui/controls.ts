import type { Binding, Bindings, Controls, Dispatch } from '../core/contracts'
import { key } from './readings'

const axes: [keyof Controls, string, Binding, string, number][] = [
  ['pitch', 'Pitch ↑', 'pitchUp', 'W', 1],
  ['yaw', 'Yaw ←', 'yawLeft', 'A', 1],
  ['roll', 'Roll ↶', 'rollLeft', 'Q', 1],
  ['lift', 'Lift ↑', 'liftUp', 'I', 1],
  ['strafe', 'Slide ←', 'strafeLeft', 'J', -1],
  ['surge', 'Fwd', 'forward', 'U', 1],
  ['throttle', 'Thrust', 'thrust', 'Space', 1],
  ['pitch', 'Pitch ↓', 'pitchDown', 'S', -1],
  ['yaw', 'Yaw →', 'yawRight', 'D', -1],
  ['roll', 'Roll ↷', 'rollRight', 'E', -1],
  ['lift', 'Lift ↓', 'liftDown', 'K', -1],
  ['strafe', 'Slide →', 'strafeRight', 'L', 1],
  ['surge', 'Back', 'backward', 'O', -1],
  ['throttle', 'Cut', 'cut', 'X', 0],
]

export function controls(container: HTMLElement, dispatch: Dispatch, signal: AbortSignal) {
  // Each contact owns exactly one command. Opposing contacts cancel.
  const held = new Map<number, number>()
  const buttons = axes.map(([axis, label, , , value], index) => {
    const button = document.createElement('button')
    button.append(label, document.createElement('kbd'))
    container.append(button)
    function send() {
      let sum = 0
      for (const i of held.values()) if (axes[i]![0] === axis) sum += axes[i]![4]
      dispatch({ type: 'control', axis, value: Math.sign(sum) })
    }
    function start(id: number) {
      if (!value) {
        // Cut takes over from the autopilot. A released button sends 0 too.
        dispatch({ type: 'disengage' })
        for (const [contact, i] of held) if (axes[i]![0] === axis) stop(contact)
      } else {
        held.set(id, index)
        button.classList.add('held')
      }
      send()
    }
    button.oncontextmenu = (e) => e.preventDefault()
    button.onpointerdown = (e) => {
      if (e.button !== 0) return
      button.setPointerCapture(e.pointerId)
      start(e.pointerId)
    }
    button.onlostpointercapture =
      button.onpointercancel =
      button.onpointerup =
        (e) => stop(e.pointerId)
    button.onkeydown = (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start(-1)
    }
    button.onkeyup = (e) => {
      if (e.key === ' ' || e.key === 'Enter') stop(-1)
    }
    button.onblur = () => stop(-1)
    return { button, send }
  })
  function stop(id: number) {
    const index = held.get(id)
    if (index === undefined) return
    held.delete(id)
    const { button, send } = buttons[index]!
    if (![...held.values()].includes(index)) button.classList.remove('held')
    send()
  }
  function clear() {
    if (!held.size) return
    const active = new Set(held.values())
    for (const [id, index] of held) {
      const { button } = buttons[index]!
      if (id >= 0 && button.hasPointerCapture(id)) button.releasePointerCapture(id)
    }
    held.clear()
    for (const index of active) {
      const { button, send } = buttons[index]!
      button.classList.remove('held')
      send()
    }
  }
  window.addEventListener('blur', clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })
  return {
    clear,
    update(bindings: Bindings, paused: boolean) {
      buttons.forEach(({ button }, i) => {
        const [, , action, fallback] = axes[i]!
        const label = key(bindings, action, fallback)
        const cap = button.lastElementChild!
        if (cap.textContent !== label) cap.textContent = label
        if (button.disabled !== paused) button.disabled = paused
      })
    },
  }
}
