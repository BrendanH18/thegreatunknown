import { createInput, defaultSettings } from '../../src/core'
import type { Action } from '../../src/core/contracts'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot, createShip } from '../../src/ship'
import { createHud, createPhotoPanel, type PhotoSample } from '../../src/ui'
import { solarSystem } from '../../src/universe'

// A synthetic PNG with four visible corners. Never read the flight canvas.
const width = 1280,
  height = 720
const source = document.createElement('canvas')
source.width = width
source.height = height
const ctx = source.getContext('2d')!
const sky = ctx.createLinearGradient(0, 0, width, height)
sky.addColorStop(0, '#061527')
sky.addColorStop(1, '#22567b')
ctx.fillStyle = sky
ctx.fillRect(0, 0, width, height)
ctx.fillStyle = '#f8cf85'
ctx.beginPath()
ctx.arc(640, 360, 205, 0, Math.PI * 2)
ctx.fill()
for (const x of [0, width - 40]) for (const y of [0, height - 40]) ctx.fillRect(x, y, 40, 40)
const png = await new Promise<Blob>((resolve) =>
  source.toBlob((blob) => resolve(blob!), 'image/png'),
)

const params = new URLSearchParams(location.search)
const host = document.querySelector('main')!
const canvas = document.querySelector('#space') as HTMLCanvasElement
const settings = defaultSettings()
if (params.has('safe')) settings.palette = 'colorblind'
settings.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const sol = solarSystem()
const step = () => createOrbitStepper(sol, { height: () => 0 })
const ship = createShip('earth', {
  position: { x: 6771000, y: 0, z: 0 },
  velocity: { x: 0, y: 7670, z: 0 },
})
const ticks = createTicks(ship, 21074220, step(), step(), createPilot(), 0)
const game = createProgression('sol', 1608)
const events: (string | Action)[] = []
const dispatch = (action: Action) => {
  events.push(action)
}
const input = createInput(canvas, dispatch, settings)
let panel: ReturnType<typeof createPhotoPanel> | undefined
let url = ''
const ready: PhotoSample = { phase: 'ready', width, height, notice: '' }
function clear() {
  panel?.dispose()
  panel = undefined
  URL.revokeObjectURL(url)
  url = ''
}
function open() {
  events.push('open')
  panel = createPhotoPanel(host, (command) => {
    events.push(command)
    if (command === 'close') {
      clear()
      canvas.focus()
    }
    if (command === 'capture') {
      panel!.update({ ...ready, phase: 'capturing' })
      URL.revokeObjectURL(url)
      url = ''
    }
  })
  panel.update(ready)
}
const hud = createHud(
  host,
  dispatch,
  !params.has('isolated'),
  () => 'offer',
  params.has('off') ? undefined : open,
)
hud.update({
  panel: 'flight',
  settings,
  flight: ticks.current(),
  view: 'cockpit',
  message: '',
  debug: null,
  journal: game.journal,
  scanProgress: 0,
})
canvas.focus()
const shutter = {
  events,
  keys: () => input.stats().keys,
  stats: () => panel?.stats(),
  measure() {
    const sample: PhotoSample = { ...ready, phase: 'preview', url }
    const start = performance.now()
    for (let i = 0; i < 3600; i++) panel!.update(sample)
    return { idle3600Ms: performance.now() - start, ...panel!.stats() }
  },
  get url() {
    return url
  },
  publish(kind = 'valid') {
    if (kind === 'error')
      return panel!.update({ ...ready, phase: 'error', notice: 'Camera unavailable. Try again.' })
    URL.revokeObjectURL(url)
    url = URL.createObjectURL(png)
    if (kind === 'revoked') URL.revokeObjectURL(url)
    panel!.update({
      ...ready,
      phase: 'preview',
      width: kind === 'wrong' ? 640 : width,
      ...(kind === 'missing' ? {} : { url }),
    })
  },
}
Object.assign(window, { shutter })
export type Shutter = typeof shutter
window.addEventListener('pagehide', () => {
  clear()
  hud.dispose()
  game.dispose()
  input.dispose()
})
