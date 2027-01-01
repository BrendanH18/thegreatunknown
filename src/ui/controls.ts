import type { Binding, Bindings, Controls, Dispatch } from '../core/contracts'
import { defaultSettings } from '../core/settings'
import { createGate, shortestPress as shortest, type ThrustLink } from '../core/takeover'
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

const actions = Object.keys(defaultSettings().bindings) as Binding[]
const contacts: Partial<Record<string, number>> = { ' ': -1, Enter: -2 }
/** What carries the ship, as the pilot knows it. */
const carriers: Partial<Record<string, string>> = {
  level: 'Level stays on',
  rate: 'Rate stays on',
  approach: 'Approach stays on',
  ascent: 'To orbit stays on',
  descend: 'Descend stays on',
  guidance: 'Guidance stays on',
  trim: 'Throttle stays set',
}
const useZero = 'Rate on, use Zero rates'
const alone: ThrustLink = { helm: () => ({ who: '', watch: 0 }), cut() {} }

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

export function controls(
  container: HTMLElement,
  dispatch: Dispatch,
  signal: AbortSignal,
  link = alone,
) {
  // Each contact owns exactly one command. Opposing contacts cancel.
  const held = new Map<number, number>()
  let low = false
  let hint = 0
  let bound: Bindings | undefined
  /** A press on Thrust that has not yet earned the ship from its computer. */
  let waiting: { id: number; frame: number } | undefined
  const gate = createGate(link.helm)
  /** Who flew when the button last gave advice. */
  let advised: string | undefined
  /** The advice names Zero rates. */
  let zero = false
  const thrust = () => buttons.find(({ button }) => button.value === 'thrust')!.button
  function label(text: string) {
    const button = thrust()
    advised = undefined
    zero = text === useZero
    button.firstChild!.replaceWith(text)
    // Advice takes two lines. The key gives up its place meanwhile.
    ;(button.lastElementChild as HTMLElement).hidden = text !== 'Thrust'
  }
  function advise(text: string) {
    clearTimeout(hint)
    label(text)
    advised = link.helm().who
    hint = window.setTimeout(label, 2500, 'Thrust')
  }
  /** Advice for one computer must not stay on for another, or in Manual, nor
   * name a button that the pilot has just put away. */
  function refresh() {
    if (advised === undefined) return
    if (link.helm().who !== advised) label('Thrust')
    else if (zero && !link.zero?.(false)) {
      label(carriers.rate!)
      advised = 'rate'
    }
  }
  function wait(id: number, takeOver: () => void) {
    forget()
    gate.begin()
    // Light up at once. The pilot is heard, even if the computer still flies.
    thrust().classList.add('held')
    // Count by frames. Timers can run late behind a busy flight.
    function look() {
      const press = gate.check()
      if (press === 'waiting') {
        waiting = { id, frame: window.requestAnimationFrame(look) }
        return
      }
      forget()
      if (press === 'free') takeOver()
    }
    waiting = { id, frame: window.requestAnimationFrame(look) }
  }
  /** Leave the ship with its computer. Returns whether this contact waited. */
  function forget(id = waiting?.id) {
    if (!waiting || waiting.id !== id) return false
    window.cancelAnimationFrame(waiting.frame)
    waiting = undefined
    gate.end()
    if (![...held.values()].some((i) => axes[i]![2] === 'thrust')) thrust().classList.remove('held')
    return true
  }
  const buttons = axes.map(([axis, name, action, , value], index) => {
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
    button.append(caption(name), document.createElement('kbd'))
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
        link.cut()
        cut()
      } else {
        if (axis === 'throttle' && advised !== undefined) label('Thrust')
        held.set(id, index)
        button.classList.add('held')
      }
      send()
    }
    function press(id: number) {
      if (action === 'thrust' && link.helm().who) wait(id, () => start(id))
      else start(id)
    }
    button.oncontextmenu = (e) => e.preventDefault()
    // A press must not take focus from the flight. That would release every
    // held key and stop the pad, along with the keys that cut the engine.
    button.onmousedown = (e) => e.preventDefault()
    button.onpointerdown = (e) => {
      // Browsers still send this to a disabled button.
      if (e.button !== 0 || button.disabled) return
      // Bring keys back from another control, unless one is holding a jet.
      if (!held.has(-1) && !held.has(-2)) focusFlight()
      button.setPointerCapture(e.pointerId)
      pressed = performance.now()
      press(e.pointerId)
    }
    button.onlostpointercapture = button.onpointercancel = (e) => {
      forget(e.pointerId)
      stop(e.pointerId)
    }
    const lift = (e: PointerEvent) => {
      if (forget(e.pointerId)) return advise('Hold to thrust')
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
        if (axis === 'throttle') advise('Hold to thrust')
      }
      stop(e.pointerId)
    }
    button.onpointerup = lift
    // With another mouse button down the pointer only comes up with the last.
    button.onpointermove = (e) => {
      if (!(e.buttons & 1) && (held.has(e.pointerId) || waiting?.id === e.pointerId)) lift(e)
    }
    button.onkeydown = button.onkeyup = (e) => {
      const id = contacts[e.key]
      if (!id) return
      e.preventDefault()
      if (e.type === 'keyup') {
        if (forget(id)) advise('Hold to thrust')
        else stop(id)
      } else if (!e.repeat) press(id)
    }
    button.onblur = () => {
      forget(-1)
      forget(-2)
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
      // A switch cannot hold, so it never takes over from a computer or a
      // set throttle. Never advise Cut, which would drop the ship. Say what
      // still carries it, and name the control that stops it if there is one.
      if (action === 'thrust') {
        const { who } = link.helm()
        if (who === 'rate' && link.zero?.(true)) return advise(useZero)
        if (who) return advise(carriers[who] ?? 'Autopilot stays on')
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
    forget()
    for (const [contact, i] of held) if (axes[i]![0] === 'throttle') stop(contact)
  }
  function clear() {
    forget()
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
    refresh,
    /** The gear may still throw a settling ship off the ground. Contacts already
     * down then stay with the pilot, so that they can climb away or let go. */
    update(
      bindings: Bindings,
      paused: boolean,
      grounded = '',
      nearGround = false,
      settling = false,
    ) {
      low = nearGround
      // Another tab can change the keys. The flight then lets go of everything.
      const rebound = !!bound && actions.some((name) => bindings[name] !== bound![name])
      bound = bindings
      const off = paused || !!grounded
      const keep = off && !paused && settling && !rebound
      if (rebound || (off && !keep)) clear()
      // Leave the opposite button on too, above all Cut beside a held Thrust.
      const live = (axis: keyof Controls) =>
        keep &&
        ((axis === 'throttle' && !!waiting) || [...held.values()].some((i) => axes[i]![0] === axis))
      // A disabled button may never hear its own release, or give up focus.
      if (
        off &&
        buttons.some(({ button }, i) => button === document.activeElement && !live(axes[i]![0]))
      )
        focusFlight()
      shortcut(damp, key(bindings, 'holdDamp', 'Z'))
      buttons.forEach(({ button }, i) => {
        const [axis, , action, fallback] = axes[i]!
        shortcut(button, key(bindings, action, fallback))
        disable(button, off && !live(axis))
        if (button.title !== grounded) {
          button.title = grounded
          button.ariaDescription = grounded || null
        }
      })
    },
  }
}
