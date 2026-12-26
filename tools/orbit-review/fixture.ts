/// <reference types="vite/client" />
import { createJobs, createRandom, defaultSettings } from '../../src/core'
import { createPlay } from '../../src/flight/play'
import { solarSystem } from '../../src/universe'
import { capture, epoch } from '../../src/physics/lunar.fixture'

// Hold flight at the campaign insertion. Use the actual player, menu,
// paused forecast and action handling without the renderer or any test hook
// in the shipped game. The probe enters the W4 burns through the editor.
const jobs = createJobs((domain) =>
  domain === 'stars'
    ? new Worker(new URL('../../src/workers/stars.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('../../src/workers/terrain.worker.ts', import.meta.url), {
        type: 'module',
      }),
)
const play = createPlay({
  jobs,
  canvas: document.querySelector('canvas')!,
  root: document.querySelector('main')!,
  settings: defaultSettings(),
  qualityNotice: () => '',
  isolated: false,
  automated: false,
  system: solarSystem(),
  seed: 408,
  random: createRandom(408),
  diagnostics: () => ({}),
})
play.activate()
play.dispatch({ type: 'target', id: 'moon' })
const timings: number[] = []
function draw() {
  const start = performance.now()
  const session = play.update(1, 1 / 60)
  if (session.planner?.state === 'ready') timings.push(performance.now() - start)
  requestAnimationFrame(draw)
}
Object.assign(window, { review: { capture, epoch, timings, read: play.read } })
addEventListener('pagehide', () => {
  play.dispose()
  jobs.dispose()
})
draw()
