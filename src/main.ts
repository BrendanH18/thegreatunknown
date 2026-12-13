import type { Renderer } from './core/contracts'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const status = document.querySelector<HTMLElement>('#status')!
let renderer: Renderer | undefined
let generation = 0

function stop() {
  generation++
  observer.disconnect()
  window.removeEventListener('resize', resize)
  canvas.removeEventListener('webglcontextrestored', start)
  renderer?.dispose()
  renderer = undefined
}

function interrupted() {
  stop()
  canvas.addEventListener('webglcontextrestored', start, { once: true })
  status.textContent = 'Graphics interrupted. Reload the page to restart the spaceflight view.'
}

function resize() {
  try {
    renderer?.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio)
  } catch {
    interrupted()
  }
}

const observer = new ResizeObserver(resize)

async function start() {
  if (renderer) return
  const current = ++generation
  try {
    const { createRenderer } = await import('./render')
    if (current !== generation) return
    const ready = await createRenderer(canvas)
    if (current !== generation) {
      ready.dispose()
      return
    }
    renderer = ready
    void ready.lost.then(() => {
      if (renderer === ready) interrupted()
    })
    const backend = ready.backend === 'webgpu' ? 'WebGPU' : 'WebGL2'
    status.textContent = `Empty scene · ${backend}`
    observer.observe(canvas)
    window.addEventListener('resize', resize)
    resize()
  } catch {
    if (current !== generation) return
    stop()
    status.textContent =
      'Unable to start graphics. Enable WebGPU or WebGL2 in your browser and reload the page.'
  }
}

function resume(event: PageTransitionEvent) {
  if (event.persisted) void start()
}

window.addEventListener('pagehide', stop)
window.addEventListener('pageshow', resume)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stop()
    window.removeEventListener('pagehide', stop)
    window.removeEventListener('pageshow', resume)
  })
}
void start()
