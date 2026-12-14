import type { Renderer } from '../core/contracts'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const status = document.querySelector<HTMLElement>('#status')!
let renderer: Renderer | undefined
let generation = 0
let active = true
let contextLost = false

function stop() {
  generation++
  observer.disconnect()
  window.removeEventListener('resize', resize)
  renderer?.dispose()
  renderer = undefined
}

function interrupted(reason: unknown) {
  // Chrome can replace a lost context with a solid white error surface.
  // Keep the layout dimensions intact so restoration can draw before reveal.
  canvas.style.visibility = 'hidden'
  stop()
  console.warn('Graphics interrupted', reason)
  status.textContent = 'Graphics interrupted. Reload the page to restart the spaceflight view.'
}

function lose(event: Event) {
  event.preventDefault()
  contextLost = true
  canvas.style.visibility = 'hidden'
  if (active) queueMicrotask(() => contextLost && active && interrupted('WebGL context lost'))
}

function restore() {
  contextLost = false
  if (active) void start()
}

function resize() {
  if (!renderer || !canvas.clientWidth || !canvas.clientHeight) return
  try {
    renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio)
    if (contextLost) return
    canvas.style.visibility = 'visible'
    const backend = renderer.backend === 'webgpu' ? 'WebGPU' : 'WebGL2'
    status.textContent = `Empty scene · ${backend}`
  } catch (error) {
    interrupted(error)
  }
}

const observer = new ResizeObserver(resize)

async function start() {
  if (renderer || !active) return
  if (contextLost) return interrupted('Waiting for WebGL restoration')
  const current = ++generation
  let loaded = false
  try {
    const { createRenderer } = await import('../render')
    loaded = true
    if (current !== generation) return
    const ready = await createRenderer(canvas)
    if (current !== generation) {
      ready.dispose()
      return
    }
    renderer = ready
    void ready.lost.then((reason) => {
      if (renderer === ready && !contextLost) interrupted(reason)
    })
    observer.observe(canvas)
    window.addEventListener('resize', resize)
    resize()
  } catch (error) {
    if (current !== generation) return
    canvas.style.visibility = 'hidden'
    stop()
    console.warn('Unable to initialize the spaceflight view', error)
    status.textContent = loaded
      ? 'Unable to start graphics. Enable WebGPU or WebGL2 in your browser and reload the page.'
      : 'Unable to load the flight software. Check your connection and reload the page.'
  }
}

function suspend() {
  active = false
  stop()
}

function resume(event: PageTransitionEvent) {
  active = true
  if (event.persisted) void start()
}

canvas.addEventListener('webglcontextlost', lose)
canvas.addEventListener('webglcontextrestored', restore)
window.addEventListener('pagehide', suspend)
window.addEventListener('pageshow', resume)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    suspend()
    canvas.removeEventListener('webglcontextlost', lose)
    canvas.removeEventListener('webglcontextrestored', restore)
    window.removeEventListener('pagehide', suspend)
    window.removeEventListener('pageshow', resume)
  })
}
void start()
