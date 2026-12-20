import { WebGPUCoordinateSystem, WebGPURenderer } from 'three/webgpu'
import { monitorGraphics } from '../render/monitorGraphics'
import { TerminalRelease } from '../render/terminalRelease'

export function bufferSize(width: number, height: number, ratio: number) {
  const scale = Math.min(
    ratio,
    4096 / Math.max(width, height),
    Math.sqrt(1440000 / (width * height)),
  )
  return [
    Math.max(64, Math.floor(width * scale)),
    Math.max(64, Math.floor(height * scale)),
  ] as const
}

export function optics(canvas: HTMLCanvasElement, lost: () => void) {
  const parent = canvas.parentElement!
  const lifetime = new AbortController()
  const { signal } = lifetime
  let monitor: ReturnType<typeof monitorGraphics> | undefined
  let boot: Promise<WebGPURenderer> | undefined
  let gpu: WebGPURenderer | undefined
  let device: TerminalRelease | undefined
  let initialized = false
  let failed = false
  let backend = 'pending'
  let gl: WebGL2RenderingContext | null = null
  let first: WebGLSync | null = null
  function clearFirst() {
    if (first) gl!.deleteSync(first)
    first = null
  }
  // Compiling and submitting a new instrument can take a callback or
  // longer. Avoid queueing more animation behind that first expensive
  // frame. The fence never delays input, capture, retargeting or close.
  function firstDraw() {
    if (!gl) return
    clearFirst()
    first = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (first) gl.flush()
  }
  function pending() {
    if (!first || !gl) return false
    if (gl.clientWaitSync(first, 0, 0) === gl.TIMEOUT_EXPIRED) return true
    clearFirst()
    return false
  }
  function fail() {
    if (signal.aborted || failed) return
    failed = true
    lost()
  }
  canvas.addEventListener('webglcontextlost', fail, { signal })
  function check() {
    signal.throwIfAborted()
    if (failed || monitor?.failure) throw Error('Observatory graphics interrupted')
  }
  function resize() {
    const [w, h] = bufferSize(parent.clientWidth, parent.clientHeight, window.devicePixelRatio)
    if (canvas.width !== w || canvas.height !== h) gpu!.setSize(w, h, false)
  }
  async function start() {
    try {
      device = navigator.gpu ? new TerminalRelease(canvas) : undefined
      const requested = device && (await device.request(navigator.gpu))
      check()
      gpu = new WebGPURenderer({ canvas, alpha: false, device: requested, forceWebGL: !requested })
      monitor = monitorGraphics(gpu)
      void monitor.lost.then(fail)
      await gpu.init()
      initialized = true
      backend = gpu.coordinateSystem === WebGPUCoordinateSystem ? 'webgpu' : 'webgl2'
      // A close during init still owns the context and must lose it.
      if (backend === 'webgl2') gl = canvas.getContext('webgl2')
      check()
      if (backend === 'webgpu') monitor.watchDevice()
      canvas.dataset.backend = backend
      resize()
      return gpu
    } catch (error) {
      fail()
      throw error
    }
  }
  async function release() {
    await boot?.catch(() => {})
    monitor?.retire()
    try {
      clearFirst()
      if (gpu && initialized) await gpu.dispose()
      // r187 dispose re-awaits a failed initialization.
      else if (gpu)
        await (gpu.backend as typeof gpu.backend & { dispose(): Promise<void> }).dispose()
    } finally {
      device?.release()
      if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.width = canvas.height = 0
      // A late device notification can still reach the closed owner.
      // Drop the fulfilled promise as well as its renderer and context.
      boot = gpu = device = monitor = undefined
      gl = null
    }
  }
  return {
    get: () =>
      signal.aborted ? Promise.reject<WebGPURenderer>(signal.reason) : (boot ??= start()),
    firstDraw,
    pending,
    clearFirst,
    check,
    resize,
    backend: () => backend,
    dispose() {
      if (signal.aborted) return
      lifetime.abort()
      void release().catch(() => {}) // A lost device must never interrupt flight teardown.
    },
  }
}
