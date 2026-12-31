import { focusFlight } from './menus'

// Cut stops the engine on contact, once per press, like Cut on the tray.
export function flightContact(button: HTMLButtonElement, signal: AbortSignal, run: () => void) {
  const options = { signal }
  function act() {
    if (signal.aborted || button.disabled || button.hidden) return
    const focus = document.activeElement
    if (focus === button || focus === document.body) focusFlight()
    run()
  }
  button.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      act()
    },
    options,
  )
  // Keep the flight's focus, and the click that would follow a tap.
  button.addEventListener('mousedown', (e) => e.preventDefault(), options)
  button.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false, signal })
  for (const type of ['keydown', 'keyup'] as const)
    button.addEventListener(
      type,
      (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (type === 'keydown' && !e.repeat) act()
      },
      options,
    )
  button.addEventListener(
    'click',
    (e) => {
      // The contact has already cut. A switch sends only the click.
      e.stopPropagation()
      if (!e.detail) act()
    },
    options,
  )
}

// Abort and survey are in-flight commands. Neither may clear a pilot axis
// or move focus away from a held key to obtain a native button click.
export function flightPress(
  button: HTMLButtonElement,
  signal: AbortSignal,
  enabled: () => boolean,
  run: () => void,
  /** Commands that can be repeated leave a keyboard pilot on the button. */
  repeats = false,
) {
  let pointer: number | undefined
  let primary = false
  let mouse = -1
  function cancel() {
    pointer = undefined
    primary = false
  }
  function inside(e: PointerEvent) {
    return button.contains(document.elementFromPoint(e.clientX, e.clientY))
  }
  function activate(keyboard = false) {
    if (signal.aborted || button.disabled || !enabled()) return
    const focus = document.activeElement
    // WebKit may still have the mouse captured on a held touch-tray axis.
    if (
      !(keyboard && repeats) &&
      !button.closest('dialog') &&
      (focus === button || focus === document.body || focus?.hasPointerCapture(mouse))
    )
      focusFlight()
    run()
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') mouse = e.pointerId
      // As in the chart picker, adding a contact cancels a primary tap.
      if (primary && e.pointerType === 'touch' && !e.isPrimary) cancel()
    },
    { capture: true, signal },
  )
  window.addEventListener('blur', cancel, { signal })
  window.addEventListener('pagehide', cancel, { signal })
  document.addEventListener('visibilitychange', cancel, { signal })
  // Suppress emulated mouse events even if Abort disappears on release.
  button.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false, signal })
  button.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || button.disabled || !enabled()) return
      e.preventDefault()
      pointer = e.pointerId
      primary = e.pointerType === 'touch' && e.isPrimary
      button.setPointerCapture(pointer)
    },
    { signal },
  )
  button.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === pointer && !inside(e)) cancel()
    },
    { signal },
  )
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    button.addEventListener(
      type,
      (e) => {
        if (e.pointerId === pointer) cancel()
      },
      { signal },
    )
  button.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerId !== pointer) return
      cancel()
      if (e.button === 0 && inside(e)) activate()
    },
    { signal },
  )
  button.addEventListener(
    'click',
    (e) => {
      // Pointer releases already committed or were rejected. Keep keyboard
      // and assistive activation, and prevent the HUD's pointer blur.
      e.stopPropagation()
      if (!e.detail) activate(true)
    },
    { signal },
  )
  // Space clicks on keyup. Do not let a change of command underneath a
  // held Space activate the replacement button label.
  let space = false
  button.addEventListener(
    'keydown',
    (e) => {
      if (e.key === ' ') space = true
    },
    { signal },
  )
  button.addEventListener(
    'keyup',
    (e) => {
      if (e.key === ' ') space = false
    },
    { signal },
  )
  button.addEventListener(
    'blur',
    () => {
      space = false
    },
    { signal },
  )
  return () => {
    cancel()
    if (space && document.activeElement === button) focusFlight()
  }
}
