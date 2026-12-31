import { expect, it, onTestFinished, vi } from 'vitest'
import { createRandom, relativeState } from '../core'
import type { MapDecoder, Star, Voyage } from '../core/contracts'
import { createOrbitStepper } from '../physics'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { arrive } from './arrival'
import * as distant from './distant'
import { earthDecoder, transferWake } from './earthStream'
import { flightSky } from './sky'
import { createTicks } from './ticks'

function fixture(sample: Voyage['sample']) {
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const { ship, time } = arrive(earth, false)
  const stepper = () => createOrbitStepper(system, { height: () => 0 })
  const ticks = createTicks(ship, time, stepper(), stepper(), createPilot(), 0)
  const sky = flightSky({ sample }, createRandom(19))
  onTestFinished(() => {
    ticks.dispose()
    sky.dispose()
  })
  return { sky, flight: ticks.present(0) }
}

it('samples at the orbiting ship, excludes its own sun and keeps the batch through small movements', async () => {
  const batch: Star[] = []
  const sample = vi.fn<Voyage['sample']>().mockResolvedValue(batch)
  const { sky, flight } = fixture(sample)
  const state = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  relativeState(flight.primary.frame, flight.sources[0]!.frame, state)
  sky.observe(flight)
  expect(sample).toHaveBeenCalledWith(
    {
      x: state.position.x + flight.ship.position.x,
      y: state.position.y + flight.ship.position.y,
      z: state.position.z + flight.ship.position.z,
    },
    'sun',
    expect.any(AbortSignal),
  )
  expect(sky.changed()).toBe(false)
  await Promise.resolve()
  expect(sky.sample()).toBe(batch)
  expect(sky.changed()).toBe(true)
  expect(sky.changed()).toBe(false)
  // 0.03 light-years is well inside the 0.05 that this batch covers.
  const nudged = { ...flight.ship.position, x: 3e14 }
  sky.observe({
    ...flight,
    time: flight.time + 10000,
    ship: { ...flight.ship, position: nudged },
  })
  expect(sample).toHaveBeenCalledTimes(1)
  const remote = {
    ...flight,
    time: flight.time + 20000,
    ship: { ...flight.ship, position: { ...flight.ship.position, x: 1e16 } },
  }
  sky.observe(remote)
  expect(sample).toHaveBeenCalledTimes(2)
  await Promise.resolve()
  expect(sky.changed()).toBe(false)
})

it('discards late star batches after disposal, even from a provider ignoring abort', async () => {
  let finish!: (stars: readonly Star[]) => void
  const sample = vi.fn<Voyage['sample']>().mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const { sky, flight } = fixture(sample)
  sky.observe(flight)
  sky.observe(flight)
  expect(sample).toHaveBeenCalledTimes(1)
  sky.dispose()
  expect(sample.mock.calls[0]![2]!.aborted).toBe(true)
  finish([solarSystem().star])
  await Promise.resolve()
  expect(sky.stats()).toMatchObject({ generation: 0, failures: 0, scheduled: false })
  expect(sky.sample()).toHaveLength(0)
})

it('holds one optional Sol supplement until the next eligible frame', async () => {
  const rows = Float32Array.of(1, 2, 3, 4, 5772)
  const fetch = vi.spyOn(distant, 'distantStars').mockResolvedValue(rows)
  onTestFinished(() => {
    fetch.mockRestore()
  })
  const { sky, flight } = fixture(async () => [solarSystem().star])
  sky.observe(flight)
  sky.extend()
  expect(fetch).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(sky.changed()).toBe(true)
  sky.extend()
  sky.extend()
  await Promise.resolve()
  expect(sky.stats().distantBytes).toBe(rows.byteLength)
  expect(sky.changed()).toBe(false)
  expect(sky.distant()).toBeUndefined()
  sky.extend()
  expect(sky.changed()).toBe(true)
  expect(sky.distant()).toBe(rows)
  sky.extend()
  expect(sky.changed()).toBe(false)
  expect(fetch).toHaveBeenCalledOnce()
  sky.dispose()
  expect(sky.stats().distantBytes).toBe(0)
})

