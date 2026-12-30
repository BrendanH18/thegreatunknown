// Standard mapping. Bits 0–16 are buttons, 17–20 are stick axes.
const mapped = [0, 1, 2, 3, 4, 5, 7, 9, 12, 13, 17, 18, 19, 20].reduce(
  (mask, bit) => mask | (1 << bit),
  0,
)
const stickDead = 0.15
const triggerDead = 0.05

export function axis(value = 0, dead = stickDead) {
  if (!Number.isFinite(value) || Math.abs(value) <= dead) return 0
  return Math.sign(value) * Math.min(1, (Math.abs(value) - dead) / (1 - dead))
}

interface Slot {
  id: string
  ready: boolean
  mask: number
}

function sample(pad: Gamepad) {
  if (pad.mapping !== 'standard' || pad.buttons.length < 14 || pad.axes.length < 4) return -1
  let mask = 0
  for (let i = 0; i < 4; i++) {
    if (!Number.isFinite(pad.axes[i])) return -1
    if (axis(pad.axes[i])) mask |= 1 << (17 + i)
  }
  for (let i = 0; i < Math.min(pad.buttons.length, 17); i++) {
    if (pad.buttons[i]?.pressed) mask |= 1 << i
  }
  const trigger = pad.buttons[7]?.value ?? NaN
  if (!Number.isFinite(trigger)) return -1
  if (trigger > triggerDead) mask |= 1 << 7
  return mask
}

export function createPads(commandButtons = 0) {
  const slots: (Slot | undefined)[] = []
  const state = { index: -1, pressed: 0, throttle: 0 }
  let status = 'inactive'

  function reset(reason = 'inactive') {
    slots.length = 0
    state.index = -1
    state.pressed = state.throttle = 0
    status = reason
  }

  function changed(event: GamepadEvent) {
    const index = event.gamepad.index
    // A reconnect can reuse both index and id between two reads.
    if (index === state.index) reset()
    else slots[index] = undefined
  }

  function poll() {
    let pads
    try {
      pads = navigator.getGamepads?.()
    } catch {
      reset('access denied')
      return
    }
    if (!pads) {
      reset('API unavailable')
      return
    }
    const owner = state.index
    let selected: Gamepad | undefined
    state.pressed = state.throttle = 0
    slots.length = pads.length
    status = 'no pad'
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i]
      if (!pad?.connected) {
        slots[i] = undefined
        continue
      }
      let slot = slots[i]
      if (!slot || slot.id !== pad.id) {
        slot = slots[i] = { id: pad.id, ready: false, mask: 0 }
      }
      const mask = sample(pad)
      // The owner must release before another pad can claim the next sample.
      // Any unselected mapped input, including a simultaneous press, needs a new neutral.
      const moving = mask > 0 && (mask & (mapped | commandButtons)) !== 0
      if (moving && slot.ready && !selected && (owner < 0 || owner === i)) {
        selected = pad
        state.pressed = mask & ~slot.mask
        state.throttle = Math.max(0, axis(pad.buttons[7]?.value, triggerDead))
      }
      // Unused buttons alone neither disarm a ready pad nor rearm one
      // waiting for a full release after a reset or handover.
      if (mask === 0) slot.ready = true
      else if (mask < 0 || moving) slot.ready = selected === pad
      slot.mask = mask
      if (slot.ready) status = 'ready'
      else if (status !== 'ready') status = 'blocked'
    }
    state.index = selected?.index ?? -1
    if (selected) status = 'active'
    return selected
  }

  function diagnostics() {
    const blocked: string[] = []
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      if (!slot || slot.ready) continue
      if (slot.mask < 0) {
        blocked.push(i + ' unsupported layout or invalid sample, use a standard pad')
        continue
      }
      const held = []
      for (let bit = 0; bit <= 20; bit++) {
        if (slot.mask & (1 << bit)) held.push(bit < 17 ? 'button ' + bit : 'axis ' + (bit - 17))
      }
      blocked.push(i + ' release/centre ' + held.join(', ') + ' (check for drift)')
    }
    return blocked.join(' / ') || 'none'
  }

  return {
    state,
    changed,
    reset,
    poll,
    stats: {
      get padIndex() {
        return state.index
      },
      get armed() {
        return status === 'ready' || status === 'active'
      },
      get padStatus() {
        return status
      },
      get padBlocked() {
        return diagnostics()
      },
    },
  }
}
