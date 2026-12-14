import type { Point, Projection } from './systemGeometry'

export function navigate(
  canvas: HTMLCanvasElement,
  view: Projection,
  dirty: () => void,
  tap: (x: number, y: number) => void,
) {
  const fingers = new Map<number, Point>()
  let start: Point | undefined
  canvas.onpointerdown = (e) => {
    if (e.button || fingers.size >= 2) return
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    start = fingers.size === 1 ? { x: e.clientX, y: e.clientY } : undefined
  }
  canvas.onpointermove = (e) => {
    const p = fingers.get(e.pointerId)
    if (!p) return
    const x = e.clientX,
      y = e.clientY
    if (start && Math.hypot(x - start.x, y - start.y) < 5) return
    start = undefined
    if (fingers.size === 2) {
      const q = [...fingers.values()].find((other) => other !== p)!
      const before = Math.hypot(p.x - q.x, p.y - q.y)
      const after = Math.hypot(x - q.x, y - q.y)
      const rect = canvas.getBoundingClientRect()
      if (before > 1 && after > 1)
        view.zoom(
          after / before,
          (p.x + q.x - rect.width) / 2 - rect.left,
          (p.y + q.y - rect.height) / 2 - rect.top,
        )
    }
    view.pan((x - p.x) / fingers.size, (y - p.y) / fingers.size)
    p.x = x
    p.y = y
    dirty()
  }
  canvas.onpointerup = (e) => {
    if (!fingers.delete(e.pointerId) || !start) return
    start = undefined
    const rect = canvas.getBoundingClientRect()
    tap(e.clientX - rect.left, e.clientY - rect.top)
  }
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (fingers.delete(e.pointerId)) start = undefined
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const delta = e.deltaMode ? Math.sign(e.deltaY) * 100 : e.deltaY
    view.zoom(
      2 ** (-Math.max(-200, Math.min(200, delta)) / 250),
      e.clientX - rect.left - rect.width / 2,
      e.clientY - rect.top - rect.height / 2,
    )
    dirty()
  }
  canvas.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === '+' || e.key === '=') view.zoom(2)
    else if (e.key === '-') view.zoom(0.5)
    else if (e.key === 'ArrowRight') view.pan(-50, 0)
    else if (e.key === 'ArrowLeft') view.pan(50, 0)
    else if (e.key === 'ArrowDown') view.pan(0, -50)
    else if (e.key === 'ArrowUp') view.pan(0, 50)
    else return
    e.preventDefault()
    dirty()
  }
}
