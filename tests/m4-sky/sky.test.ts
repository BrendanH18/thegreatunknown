import { afterEach, expect, test, vi } from 'vitest'
import { atmosphericDaylight } from '../../src/render/sky'
import { createGalacticLight } from '../../src/universe/galacticLight'
import { solarSystem } from '../../src/universe/sol'

const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
const air = earth.atmosphere!
const sunDistance = 149_597_870_700

function weight(elevation: number, altitude: number) {
  return atmosphericDaylight(
    earth,
    { x: -sunDistance * Math.sin(elevation), y: sunDistance * Math.cos(elevation), z: 0 },
    { x: earth.radius + altitude, y: 0, z: 0 },
  )
}

test('Earth points recover smoothly through sunset and the top of the atmosphere', () => {
  const dip = Math.acos(earth.radius / (earth.radius + air.scaleHeight))
  expect(weight(-0.3, 16)).toBe(0)
  expect(weight(0, 16)).toBe(0)
  expect(weight(dip / 2, 16)).toBeCloseTo(0.5)
  expect(weight(0.3, 16)).toBe(1)
  expect(weight(0.3, air.scaleHeight)).toBe(1)
  expect(weight(0.3, (air.top + air.scaleHeight) / 2)).toBeCloseTo(0.5)
  expect(weight(0.3, air.top)).toBe(0)
  expect(weight(0.3, 400000)).toBe(0)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('a cancelled or silent module worker cannot publish into the next light request', async () => {
  vi.useFakeTimers()
  const workers: StandIn[] = []
  class StandIn {
    constructor() {
      workers.push(this)
    }
    onmessage?: (event: { data: Float32Array }) => void
    postMessage() {}
    terminate = vi.fn()
  }
  vi.stubGlobal('Worker', StandIn)
  const light = createGalacticLight()
  const eye = { x: 0, y: 0, z: 0 }
  const stop = new AbortController()
  const first = light.request(eye, 256, stop.signal)
  await Promise.resolve()
  const late = workers[0]!.onmessage!
  stop.abort()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const second = light.request(eye)
  await Promise.resolve()
  late({ data: new Float32Array(256 * 128 * 4) })
  expect(light.stats().completed).toBe(0)
  vi.advanceTimersByTime(30000)
  await expect(second).rejects.toThrow(/timed out/)
  expect(workers).toHaveLength(2)
  for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce()
  light.dispose()
  expect(vi.getTimerCount()).toBe(0)
})
