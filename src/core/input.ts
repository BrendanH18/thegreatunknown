import type { Action, Binding, Controls, Dispatch, Input, Settings } from './contracts'
import { keyMap, resolveBindings } from './settings'

const commands: Partial<Record<Binding, Action>> = {
  holdManual: { type: 'hold', hold: 'manual' },
  holdDamp: { type: 'hold', hold: 'damp' },
  holdPrograde: { type: 'hold', hold: 'prograde' },
  holdRetrograde: { type: 'hold', hold: 'retrograde' },
  holdTarget: { type: 'hold', hold: 'target' },
  cut: { type: 'control', axis: 'throttle', value: 0 },
  orbit: { type: 'panel', panel: 'orbit' },
  system: { type: 'panel', panel: 'system' },
  galaxy: { type: 'panel', panel: 'galaxy' },
  settings: { type: 'panel', panel: 'settings' },
  view: { type: 'cycleView' },
  pause: { type: 'pause' },
  scan: { type: 'scan' },
  debug: { type: 'debug' },
  slower: { type: 'slower' },
  faster: { type: 'faster' },
  execute: { type: 'execute' },
  collect: { type: 'collect' },
  capture: { type: 'capture' },
}

const padCommands: [number, Binding][] = [
  [9, 'pause'],
  [1, 'cut'],
  [3, 'orbit'],
  [0, 'scan'],
  [2, 'view'],
]

function firstPad() {
  try {
    const pads = navigator.getGamepads?.()
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i]
        if (pad?.connected && pad.mapping === 'standard') return pad
      }
    }
  } catch {
    // A permissions policy can deny access even if the API is present.
  }
}

function axis(value = 0, dead = 0.15) {
  if (!Number.isFinite(value) || Math.abs(value) <= dead) return 0
  return Math.sign(value) * Math.min(1, (Math.abs(value) - dead) / (1 - dead))
}

function button(pad: Gamepad, index: number) {
  return Number(!!pad.buttons[index]?.pressed)
}

function clamp(value: number) {
  return Math.min(1, Math.max(-1, value))
}

