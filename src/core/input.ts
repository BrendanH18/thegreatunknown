import type { Action, Binding, Controls, Dispatch, Input, Settings } from './contracts'
import { axis, createPads } from './input-pads'
import { keyMap, resolveBindings } from './settings'
import { createGate, type Helm } from './takeover'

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
  recenter: { type: 'recenter' },
  pause: { type: 'pause' },
  scan: { type: 'scan' },
  debug: { type: 'debug' },
  slower: { type: 'slower' },
  faster: { type: 'faster' },
  execute: { type: 'execute' },
  collect: { type: 'collect' },
  capture: { type: 'capture' },
  autopilot: { type: 'panel', panel: 'autopilot' },
}

const padCommands: [number, Binding][] = [
  [9, 'pause'],
  [1, 'cut'],
  [3, 'orbit'],
  [0, 'scan'],
  [8, 'collect'],
  [2, 'view'],
  [6, 'holdDamp'],
  [10, 'holdManual'],
  [11, 'holdTarget'],
  [14, 'holdRetrograde'],
  [15, 'holdPrograde'],
]
const cutButton = 1 << 1

const nobody: Helm = { who: '', watch: 0 }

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
  onFoot?: () => boolean,
  /** Who flies. A press on thrust must outlast a tap to take over from them. */
  helm: () => Helm = () => nobody,
): Input & { cut(): void } {
  let keys = keyMap(resolveBindings(settings.bindings))
  const held = new Set<Binding>()
  /** Pressed since the last read, so that a tap between two ticks still counts. */
  const fresh = new Set<Binding>()
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  const capture = { ...options, capture: true }
  const pads = createPads(padCommands.reduce((mask, [index]) => mask | (1 << index), 0))
  const stats = Object.assign(pads.stats, { keys: 0, dragging: false })
  let cut = false
  const key = createGate(helm)
  const trigger = createGate(helm)
  /** The trigger was already in on the last poll. */
  let pulled = false
  /** Another control has focus. Of the pad's buttons only Cut works there. */
  let away = false
  let pointer = -1
  let x = 0
  let y = 0
  let focused = document.hasFocus()
  let suspended = false
  const selector = 'dialog[open], [aria-modal="true"]:not(dialog,[hidden],[aria-hidden="true"])'
  let modal = !!document.querySelector(selector)

  function endDrag() {
    if (pointer === -1) return
    const id = pointer
    pointer = -1
    stats.dragging = false
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function resetPads() {
    pads.reset()
    trigger.end()
    cut = pulled = false
  }

  function letGo() {
    held.clear()
    fresh.clear()
    key.end()
    endDrag()
    stats.keys = 0
  }

  function reset() {
    letGo()
    resetPads()
  }

  function owns(target: EventTarget | null) {
    return target === canvas || target === document.body || target === document.documentElement
  }

  // Letters mean nothing to a button or a slider. Text and lists need them,
  // and a focused button answers to Space and Enter itself.
  function edits(target: Element) {
    return !!target.closest(
      'textarea, select, input:not([type="range"], [type="checkbox"], [type="radio"])',
    )
  }

  function reserved(event: KeyboardEvent) {
    const { target } = event
    if (target === window || target === document || owns(target)) return false
    return edits(target as Element) || event.key === 'Enter' || event.key === ' '
  }

  function containsModal(nodes: NodeList) {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!
      if (!(node instanceof Element)) continue
      if (node.matches(selector) || (node.firstElementChild && node.querySelector(selector)))
        return true
    }
    return false
  }

  // A modal can open and close within one delivery. Invalidate held input
  // even then. Ignore text replacements and unrelated HUD visibility changes.
  function mutations(records: MutationRecord[]) {
    for (const change of records) {
      if (change.type === 'attributes') {
        const node = change.target as Element
        if (change.attributeName === 'open' && !(node instanceof HTMLDialogElement)) continue
        if (
          change.attributeName !== 'open' &&
          change.attributeName !== 'aria-modal' &&
          node.getAttribute('aria-modal') !== 'true'
        )
          continue
      } else if (!containsModal(change.addedNodes) && !containsModal(change.removedNodes)) continue
      reset()
      modal = !!document.querySelector(selector)
      return
    }
  }
  const observer = new MutationObserver(mutations)
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributeFilter: ['open', 'aria-modal', 'hidden', 'aria-hidden'],
  })

  function available(event?: Event) {
    // Drain same-task changes before input can escape. An idle read with no
    // armed pad can only observe neutral, so skip allocating a record list.
    if (event || held.size || fresh.size || pads.stats.armed || modal) {
      const pending = observer.takeRecords()
      if (pending.length) mutations(pending)
    }
    return (
      !listeners.signal.aborted &&
      !suspended &&
      focused &&
      !document.hidden &&
      !document.body.isContentEditable &&
      !modal
    )
  }

  function active(event?: Event) {
    if (!available(event)) reset()
    else if (owns(document.activeElement)) {
      // A trigger or stick pushed in the meantime was not meant to fly.
      if (away) resetPads()
      away = false
      return true
    } else {
      letGo()
      // Moving to another control ends whatever the pad was doing.
      if (!away) resetPads()
      away = true
    }
    return false
  }

  /** Every Cut ends here. What is held now must be let go before it can
   * fire again. */
  function cutThrust() {
    held.delete('thrust')
    fresh.delete('thrust')
    key.end()
    trigger.end()
    cut = true
  }

  function command(binding: Binding) {
    const action = commands[binding]
    if (!action) return
    if (binding === 'cut') {
      cutThrust()
      // Throttle 0 alone looks like a released key. Cut is a takeover.
      dispatch({ type: 'abortBurn' })
    }
    if (action.type === 'panel' || action.type === 'pause') reset()
    dispatch({ ...action })
  }

  // System shortcuts and native menus can swallow unrelated key releases.
  function interrupt(event: KeyboardEvent) {
    if (event.metaKey || event.key === 'Meta' || event.code.startsWith('Meta')) reset()
  }

  // The engine must stop from any flight control. Take Cut before a tray or
  // sound choice can close on the same key, wherever the pilot has tabbed to.
  function stop(event: KeyboardEvent) {
    if (
      keys.get(event.code) !== 'cut' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      reserved(event) ||
      !available(event)
    )
      return
    event.preventDefault()
    if (event.repeat || held.has('cut')) return
    held.add('cut')
    command('cut')
    // Escape otherwise returns a focused control to the flight.
    if (event.key === 'Escape') canvas.focus({ preventScroll: true })
  }

  function down(event: KeyboardEvent) {
    const binding = keys.get(event.code)
    if (
      !binding ||
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      (event.shiftKey && !((binding === 'collect' || binding === 'pause') && onFoot?.())) ||
      (event.target !== window && event.target !== document && !owns(event.target)) ||
      !active(event)
    )
      return
    event.preventDefault()
    if (event.repeat || held.has(binding)) return
    held.add(binding)
    // A tap must not end an assist, not even for one tick.
    if (binding !== 'thrust' || !key.begin()) fresh.add(binding)
    command(binding)
  }

  function move(event: PointerEvent) {
    if (pointer === -1 || !active(event) || pointer !== event.pointerId) return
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
  window.addEventListener('keydown', stop, capture)
  window.addEventListener('keydown', down, options)
  window.addEventListener(
    'keyup',
    (event) => {
      interrupt(event)
      const binding = keys.get(event.code)
      if (binding) held.delete(binding)
      if (binding === 'thrust') key.end()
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
  window.addEventListener(
    'pagehide',
    () => {
      suspended = true
      reset()
    },
    options,
  )
  window.addEventListener(
    'pageshow',
    () => {
      suspended = false
      focused = document.hasFocus()
      reset()
    },
    options,
  )
  window.addEventListener('gamepadconnected', pads.changed, options)
  window.addEventListener('gamepaddisconnected', pads.changed, options)
  document.addEventListener('visibilitychange', reset, options)
  document.addEventListener('focusin', active, capture)
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.defaultPrevented || !event.isPrimary || event.button !== 0 || pointer !== -1) return
      canvas.focus({ preventScroll: true })
      if (!active(event)) return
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
    const pad = pads.poll()
    const { pressed, throttle } = pads.state
    if (!throttle) {
      cut = pulled = false
      trigger.end()
    } else if (!pulled) {
      pulled = true
      trigger.begin()
    }
    if (!pad) return
    const yaw = -axis(pad.axes[0])
    const pitch = -axis(pad.axes[1])
    const strafe = axis(pad.axes[2])
    const lift = -axis(pad.axes[3])
    if (pressed) {
      // The expedition polls its own walking, sample and board controls.
      // Keep reading the pad for Pause and the chart, even during a walk.
      const walking = onFoot?.()
      for (const [index, binding] of padCommands) {
        if (!(pressed & (1 << index))) continue
        if (walking && binding !== 'pause' && binding !== 'orbit') continue
        command(binding)
        keyboard(out)
        if (pads.state.index < 0) return
      }
    }
    if (throttle && !cut) {
      const press = trigger.check()
      if (press === 'free') out.throttle = Math.max(out.throttle, throttle)
      else if (press === 'stale') cut = true
    }
    out.yaw = clamp(out.yaw + yaw)
    out.pitch = clamp(out.pitch + pitch)
    out.strafe = clamp(out.strafe + strafe)
    out.lift = clamp(out.lift + lift)
    out.roll = clamp(out.roll + button(pad, 4) - button(pad, 5))
    out.surge = clamp(out.surge + button(pad, 12) - button(pad, 13))
  }

  // The engine must stop from any flight control, by pad as by key.
  function pollCut() {
    pads.poll()
    const focus = document.activeElement
    if (pads.state.pressed & cutButton && !onFoot?.() && focus && !edits(focus)) command('cut')
  }

  function on(binding: Binding) {
    return Number(held.has(binding) || fresh.has(binding))
  }

  function pair(positive: Binding, negative: Binding) {
    return on(positive) - on(negative)
  }

  function keyboard(out: Controls) {
    out.pitch = pair('pitchUp', 'pitchDown')
    out.yaw = pair('yawLeft', 'yawRight')
    out.roll = pair('rollLeft', 'rollRight')
    out.strafe = pair('strafeRight', 'strafeLeft')
    out.lift = pair('liftUp', 'liftDown')
    out.surge = pair('forward', 'backward')
    out.throttle = on('thrust')
    if (!out.throttle) return
    const press = key.check()
    if (press !== 'free') out.throttle = 0
    if (press === 'stale') held.delete('thrust')
  }

  return {
    read(out) {
      const enabled = active()
      keyboard(out)
      if (enabled) poll(out)
      else if (away && available()) pollCut()
      fresh.clear()
    },
    cut: cutThrust,
    rebind(bindings) {
      reset()
      keys = keyMap(resolveBindings(bindings))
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
