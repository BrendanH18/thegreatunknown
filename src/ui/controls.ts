import type { Binding, Bindings, Controls, Dispatch } from '../core/contracts'
import { focusFlight } from './menus'
import { disable, key } from './readings'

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

const contacts: Partial<Record<string, number>> = { ' ': -1, Enter: -2 }
/** The shortest burn a tap or an assistive switch can ask for, in ms. */
const shortest = 100

function shortcut(button: HTMLButtonElement, label: string) {
  const cap = button.lastElementChild!
  if (cap.textContent !== label) {
    cap.textContent = label
    button.ariaKeyShortcuts = label
  }
}

// Let narrow touch targets put the direction on its own line.
function caption(label: string) {
  const [name, direction] = label.split(' ')
  if (!direction) return label
  const text = document.createElement('span')
  const arrow = document.createElement('b')
  arrow.textContent = direction
  text.append(name + ' ', arrow)
  return text
}

export function controls(container: HTMLElement, dispatch: Dispatch, signal: AbortSignal) {
  // Each contact owns exactly one command. Opposing contacts cancel.
  const held = new Map<number, number>()
  let low = false
  let hint = 0
  function advise(hold: boolean) {
    const { button } = buttons.find(({ button }) => button.value === 'thrust')!
    button.firstChild!.replaceWith(hold ? 'Hold to thrust' : 'Thrust')
    // The advice takes two lines. The key gives up its place meanwhile.
    ;(button.lastElementChild as HTMLElement).hidden = hold
  }
  const buttons = axes.map(([axis, label, action, , value], index) => {
    const button = document.createElement('button')
    button.value = action
    // A pulse is one more contact. Another tap restarts it, never adds to it.
    const tap = -3 - index
    let pulse = 0
    let pressed = 0
    function release(after: number) {
      clearTimeout(pulse)
      pulse = window.setTimeout(stop, after, tap)
    }
    button.append(caption(label), document.createElement('kbd'))
    container.append(button)
    function send() {
      let sum = 0
      for (const i of held.values()) if (axes[i]![0] === axis) sum += axes[i]![4]
      dispatch({ type: 'control', axis, value: Math.sign(sum) })
    }
    function start(id: number) {
      if (!value) {
        // Cut takes over from any computer. A released button sends 0 too.
        dispatch({ type: 'abortBurn' })
        cut()
      } else {
        held.set(id, index)
        button.classList.add('held')
      }
      send()
    }
    button.oncontextmenu = (e) => e.preventDefault()
    // A press must not take focus from the flight. That would release every
    // held key and stop the pad, along with the keys that cut the engine.
    button.onmousedown = (e) => e.preventDefault()
    button.onpointerdown = (e) => {
      if (e.button !== 0) return
      // Bring keys back from another control, unless one is holding a jet.
      if (!held.has(-1) && !held.has(-2)) focusFlight()
      button.setPointerCapture(e.pointerId)
      pressed = performance.now()
      start(e.pointerId)
    }
    button.onlostpointercapture = button.onpointercancel = (e) => stop(e.pointerId)
    button.onpointerup = (e) => {
      // A quick tap can fall between two ticks of the flight. Let it finish
      // the shortest burn. A longer hold ends with the finger. Close to the
      // ground a kick upward can come back down faster than the gear takes,
      // so say how to burn instead.
      const rest = pressed + shortest - performance.now()
      if (rest > 0 && held.has(e.pointerId)) {
        if (!low) {
          held.delete(e.pointerId)
          held.set(tap, index)
          return release(rest)
        }
        if (axis === 'throttle') {
          clearTimeout(hint)
          advise(true)
          hint = window.setTimeout(advise, 2500, false)
        }
      }
      stop(e.pointerId)
    }
    button.onkeydown = button.onkeyup = (e) => {
      const id = contacts[e.key]
      if (!id) return
      e.preventDefault()
      if (e.type === 'keyup') stop(id)
      else if (!e.repeat) start(id)
    }
    button.onblur = () => {
      stop(-1)
      stop(-2)
    }
    // Assistive switches can send a click without a release. Bound the pulse.
    button.onclick = (e) => {
      if (e.detail) {
        // The HUD would blur a jet that the keyboard is still holding.
        e.stopPropagation()
        return
      }
      stop(tap)
      start(tap)
      release(shortest)
    }
    return { button, send }
  })
  // These select a persistent attitude mode, unlike the momentary jets.
  const damp = document.createElement('button')
  damp.value = 'holdDamp'
  damp.append('Stop rotation', document.createElement('kbd'))
  damp.ariaLabel = 'Stop rotation (Damp)'
  const holds = document.createElement('button')
  holds.value = 'holds'
  holds.textContent = 'Holds'
  holds.ariaLabel = 'Heading holds'
  holds.ariaHasPopup = 'dialog'
  container.append(damp, holds)
  function stop(id: number) {
    const index = held.get(id)
    if (index === undefined) return
    held.delete(id)
    const { button, send } = buttons[index]!
    if (![...held.values()].includes(index)) button.classList.remove('held')
    send()
  }
  /** The engine was cut. No contact may still show that it holds Thrust. */
  function cut() {
    for (const [contact, i] of held) if (axes[i]![0] === 'throttle') stop(contact)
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
    cut,
    damp,
    holds,
    update(bindings: Bindings, paused: boolean, grounded = '', nearGround = false) {
      low = nearGround
      const off = paused || !!grounded
      // A disabled button may never hear its own release, or give up focus.
      if (off) {
        clear()
        if (buttons.some(({ button }) => button === document.activeElement)) focusFlight()
      }
      shortcut(damp, key(bindings, 'holdDamp', 'Z'))
      buttons.forEach(({ button }, i) => {
        const [, , action, fallback] = axes[i]!
        shortcut(button, key(bindings, action, fallback))
        disable(button, off)
        if (button.title !== grounded) {
          button.title = grounded
          button.ariaDescription = grounded || null
        }
      })
    },
  }
}
