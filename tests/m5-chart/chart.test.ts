import { expect, it, vi } from 'vitest'
import { crop, galaxyLayer, opacity } from '../../src/ui/atlas/galaxy'
import { AtlasView, centre } from '../../src/ui/atlas/geometry'

function disc() {
  const view = new AtlasView()
  view.width = 800
  view.height = 600
  view.scale = 600 / 112000
  view.x = centre
  return view
}

it('registers Sol and the northern row through an off-centre zoom and a clipped pan', () => {
  const view = disc()
  expect(crop(view, 112000, 1024)).toMatchObject({ x: 100, y: 0, w: 600, h: 600 })
  const sol = view.screenX(0)
  expect(sol).toBeLessThan(400)
  view.zoom(3, sol - 400, 0)
  expect(view.screenX(0)).toBeCloseTo(sol)
  view.pan(20, 50)
  const rect = crop(view, 112000, 1024)!
  const pixel = 1024 * (0.5 - centre / 112000)
  expect(rect.x + ((pixel - rect.sx) * rect.w) / rect.sw).toBeCloseTo(sol + 20)
  expect(rect.y + ((256 - rect.sy) * rect.h) / rect.sh).toBeCloseTo(view.screenY(28000))
  view.pan(4000, 0)
  expect(crop(view, 112000, 1024)).toBeUndefined()
  expect([30, 4096, 8192, 16384, 32768, 112000].map(opacity)).toEqual([
    0,
    0,
    expect.closeTo(7 / 27),
    expect.closeTo(20 / 27),
    1,
    1,
  ])
})

it('defers local work, reuses a request, and discards superseded and disposed replies', async () => {
  const view = disc()
  const ctx = {} as CanvasRenderingContext2D
  const signals: AbortSignal[] = []
  const finish: (() => void)[] = []
  const schedule = vi.fn()
  const layer = galaxyLayer(schedule, (_, signal) => {
    signals.push(signal)
    return new Promise((_, reject) => finish.push(() => reject(Error('late failure'))))
  })
  view.scale = 10
  layer.draw(ctx, view, 0)
  view.scale = 0.01
  layer.draw(ctx, view, undefined)
  layer.draw(ctx, view, -1)
  expect(signals).toHaveLength(0)
  layer.draw(ctx, view, 0)
  view.pan(50, 20)
  layer.draw(ctx, view, 0)
  layer.draw(ctx, view, 1)
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false])
  finish[0]!()
  await Promise.resolve()
  expect(layer.stats.galaxyState).toBe('loading')
  layer.dispose()
  layer.dispose()
  expect(signals[1]!.aborted).toBe(true)
  finish[1]!()
  await Promise.resolve()
  layer.draw(ctx, view, 2)
  expect(signals).toHaveLength(2)
  expect(schedule).not.toHaveBeenCalled()
  expect(layer.stats).toMatchObject({ galaxyState: 'idle', galaxyBytes: 0 })
})

it('keeps a failed worker from retrying on each view change', async () => {
  const schedule = vi.fn()
  const load = vi.fn(async () => {
    throw Error('worker unavailable')
  })
  const layer = galaxyLayer(schedule, load)
  const ctx = {} as CanvasRenderingContext2D
  layer.draw(ctx, disc(), 42)
  await Promise.resolve()
  layer.draw(ctx, disc(), 42)
  expect(layer.stats.galaxyState).toBe('failed')
  expect(schedule).toHaveBeenCalledOnce()
  expect(load).toHaveBeenCalledOnce()
  layer.dispose()
})
