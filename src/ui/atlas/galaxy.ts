import { galaxyChart } from '../../universe/galaxyChart'
import { centre, type AtlasView } from './geometry'

// Fade over three octaves before individual texture samples dominate the view.
export function opacity(fieldLy: number) {
  const t = Math.max(0, Math.min(1, Math.log2(fieldLy / 4096) / 3))
  return t * t * (3 - 2 * t)
}

export function crop(view: AtlasView, span: number, width: number) {
  const left = view.screenX(centre - span / 2)
  const top = view.screenY(span / 2)
  const size = span * view.scale
  const x = Math.max(0, left)
  const y = Math.max(0, top)
  const w = Math.min(view.width, left + size) - x
  const h = Math.min(view.height, top + size) - y
  if (w <= 0 || h <= 0) return
  const ratio = width / size
  return { x, y, w, h, sx: (x - left) * ratio, sy: (y - top) * ratio, sw: w * ratio, sh: h * ratio }
}

// One worker or one retained square per atlas. Neither panning nor changing
// the survey or its selection invalidates the model for this voyage.
export function galaxyLayer(schedule: () => void, load = galaxyChart) {
  let key: number | undefined
  let pending: AbortController | undefined
  let image: HTMLCanvasElement | undefined
  let span = 0
  let disposed = false
  const stats = { galaxyBytes: 0, galaxyState: 'idle', galaxyMs: 0 }

  function release() {
    pending?.abort()
    pending = undefined
    if (image) image.width = image.height = 0
    image = undefined
    key = undefined
    stats.galaxyBytes = stats.galaxyMs = 0
    stats.galaxyState = 'idle'
  }

  async function request(seed: number) {
    const start = performance.now()
    const job = new AbortController()
    pending = job
    key = seed
    stats.galaxyState = 'loading'
    try {
      const result = await load(seed, job.signal)
      if (pending !== job) return
      const { width, pixels } = result
      if (!Number.isFinite(result.span) || result.span <= 0 || width !== 1024)
        throw Error('Invalid Galaxy dimensions')
      const surface = document.createElement('canvas')
      surface.width = surface.height = width
      surface.getContext('2d')!.putImageData(new ImageData(pixels, width, width), 0, 0)
      image = surface
      span = result.span
      stats.galaxyBytes = pixels.byteLength
      stats.galaxyState = 'ready'
    } catch {
      if (pending !== job) return
      // Keep navigation available. Do not retry a failing worker on every pan.
      stats.galaxyState = 'failed'
    }
    pending = undefined
    stats.galaxyMs = performance.now() - start
    schedule()
  }

  function draw(ctx: CanvasRenderingContext2D, view: AtlasView, seed: number | undefined) {
    if (disposed) return
    if (key !== undefined && key !== seed) release()
    const alpha = opacity(Math.min(view.width, view.height) / view.scale)
    if (!alpha || seed === undefined || seed >>> 0 !== seed) return
    if (key === undefined) void request(seed)
    if (!image) return
    const rect = crop(view, span, image.width)
    if (!rect) return
    const { x, y, w, h, sx, sy, sw, sh } = rect
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = alpha
    ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h)
    ctx.restore()
  }

  return {
    draw,
    stats,
    dispose() {
      disposed = true
      release()
    },
  }
}
