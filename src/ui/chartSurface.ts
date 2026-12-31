// Each dialog owns its canvas. A restored context has lost its pixels even
// if the display dimensions and the underlying flight are unchanged.
export function chartSurface(canvas: HTMLCanvasElement) {
  const events = new AbortController()
  const options = { signal: events.signal }
  let dirty = true
  const invalidate = () => {
    dirty = true
  }
  canvas.addEventListener('contextlost', invalidate, options)
  canvas.addEventListener('contextrestored', invalidate, options)
  document.fonts.addEventListener('loadingdone', invalidate, options)
  document.fonts.addEventListener('loadingerror', invalidate, options)
  // Ink taken from the page changes with the system's contrast theme.
  const forced = matchMedia('(forced-colors: active)')
  for (const theme of [forced, matchMedia('(prefers-color-scheme: dark)')])
    theme.addEventListener('change', invalidate, options)

  return {
    canvas,
    forced,
    width: 0,
    height: 0,
    dpr: 0,
    dispose: () => events.abort(),
    prepare() {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio)
      const w = Math.round(width * dpr)
      const h = Math.round(height * dpr)
      const changed =
        dirty ||
        width !== this.width ||
        height !== this.height ||
        dpr !== this.dpr ||
        canvas.width !== w ||
        canvas.height !== h
      this.width = width
      this.height = height
      this.dpr = dpr
      if (width && height) {
        if (canvas.width !== w) canvas.width = w
        if (canvas.height !== h) canvas.height = h
      }
      dirty = false
      return changed
    },
  }
}

export type ChartSurface = ReturnType<typeof chartSurface>

export const brush = (g: CanvasRenderingContext2D) => ({
  line(x: number, y: number, endX: number, endY: number) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(endX, endY)
    g.stroke()
  },
  circle(x: number, y: number, r: number) {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
  },
})
