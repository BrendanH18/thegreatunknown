import {
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { createJobs, createRandom } from '../../src/core'
import type { CameraPose, Session, Subsystem } from '../../src/core/contracts'
import { createWorldFactory } from '../../src/planet'
import { createRenderer } from '../../src/render'
import { au, radius, sample } from '../../src/render/precision/route'
import { excursion, inspect } from '../../tests/precision/oracle'
import { ground, groundControls } from '../../tests/precision/ground'
import { orbit } from './orbit'

const width = innerWidth,
  height = innerHeight
const canvas = document.querySelector('canvas')!
const buffer = document.createElement('canvas')
buffer.width = width
buffer.height = height
const ctx = buffer.getContext('2d', { willReadFrequently: true })!
const seed = 1
const jobs = createJobs(() => {
  throw new Error('Unexpected worker')
})
const worlds = createWorldFactory(jobs, createRandom(seed).fork('worlds'))
let earth: Subsystem
const local = new Vector3()
const rotation = new Quaternion()
let fault = ''
const orbital = location.search === '?orbit'
const renderer = await createRenderer(canvas, (body, settings) => {
  if (body.id !== 'plate') {
    const world = worlds(body, settings)
    if (body.id === 'earth') {
      earth = world
      if (!orbital) {
        const markers = [10, 1000, 5000, 400000].map((range) => {
          const size = range * 0.04
          const mark = new Mesh(
            new PlaneGeometry(size, size),
            new MeshBasicNodeMaterial({ color: 0x00ff36 }),
          )
          mark.position.set(0.22 * range, 0.15 * range, radius + 0.01 * range)
          world.root.add(mark)
          return mark
        })
        return {
          ...world,
          dispose() {
            for (const mark of markers) {
              mark.geometry.dispose()
              mark.material.dispose()
            }
            world.dispose()
          },
        }
      }
    }
    return world
  }
  const root = new Group(),
    target = new Group()
  root.add(target)
  function patch(w: number, x: number, color: number) {
    const mesh = new Mesh(new PlaneGeometry(w, 0.5), new MeshBasicNodeMaterial({ color }))
    mesh.position.x = x
    target.add(mesh)
    return mesh
  }
  const left = patch(0.25, -0.125, 0xff7500),
    right = patch(0.25, 0.125, 0xff7500)
  const rear = patch(0.5, 0, 0x0022ff)
  rear.renderOrder = 10
  return {
    root,
    stats: () => ({}),
    update(camera) {
      target.quaternion.copy(rotation)
      local.copy(camera).applyQuaternion(rotation.clone().invert())
      rear.position.z = fault === 'depth' ? 0.001 : -0.001
      right.position.x = fault === 'seam' ? 0.16 : 0.125
    },
    dispose() {
      for (const mesh of [left, right, rear]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
})
renderer.resize(width, height, 1)
void renderer.lost.then((reason) => {
  throw new Error(reason)
})
const preset = width < 500 ? 'low' : 'medium'
const focal = (height * Math.sqrt(3)) / 2
const heights = excursion(focal)
const rows: unknown[] = []
const stills: Record<string, string> = {}
const strip = document.createElement('canvas')
strip.width = 17 * 32
strip.height = 64
let previous = 0
let anchor = '',
  rebases = 0
const origin = new Vector3()
function record(
  session: Session,
  pose: CameraPose,
  x: number,
  y: number,
  dt: number,
  h?: number,
  orbit = {},
) {
  const start = performance.now()
  renderer.draw(session, pose, dt)
  if (renderer.backend === 'webgl2' && canvas.getContext('webgl2')!.getError())
    throw new Error('WebGL error')
  const { backend, details, points, earthDetail, submitMs, draws, antiAliasing } = renderer.stats()
  if (anchor !== pose.frame.id || origin.distanceTo(pose.position) >= 1000) {
    anchor = pose.frame.id
    origin.copy(pose.position)
    rebases++
  }
  if (rebases !== renderer.stats().rebases) throw new Error('Unexpected rebase at ' + h)
  ctx.drawImage(canvas, 0, 0)
  const image = ctx.getImageData(0, 0, width, height)
  const drawAndCopyMs = performance.now() - start
  const result = inspect(image, pose.fov, x, y, h)
  const localError = local.distanceTo(new Vector3(-x, -y, 4))
  if (result.px !== undefined) {
    const col = 20 - result.px * 2
    if (col >= -0.001 && col <= 16.001 && Math.abs(col - Math.round(col)) < 1e-6) {
      strip
        .getContext('2d')!
        .drawImage(
          buffer,
          Math.round(result.cx) - 16,
          height / 2 - 16,
          32,
          32,
          Math.round(col) * 32,
          rows.length < heights.length / 2 ? 0 : 32,
          32,
          32,
        )
    }
  }
  rows.push({
    h,
    seed: session.journal.seed,
    maps: earth.stats().status,
    ground: h !== undefined && h <= 10.1 ? ground(image, h, focal) : undefined,
    ...orbit,
    backend,
    details,
    points,
    earthDetail,
    antiAliasing,
    draws,
    submitMs,
    drawAndCopyMs,
    interval: previous ? start - previous : null,
    frame: anchor,
    rebases,
    time: session.flight.time,
    localError,
    ...result,
  })
  previous = start
  if (rows.length % 100 === 0) console.info('draws', draws, h, JSON.stringify(result))
}
function sweep(h: number, i: number, warm = false) {
  const { session, pose } = sample(h)
  const { flight } = session
  const plate = flight.sources[2]!
  const phase = Math.min(i, heights.length - 1 - i) * 0.047
  const x = -0.65 + 0.16 * Math.sin(phase),
    y = -1.28 + 0.12 * Math.cos(phase)
  rotation.copy(pose.attitude)
  const position = new Vector3(x + (fault === 'shift' ? 0.03 : 0), y, -4).applyQuaternion(rotation)
  const sources = [
    flight.sources[0]!,
    flight.primary,
    {
      ...plate,
      body: { ...plate.body, pole: { x: 0, y: 0, z: 1 } },
      frame: { ...plate.frame, position },
    },
  ]
  const ship = {
    ...flight.ship,
    frameId: 'earth',
    position: new Vector3()
      .copy(flight.primary.body.pole)
      .multiplyScalar(radius + 30)
      .add(flight.ship.position),
  }
  const scene: Session = {
    ...session,
    view: 'photo',
    settings: { ...session.settings, preset },
    flight: { ...flight, sources, ship, time: 42 + i / 60, paused: false },
  }
  if (warm) {
    renderer.draw(scene, pose, 0)
    anchor = pose.frame.id
    origin.copy(pose.position)
    rebases++
    return
  }
  record(scene, pose, x, y, 1 / 60, h)
  if (!fault && h === 10 && i > 0) stills.return = buffer.toDataURL()
  if (!fault && (h === 10 || h === 7e6 || h === 384400000 || h === au))
    stills[h] ??= buffer.toDataURL()
}
async function ready() {
  for (let i = 0; i < 600; i++) {
    if (earth.stats().status === 'ready') return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('Missing Earth maps')
}
async function run() {
  try {
    if (orbital) {
      const flight = orbit(width / height, preset, (session, pose, x, y, dt, stats) => {
        rotation.copy(pose.attitude)
        record(session, pose, x, y, dt, undefined, stats)
      })
      try {
        flight.frame(0)
        await ready()
        for (let i = 1; i <= 48; i++) {
          flight.frame(i * 12.5)
          if (i === 22) stills.orbit = buffer.toDataURL()
        }
        return { rows, stills }
      } finally {
        flight.dispose()
      }
    }
    sweep(10, 0, true)
    await ready()
    for (const [i, h] of heights.entries()) {
      sweep(h, i)
      // Force cold reacquisition even on engines that cross the band in <5s.
      if (h === au) await new Promise((resolve) => setTimeout(resolve, 5100))
      if (earth.stats().status === 'loading') await ready()
      if (i % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    }
    stills.fade = strip.toDataURL()
    const control: Record<string, unknown> = {
      ground: groundControls(ctx.getImageData(0, 0, width, height), focal),
    }
    for (fault of ['shift', 'depth', 'seam']) {
      sweep(10, 0)
      control[fault] = rows.pop()
    }
    return { width, height, seed, rows, stills, control }
  } finally {
    renderer.dispose()
    jobs.dispose()
  }
}
Object.assign(window, { run })
