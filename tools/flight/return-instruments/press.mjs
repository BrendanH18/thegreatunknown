// Snapshot the permission at press time. A touch may be secondary to a
// finger resting on the view and have no native click. Activate on release,
// ignoring the compatibility click even if the owner changes the controls.
export function bind(root, view, send, signal) {
  const doc = root.ownerDocument
  const opts = { signal }
  const bar = root.querySelector('.ri-actions')
  let press, space
  function reset() {
    press = space = undefined
  }
  function allowed(b) {
    return (
      b &&
      !signal.aborted &&
      !doc.hidden &&
      !b.disabled &&
      !b.hidden &&
      b.isConnected &&
      bar.contains(b) &&
      !b.closest('[inert],[hidden]') &&
      b.getClientRects().length &&
      doc.defaultView.getComputedStyle(b).visibility === 'visible'
    )
  }
  function fire(b) {
    reset()
    if (allowed(b)) send(b)
  }
  function button(e) {
    return e.target.closest('button[data-command]')
  }
  bar.addEventListener(
    'pointerdown',
    (e) => {
      const b = button(e)
      if (!b || e.button !== 0) return
      e.preventDefault()
      if (!allowed(b)) return
      // Removing a revoked command can send pointerup to the canvas without
      // a lostpointercapture event on this bar. Don't eat the next gesture.
      if (press && !allowed(press.b)) reset()
      // A second press may interrupt an assist but cannot start another one.
      const interrupt = b.dataset.command === 'abort' || b.dataset.command === 'pause'
      if (press && (!interrupt || press.b.dataset.command === 'abort')) {
        if (!['pause', 'abort'].includes(press.b.dataset.command)) reset()
        return
      }
      reset()
      b.setPointerCapture(e.pointerId)
      press = { id: e.pointerId, b }
    },
    opts,
  )
  function check(e) {
    if (e.pointerId !== press?.id) return
    const b = press.b
    if (!b.contains(doc.elementFromPoint(e.clientX, e.clientY))) reset()
    else if (e.type === 'pointerup') {
      if (bar.contains(doc.activeElement)) view.focus({ preventScroll: true })
      fire(b)
    }
  }
  for (const name of ['pointermove', 'pointerup']) bar.addEventListener(name, check, opts)
  for (const name of ['lostpointercapture', 'pointercancel'])
    bar.addEventListener(
      name,
      (e) => {
        if (e.pointerId === press?.id) reset()
      },
      opts,
    )
  bar.addEventListener(
    'click',
    (e) => {
      if (e.detail === 0 && !e.pointerType) fire(button(e))
      else if (bar.contains(doc.activeElement)) view.focus({ preventScroll: true })
    },
    opts,
  )
  bar.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      const b = button(e)
      if (!allowed(b)) return
      reset()
      if (e.key === 'Enter') fire(b)
      else space = b
    },
    opts,
  )
  bar.addEventListener(
    'keyup',
    (e) => {
      if (e.key !== ' ') return
      e.preventDefault()
      const b = space
      space = undefined
      if (b && button(e) === b && doc.activeElement === b) fire(b)
    },
    opts,
  )
  root.querySelector('.ri-console').addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        reset()
        view.focus({ preventScroll: true })
      }
    },
    opts,
  )
  bar.addEventListener(
    'focusout',
    () => {
      space = undefined
    },
    opts,
  )
  doc.addEventListener('visibilitychange', reset, opts)
  doc.defaultView.addEventListener('blur', reset, opts)
  return reset
}
