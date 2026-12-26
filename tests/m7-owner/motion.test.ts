import { readFileSync } from 'node:fs'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { Job } from '../../src/core/contracts'
import type { Command, Preferences } from '../../src/observatory/contracts'
import { createOwner } from '../../src/observatory/owner'
import { starsJob } from '../../src/universe/stars.worker'

const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
const resize = vi.hoisted(() => vi.fn())
const pendingDraw = vi.hoisted(() => vi.fn(() => false))
const clearFirst = vi.hoisted(() => vi.fn())
vi.mock('../../src/observatory/renderer', () => ({
  optics: () => ({
    get: async () => ({}),
    check() {},
    resize,
    firstDraw() {},
    pending: pendingDraw,
    clearFirst,
    backend: () => 'test',
    dispose() {},
  }),
}))

// Drive the production owner and target selection with a controlled display
// clock. Record the seconds actually received by each instrument draw.
async function mount(preset: Preferences['preset'], reducedMotion = false, system = false) {
  const media = Object.assign(new EventTarget(), { matches: system })
  const canvas = Object.assign(new EventTarget(), { style: {} })
  const page = Object.assign(new EventTarget(), { hidden: false, createElement: () => canvas })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: () => media }))
  vi.stubGlobal('fetch', async () => new Response(catalogue))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  const pending = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
    pending.set(id, draw)
    return id++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
  function tick(ms: number) {
    if (pending.size !== 1) throw Error('Expected a single pending animation frame')
    const draw = pending.values().next().value!
    pending.clear()
    draw(ms)
  }
  const seconds: number[] = []
  const zooms: number[] = []
  const retire = vi.fn()
  let send!: (command: Command) => void
  const owner = createOwner(
    {} as HTMLElement,
    { preset, reducedMotion, palette: 'standard' },
    { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose: vi.fn() },
    vi.fn(),
    (_host, _canvas, dispatch) => {
      send = dispatch
      return { update: vi.fn(), dispose: vi.fn() }
    },
    async (key) => async () => ({
      caption: key,
      moving: key !== 'nebula',
      draw(view) {
        seconds.push(view.seconds)
        zooms.push(view.zoom)
      },
      dispose: retire,
    }),
    'hole',
    vi.fn(),
  )
  onTestFinished(() => {
    owner.dispose()
    vi.unstubAllGlobals()
  })
  const opening = () => vi.waitFor(() => expect(pending.size).toBe(1), { interval: 1 })
  await opening()
  return { owner, pending, tick, send, seconds, zooms, media, page, canvas, retire, opening }
}

it.each(['high', 'ultra'] as const)('draws every rounded 60 Hz callback on %s', async (preset) => {
  const { tick, seconds } = await mount(preset)
  for (let i = 0; i <= 60; i++) tick(100 + Math.round((i * 1000) / 60))
  expect(seconds).toHaveLength(61)
  expect(seconds.at(-1)).toBeCloseTo(1, 10)
})

it.each([90, 120, 144, 240])('holds 60 draws/s across a rounded %i Hz stream', async (hz) => {
  const { tick, seconds } = await mount('high')
  for (let i = 0; i <= 5 * hz; i++) tick(Math.round((i * 1000) / hz))
  expect(seconds).toHaveLength(301)
  expect(seconds.at(-1)).toBeCloseTo(5, 10)
})

it('uses elapsed time across skipped callbacks and stalls without a catch-up burst', async () => {
  const { tick, seconds } = await mount('ultra')
  for (const ms of [0, 8, 17, 25, 2023, 2024, 2031, 2040]) tick(ms)
  expect(seconds.map((s) => Math.round(1000 * s))).toEqual([0, 17, 2023, 2040])
})

it('waits only on autoplay while the first draw drains and still accepts input', async () => {
  const { owner, tick, send, seconds } = await mount('high')
  tick(0)
  pendingDraw.mockReturnValueOnce(true).mockReturnValueOnce(true)
  tick(17)
  tick(34)
  tick(50)
  expect(seconds).toEqual([0, 0.05])
  send({ type: 'aim', aim: { x: 0, y: 0, zoom: 2, alternate: false } })
  pendingDraw.mockClear()
  tick(54)
  expect(pendingDraw).not.toHaveBeenCalled()
  expect(seconds).toHaveLength(3)
  clearFirst.mockClear()
  owner.dispose()
  expect(clearFirst).toHaveBeenCalledOnce()
})