export function createInput(
  canvas: HTMLCanvasElement,
  dispatch: Dispatch,
  settings: Settings,
): Input {
  let layout = resolveBindings(settings.bindings)
  let keys = keyMap(layout)
  const held = new Set<Binding>()
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const capture = { ...options, capture: true }
  const stats = { keys: 0, dragging: false, padIndex: -1, armed: false }
  let previous = 0
  let cut = false
  let pointer = -1
  let x = 0
  let y = 0
  let focused = document.hasFocus()
  let modal = false

  function endDrag() {
    if (pointer === -1) return
    const id = pointer
    pointer = -1
    stats.dragging = false
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function reset() {
    held.clear()
    endDrag()
    previous = stats.keys = 0
    stats.padIndex = -1
    stats.armed = cut = false
  }

  function owns(target: EventTarget | null) {
    return target === canvas || target === document.body || target === document.documentElement
  }

  function checkModal() {
    modal = !!document.querySelector(
      'dialog[open], [aria-modal="true"]:not(dialog,[hidden],[aria-hidden="true"])',
    )
    if (modal) reset()
  }

  // HUD text updates are frequent. Only element changes or modal attributes
  // can invalidate the cached result between input events.
  const observer = new MutationObserver((records) => {
    for (const change of records) {
      if (change.type === 'attributes') return checkModal()
      for (const node of change.addedNodes) if (node instanceof Element) return checkModal()
      for (const node of change.removedNodes) if (node instanceof Element) return checkModal()
    }
  })
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributeFilter: ['open', 'aria-modal', 'hidden', 'aria-hidden'],
  })
  checkModal()

  function active() {
    if (
      listeners.signal.aborted ||
      !focused ||
      document.hidden ||
      !owns(document.activeElement) ||
      document.body.isContentEditable ||
      modal
    ) {
      reset()
      return false
    }
    return true
  }

  function command(binding: Binding) {
    const action = commands[binding]
    if (!action) return
    if (binding === 'cut') {
      held.delete('thrust')
      cut = true
    }
    if (action.type === 'panel' || action.type === 'pause') reset()
    dispatch({ ...action })
  }

  // System shortcuts and native menus can swallow unrelated key releases.
  function interrupt(event: KeyboardEvent) {
    if (event.metaKey || event.key === 'Meta' || event.code.startsWith('Meta')) reset()
  }

  function down(event: KeyboardEvent) {
    checkModal()
    const binding = keys.get(event.code)
    if (
      !binding ||
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      (event.target !== window && event.target !== document && !owns(event.target)) ||
      !active()
    )
      return
    event.preventDefault()
    if (event.repeat || held.has(binding)) return
    held.add(binding)
    command(binding)
  }

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId || !active()) return
    if (!(event.buttons & 1)) return endDrag()
    const yaw = (x - event.clientX) * 0.004
    const pitch = (y - event.clientY) * 0.004
    x = event.clientX
    y = event.clientY
    if (yaw || pitch) dispatch({ type: 'look', yaw, pitch })
  }

  function release(event: PointerEvent) {
    if (pointer === event.pointerId) endDrag()
  }

  window.addEventListener('contextmenu', reset, capture)
  window.addEventListener('keydown', interrupt, capture)
  window.addEventListener('keydown', down, options)
  window.addEventListener(
    'keyup',
    (event) => {
      interrupt(event)
      const binding = keys.get(event.code)
      if (binding) held.delete(binding)
    },
    capture,
  )
  window.addEventListener(
    'blur',
    () => {
      focused = false
      reset()
    },
    options,
  )
  window.addEventListener(
    'focus',
    () => {
      focused = true
    },
    options,
  )
  window.addEventListener('pagehide', reset, options)
  window.addEventListener(
    'gamepaddisconnected',
    (event) => {
      if (event.gamepad.index === stats.padIndex) {
        stats.padIndex = -1
        stats.armed = false
      }
    },
    options,
  )
  document.addEventListener('visibilitychange', reset, options)
  document.addEventListener('focusin', active, capture)
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.defaultPrevented || !event.isPrimary || event.button !== 0 || pointer !== -1) return
      canvas.focus({ preventScroll: true })
      checkModal()
      if (!active()) return
      canvas.setPointerCapture(event.pointerId)
      pointer = event.pointerId
      x = event.clientX
      y = event.clientY
      stats.dragging = true
    },
    options,
  )
  canvas.addEventListener('pointermove', move, options)
  canvas.addEventListener('pointerup', release, options)
  canvas.addEventListener('pointercancel', release, options)
  canvas.addEventListener('lostpointercapture', release, options)

  function poll(out: Controls) {
    const pad = firstPad()
    if (!pad || pad.index !== stats.padIndex) {
      stats.padIndex = pad?.index ?? -1
      stats.armed = false
      previous = 0
    }
    if (!pad) return
    const yaw = -axis(pad.axes[0])
    const pitch = -axis(pad.axes[1])
    const strafe = axis(pad.axes[2])
    const lift = -axis(pad.axes[3])
    const throttle = Math.max(0, axis(pad.buttons[7]?.value, 0.05))
    if (!throttle) cut = false
    let mask = 0
    for (let i = 0; i <= 13; i++) mask |= button(pad, i) << i
    // Require a neutral sample after focus loss, a panel or a new device.
    if (!stats.armed) {
      stats.armed = !(mask || yaw || pitch || strafe || lift || throttle)
      return
    }
    const pressed = mask & ~previous
    previous = mask
    if (pressed) {
      for (const [index, binding] of padCommands) {
        if (!(pressed & (1 << index))) continue
        command(binding)
        keyboard(out)
        if (!stats.armed) return
      }
    }
    if (!cut) out.throttle = Math.max(out.throttle, throttle)
    out.yaw = clamp(out.yaw + yaw)
    out.pitch = clamp(out.pitch + pitch)
    out.strafe = clamp(out.strafe + strafe)
    out.lift = clamp(out.lift + lift)
    out.roll = clamp(out.roll + button(pad, 4) - button(pad, 5))
    out.surge = clamp(out.surge + button(pad, 12) - button(pad, 13))
  }

  function pair(positive: Binding, negative: Binding) {
    return Number(held.has(positive)) - Number(held.has(negative))
  }

  function keyboard(out: Controls) {
    out.pitch = pair('pitchUp', 'pitchDown')
    out.yaw = pair('yawLeft', 'yawRight')
    out.roll = pair('rollLeft', 'rollRight')
    out.strafe = pair('strafeRight', 'strafeLeft')
    out.lift = pair('liftUp', 'liftDown')
    out.surge = pair('forward', 'backward')
    out.throttle = Number(held.has('thrust'))
  }

  return {
    read(out) {
      const enabled = active()
      keyboard(out)
      if (enabled) poll(out)
    },
    rebind(bindings) {
      reset()
      layout = resolveBindings(bindings, layout)
      keys = keyMap(layout)
    },
    stats() {
      stats.keys = held.size
      return stats
    },
    dispose() {
      listeners.abort()
      observer.disconnect()
      reset()
    },
  }
}