it('keeps the usable local field on optional failure and aborts retired requests', async () => {
  const fetch = vi
    .spyOn(distant, 'distantStars')
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce(new Float32Array(5))
  onTestFinished(() => {
    fetch.mockRestore()
  })
  const batch = [solarSystem().star]
  const { sky, flight } = fixture(async () => batch)
  sky.observe(flight)
  await Promise.resolve()
  sky.changed()
  sky.extend()
  await Promise.resolve()
  sky.extend()
  expect(sky.sample()).toBe(batch)
  expect(sky.stats()).toMatchObject({ failures: 0, retrying: false, distantUnavailable: true })
  expect(sky.changed()).toBe(false)
  expect(fetch).toHaveBeenCalledOnce()
  const next = fixture(async () => batch)
  next.sky.observe(next.flight)
  await Promise.resolve()
  next.sky.extend()
  next.sky.dispose()
  expect(fetch.mock.calls[1]![0].aborted).toBe(true)
  await Promise.resolve()
  next.sky.extend()
  expect(next.sky.distant()).toBeUndefined()
  expect(next.sky.stats().distantBytes).toBe(0)
})

function clock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  onTestFinished(() => {
    vi.useRealTimers()
  })
}

it('backs off a failed sample on wall time and retries without advancing a paused flight', async () => {
  clock()
  const sample = vi
    .fn<Voyage['sample']>()
    .mockRejectedValueOnce(new Error('No response'))
    .mockResolvedValue([])
  const { sky, flight } = fixture(sample)
  sky.observe(flight)
  await vi.advanceTimersByTimeAsync(1999)
  sky.observe(flight)
  expect(sample).toHaveBeenCalledTimes(1)
  expect(sky.stats().retrying).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  sky.observe(flight)
  await vi.advanceTimersByTimeAsync(0)
  expect(sky.stats()).toMatchObject({ generation: 1, failures: 1, retrying: false })
})

it('pauses through pending validation, wakes on an accepted row and ignores superseded leases', async () => {
  clock()
  let ready = false
  const wake = transferWake(() => ready)
  let clear!: () => void, fail!: (error: Error) => void
  wake.watch(
    new Promise<void>((resolve) => {
      clear = resolve
    }),
  )
  wake.watch(
    new Promise<void>((_, reject) => {
      fail = reject
    }),
  )
  clear()
  await Promise.resolve()
  expect(wake.needsDraw(true)).toBe(false)
  await vi.advanceTimersByTimeAsync(100)
  expect(wake.needsDraw(true)).toBe(false)
  ready = true
  await vi.advanceTimersByTimeAsync(32)
  expect(wake.needsDraw(true)).toBe(true)
  fail(new Error('Transfer refused'))
  await Promise.resolve()
  expect(wake.needsDraw(true)).toBe(true)
  expect(wake.needsDraw(true)).toBe(false)
  await vi.advanceTimersByTimeAsync(2100)
  expect(wake.needsDraw(true)).toBe(true)
  wake.dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('interrupts stalled worker requests and distinguishes retirement from a timeout', async () => {
  clock()
  const source: MapDecoder = {
    decode: (_layer, signal, _resolution, progress) =>
      new Promise((_, reject) => {
        progress!()
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
    stats: () => ({}),
    dispose: vi.fn(),
  }
  const decoder = earthDecoder(source, 50)
  const owner = new AbortController()
  const timeout = expect(decoder.decode('cloud', owner.signal)).rejects.toMatchObject({
    name: 'TimeoutError',
  })
  await vi.advanceTimersByTimeAsync(50)
  await timeout
  const cancel = expect(decoder.decode('cloud', owner.signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
  owner.abort()
  await cancel
  expect(decoder.stats().timedOut).toBe(1)
  expect(vi.getTimerCount()).toBe(0)
  decoder.dispose()
  expect(source.dispose).toHaveBeenCalledOnce()
})
