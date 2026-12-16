import type { Aim } from '../../observatory/contracts'

export const centered = (): Aim => ({ x: 0, y: 0, zoom: 1, alternate: false })

export function navigation(
  canvas: HTMLCanvasElement,
  aim: Aim,
  change: () => void,
  signal: AbortSignal,
) {
  const pointers = new Map<number, { x: number; y: number }>()
  let gestureScale = 0
  const cancel = () => {
    pointers.clear()
    gestureScale = 0
  }
  window.addEventListener('blur', cancel, { signal })
  // The glass only pans and pinches. Keep its drag out of native tap
  // recognition so a following tap can still activate a deck button.
  canvas.addEventListener('touchstart', (event) => event.preventDefault(), {
    passive: false,
    signal,
  })
  function move(x: number, y: number, factor = 1) {
    const zoom = Math.max(1, Math.min(4, aim.zoom * factor))
    if (!x && !y && zoom === aim.zoom) return
    aim.x = Math.max(-1, Math.min(1, aim.x + x / aim.zoom))
    aim.y = Math.max(-1, Math.min(1, aim.y + y / aim.zoom))
    aim.zoom = zoom
    change()
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button || pointers.size === 2) return
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      let factor = 1
      for (const q of pointers.values()) {
        if (p === q) continue
        const before = Math.hypot(p.x - q.x, p.y - q.y)
        const after = Math.hypot(e.clientX - q.x, e.clientY - q.y)
        if (before > 1 && after > 1) factor = after / before
      }
      p.x = e.clientX
      p.y = e.clientY
      const span = Math.max(1, Math.min(canvas.clientWidth, canvas.clientHeight)) * pointers.size
      move((-2 * dx) / span, (2 * dy) / span, factor)
    },
    { signal },
  )
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId), { signal })
  // WebKit can report cumulative trackpad scale instead of Ctrl+wheel.
  // Touch pointers already measure the same distance on a touchscreen.
  function gesture(event: Event) {
    event.preventDefault()
    if (event.type === 'gestureend') {
      gestureScale = 0
      return
    }
    const { scale } = event as Event & { scale: number }
    if (!(scale > 0 && Number.isFinite(scale))) return
    if (event.type === 'gesturechange' && gestureScale && pointers.size < 2)
      move(0, 0, scale / gestureScale)
    gestureScale = scale
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    canvas.addEventListener(type, gesture, { signal, passive: false })
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.metaKey) return
      e.preventDefault()
      if (gestureScale && e.ctrlKey) return
      // Chromium encodes a pinch as -100 × the natural log of its scale.
      if (e.ctrlKey && !e.deltaMode) return move(0, 0, Math.exp(-e.deltaY / 100))
      const delta = e.deltaMode ? Math.sign(e.deltaY) * 100 : e.deltaY
      move(0, 0, 2 ** (-Math.max(-200, Math.min(200, delta)) / 300))
    },
    { signal, passive: false },
  )
  return { move, cancel }
}