it('redraws a fresh capture immediately and preserves dirty input when motion stops', async () => {
  const { tick, send, canvas, media, pending, seconds, zooms } = await mount('high')
  const drawn = vi.fn()
  canvas.addEventListener('observatory-draw', drawn)
  tick(0)
  tick(4)
  const aim = { x: 0, y: 0, zoom: 1, alternate: false }
  send({ type: 'aim', aim })
  tick(8)
  tick(17)
  send({ type: 'aim', aim: { ...aim, zoom: 2 } })
  media.matches = true
  media.dispatchEvent(new Event('change'))
  tick(21)
  expect(seconds).toEqual([0, 0.008, 0.008])
  expect(zooms).toEqual([1, 1, 2])
  expect(drawn).toHaveBeenCalledTimes(3)
  expect(pending.size).toBe(0)
})

it('cancels even a zero-valued frame handle when closed before first draw', async () => {
  const { owner, pending, retire } = await mount('high')
  window.dispatchEvent(new Event('resize'))
  expect(pending.size).toBe(1)
  owner.dispose()
  expect(pending.size).toBe(0)
  expect(retire).toHaveBeenCalledOnce()
})

it.each(['low', 'medium'] as const)('preserves the 24 Hz gate on %s', async (preset) => {
  const { tick, seconds } = await mount(preset)
  for (const ms of [0, 17, 33, 41, 42]) tick(ms)
  expect(seconds).toEqual([0, 0.042])
})

it('honours dirty redraws, then keeps Dark sky and other targets on their own cadence', async () => {
  const { owner, pending, tick, send, seconds, retire, opening } = await mount('high')
  tick(0)
  send({ type: 'aim', aim: { x: 0, y: 0, zoom: 1, alternate: true } })
  for (const ms of [4, 21, 37, 46]) tick(ms)
  expect(seconds).toHaveLength(3)
  send({ type: 'select', key: 'sun' })
  expect(pending.size).toBe(0)
  await opening()
  for (const ms of [50, 67, 83, 92]) tick(ms)
  expect(seconds.slice(3)).toEqual([0, 0.042])
  send({ type: 'select', key: 'nebula' })
  await opening()
  tick(100)
  expect(pending.size).toBe(0)
  send({ type: 'select', key: 'hole' })
  await opening()
  tick(110)
  tick(126)
  expect(seconds.slice(-2)).toEqual([0, 0.016])
  owner.dispose()
  window.dispatchEvent(new Event('resize'))
  expect(retire).toHaveBeenCalledTimes(4)
  expect(pending.size).toBe(0)
})

it('freezes on pause and hide, coalesces resize and starts fresh on return', async () => {
  const { tick, pending, send, seconds, page } = await mount('high')
  tick(0)
  tick(17)
  send({ type: 'motion', playing: false })
  tick(20)
  expect(pending.size).toBe(0)
  resize.mockClear()
  window.dispatchEvent(new Event('resize'))
  window.dispatchEvent(new Event('resize'))
  tick(21)
  expect(resize).toHaveBeenCalledOnce()
  expect(pending.size).toBe(0)
  send({ type: 'motion', playing: true })
  tick(3000)
  tick(3016)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('resize'))
  expect(pending.size).toBe(0)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  tick(9000)
  tick(9017)
  expect(seconds.map((s) => Math.round(s * 1000))).toEqual([0, 17, 17, 17, 17, 33, 33, 50])
})

it.each(['user', 'system'])(
  'starts still with %s reduced motion until explicit play',
  async (via) => {
    const { owner, tick, send, media, pending } = await mount(
      'high',
      via === 'user',
      via === 'system',
    )
    tick(100)
    expect(owner.stats()).toMatchObject({ phase: 'ready', playing: false, seconds: 0 })
    expect(pending.size).toBe(0)
    media.matches = false
    media.dispatchEvent(new Event('change'))
    expect(pending.size).toBe(0)
    send({ type: 'motion', playing: true })
    tick(1000)
    tick(1017)
    media.matches = true
    media.dispatchEvent(new Event('change'))
    expect(owner.stats()).toMatchObject({ playing: false, seconds: 0.017 })
    expect(pending.size).toBe(0)
  },
)
