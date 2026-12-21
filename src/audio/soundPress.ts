/** A sound choice needs an intentional release or a keyboard/assistive click.
 * Cancel any outstanding press when the action changes under the pointer. */
export function soundPress(
  buttons: HTMLButtonElement[],
  signal: AbortSignal,
  activate: (button: HTMLButtonElement, keyboard: boolean) => void,
  allowRepeat: (button: HTMLButtonElement) => boolean,
) {
  const options = { signal }
  let press: { id: number; button: HTMLButtonElement } | undefined
  let released: HTMLButtonElement | undefined
  function cancel() {
    press = undefined
    released = undefined
  }
  document.addEventListener('pointerdown', cancel, { ...options, capture: true })
  for (const button of buttons) {
    // As in flightPress, commit a touch on release. WebKit can route its
    // compatibility click to a held mouse capture, and a second finger
    // may not generate one at all. Leave touchstart available for scrolling.
    button.addEventListener('touchend', (e) => e.preventDefault(), { ...options, passive: false })
    function matches(e: PointerEvent) {
      return e.isTrusted && press?.id === e.pointerId && press.button === button
    }
    function inside(e: PointerEvent) {
      return button.contains(document.elementFromPoint(e.clientX, e.clientY))
    }
    button.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isTrusted || e.button) return
        e.preventDefault()
        button.setPointerCapture(e.pointerId)
        press = { id: e.pointerId, button }
      },
      options,
    )
    button.addEventListener(
      'pointerup',
      (e) => {
        if (!matches(e)) return
        cancel()
        if (e.button !== 0 || !inside(e)) return
        if (e.pointerType === 'touch') activate(button, false)
        else released = button
      },
      options,
    )
    button.addEventListener(
      'pointermove',
      (e) => {
        if (matches(e) && !inside(e)) cancel()
      },
      options,
    )
    for (const type of ['pointercancel', 'lostpointercapture'] as const)
      button.addEventListener(
        type,
        (e) => {
          if (matches(e)) cancel()
        },
        options,
      )
    button.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
      },
      options,
    )
    button.addEventListener(
      'click',
      (e) => {
        // Cancel and Mute can replace Enable under the same fingertip.
        // Accept a matched repeat to stop, never to unlock or retry.
        if (!e.isTrusted) return
        const matched = released === button && (e.detail === 1 || allowRepeat(button))
        if (!e.detail || matched) activate(button, !e.detail)
        cancel()
      },
      options,
    )
  }
  window.addEventListener('blur', cancel, options)
  window.addEventListener('pagehide', cancel, options)
  document.addEventListener('visibilitychange', cancel, options)
  return cancel
}
