import type { Renderer } from '../../src/core/contracts'
import { frameTimer, type FrameTimer, type Timing } from '../../src/render/frameTimer'

// Bound by the private probe build only. Keep the application's actual
// startup, simulation, viewport, offscreen targets and presentation.
export function observe(renderer: Renderer) {
  const draw = renderer.draw
  let timer: FrameTimer | undefined
  let frame = 0
  const samples: (Timing & { observed: number })[] = []
  renderer.draw = function (...args) {
    if (document.body.dataset.flight !== 'active') return draw.apply(this, args)
    if (frame === 0) timer = frameTimer(renderer)
    const measuring = frame < 12
    if (measuring) timer?.begin(frame)
    try {
      draw.apply(this, args)
    } finally {
      if (measuring) timer?.end()
    }
    const sample = timer?.read()
    if (sample) samples.push({ ...sample, observed: frame })
    frame++
    if (frame < 12 || (timer && samples.length < 12 && frame < 60)) return
    const stats = renderer.stats()
    document.body.dataset.observations = JSON.stringify({
      backend: renderer.backend,
      width: stats.width,
      height: stats.height,
      stars: stats.skyStars,
      earth: stats.earthStatus,
      draws: stats.draws,
      timer: !!timer,
      samples,
    })
    timer?.dispose()
    renderer.draw = draw
  }
}
