import { Quaternion, Vector3 } from 'three/webgpu'
import { afterEach, expect, it, vi } from 'vitest'
import { createEphemeris } from '../physics/ephemeris'
import { sample } from '../render/precision/route'
import { solarSystem } from '../universe'
import { arrive, createCamera } from './arrival'
import { orbitFraming } from './orbitFraming'

const system = solarSystem()
const earth = system.bodies.find((body) => body.id === 'earth')!
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function phone(width: number, height: number) {
  let resize!: () => void
  const disconnect = vi.fn()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect = disconnect
    },
  )
  const life = new AbortController()
  const canvas = { getBoundingClientRect: () => ({ width, height, top: 0 }) } as HTMLCanvasElement
  const deck = { top: 0 }
  const bounds = { height, top: 0 }
  const hud = {
    getBoundingClientRect: () => bounds,
    querySelector: () => ({ getBoundingClientRect: () => deck }),
  }
  const root = { querySelector: () => hud } as unknown as HTMLElement
  const read = orbitFraming(root, canvas, life.signal)
  function layout(available: number, footer: number) {
    bounds.height = available
    deck.top = footer
    resize()
  }
  return { layout, read, life, disconnect }
}

// CSS heights and the first visible instrument row from real phone flights.
// At 320 the thermal text and Controls flank an open lane above Target.
it.each([
  [320, 480, 480, 295, 357],
  [320, 480, 392, 202, 266],
  [320, 480, 480, 308, 316],
  [360, 568, 480, 308, 316],
  [375, 667, 579, 387, 401],
  [390, 844, 756, 557, 526],
])(
  'keeps the chase hull clear at %i × %i with %i available and footer at %i',
  (width, height, available, footer, bottom) => {
    const { read, layout } = phone(width, height)
    layout(available, footer)
    const { ship } = arrive(earth, false)
    const camera = createCamera(createEphemeris(system), ship)
    const aspect = width / height
    const eye = new Vector3().copy(camera(ship, 'chase', aspect, 51, 0, 0).position)
    const flight = { ...sample(400_000).session.flight, ship, paused: available < height }
    const pose = camera(ship, 'chase', aspect, 51, 0, 0, undefined, false, flight, read(false))
    expect(pose.position).toEqual(eye)
    expect(pose.fov).toBe(51)
    const inverse = new Quaternion().copy(pose.attitude).invert()
    const focal = height / (2 * Math.tan((pose.fov * Math.PI) / 360))
    for (const sign of [-1, 1]) {
      for (const point of [
        new Vector3(0.64, 3, -1),
        new Vector3(0.6 * sign, 0.24, -8.6),
        new Vector3(8.6 * sign, 1.8, 2.4),
        new Vector3(8.6 * sign, 0.7, 5.6),
        new Vector3(4 * sign, -1.4, 4.72),
      ]) {
        point.applyQuaternion(ship.attitude).add(ship.position).sub(eye).applyQuaternion(inverse)
        const x = width / 2 - (focal * point.x) / point.z
        const y = height / 2 + (focal * point.y) / point.z
        expect(y).toBeGreaterThan(available / 2 + 8)
        expect(y).toBeLessThan(bottom)
        if (width === 320 && x < 116) {
          if (available === 392) expect(y).toBeGreaterThan(footer + 18)
          else expect(y).toBeLessThan(footer)
        }
      }
    }
  },
)

it('eases a pause and an immediate reversal, settles exactly and honours reduced motion', () => {
  const timer = vi.spyOn(performance, 'now').mockReturnValue(0)
  const { layout, read, life, disconnect } = phone(375, 667)
  layout(667, 475)
  const live = read(false)
  layout(579, 387)
  expect(read(false)).toBe(live)
  timer.mockReturnValue(100)
  const halfway = read(false)
  expect(halfway).toBeLessThan(live)
  layout(667, 475)
  expect(read(false)).toBe(halfway)
  timer.mockReturnValue(400)
  expect(read(false)).toBe(live)
  layout(579, 387)
  const paused = read(true)
  expect(paused).toBeLessThan(halfway)
  expect(read(false)).toBe(paused)
  life.abort()
  expect(disconnect).toHaveBeenCalledOnce()
})

it('leaves larger displays and the terrain camera alone', () => {
  const tablet = phone(768, 1024)
  tablet.layout(936, 700)
  expect(tablet.read(false)).toBe(1)
  const { ship } = arrive(earth, false)
  const camera = createCamera(createEphemeris(system), ship)
  const flight = { ...sample(1_000).session.flight, ship }
  const pose = camera(ship, 'chase', 0.55, 51, 0, 0, undefined, false, flight)
  const eye = new Vector3().copy(pose.position)
  const aim = new Quaternion().copy(pose.attitude)
  camera(ship, 'chase', 0.55, 51, 0, 0, undefined, false, flight, 0.5)
  expect(pose.position).toEqual(eye)
  expect(pose.attitude).toEqual(aim)
})

it('keeps the original bearing for Frame, cockpit, photos, landing and landscape', () => {
  const { ship, time } = arrive(earth, false)
  const tree = createEphemeris(system)
  tree.sample(time)
  const plain = createCamera(tree, ship)
  const adjusted = createCamera(tree, ship)
  const frame = { id: 'moon', revision: 1 }
  // Frame borrows screen up from the previous draw, including after a tilt.
  plain(ship, 'chase', 0.55, 70, 0.1, -0.2)
  adjusted(ship, 'chase', 0.55, 70, 0.1, -0.2, undefined, false, undefined, 0.5)
  for (const [view, aspect, target, landing] of [
    ['chase', 0.55, frame, false],
    ['cockpit', 0.55, undefined, false],
    ['photo', 0.55, undefined, false],
    ['chase', 0.55, undefined, true],
    ['chase', 1.6, undefined, false],
  ] as const) {
    const before = plain(ship, view, aspect, 70, 0.1, -0.2, target, landing)
    const after = adjusted(ship, view, aspect, 70, 0.1, -0.2, target, landing, undefined, 0.5)
    expect(after.position).toEqual(before.position)
    expect(after.attitude).toEqual(before.attitude)
  }
})
