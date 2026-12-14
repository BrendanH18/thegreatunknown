/* global document, window, performance */
import {
  ACESFilmicToneMapping,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'
import { createRandom } from '../../src/core'
import { arrive, createCamera } from '../../src/flight/arrival'
import { createEphemeris, describe } from '../../src/physics'
import { createWorldFactory } from '../../src/planet'
import { au, sample } from '../../src/render/precision/route'
import { targetSamples } from '../../src/render/admission'
import { createTargets, limits } from '../../src/render/targets'
import { createViewport } from '../../src/render/viewport'
import { solarSystem } from '../../src/universe'

const canvas = document.querySelector('canvas')
const gpu = new WebGPURenderer({
  canvas,
  depth: false,
  logarithmicDepthBuffer: true,
  forceWebGL: window.location.search === '?webgl2',
})
gpu.toneMapping = ACESFilmicToneMapping
gpu.shadowMap.enabled = true
gpu.setClearColor(0x080f1c, 1)
await gpu.init()
const targets = createTargets(gpu)
const { msaa } = limits(gpu)
const backend = gpu.coordinateSystem === WebGPUCoordinateSystem ? 'webgpu' : 'webgl2'
// Trace W5 base-level writes independently of the viewport ledger. These
// are the fixture's only 2:1 maps with a width of at least 2048.
const writes = []
function trace(object, key, dimensions) {
  const original = object[key]
  object[key] = function (...args) {
    const start = performance.now()
    const result = original.apply(this, args)
    const callMs = performance.now() - start
    const [width, height, format] = dimensions(...args)
    if (width >= 2048 && width === height * 2) {
      const bytes = width * height * (format === 'r8unorm' || format === 6403 ? 1 : 4)
      writes.push({ key, width, height, format, bytes, callMs })
    }
    return result
  }
}
if (backend === 'webgpu') {
  const queue = gpu.backend.device.queue
  trace(queue, 'writeTexture', (dst, _, layout, size) => [
    size.width,
    size.height,
    dst.texture.format,
  ])
  trace(queue, 'copyExternalImageToTexture', (_, dst, size) => [
    size.width,
    size.height,
    dst.texture.format,
  ])
} else {
  trace(gpu.getContext(), 'texSubImage2D', (_, level, x, y, w, h, format) => [w, h, format])
}
const camera = new PerspectiveCamera(51, 16 / 9, 0.02, 1e14)
const scene = new Scene()
const system = solarSystem()
const tree = createEphemeris(system)
const primary = tree.sources.find((s) => s.body.id === 'earth')
const { ship, time } = arrive(primary.body, false)
tree.sample(time)
const { session } = sample(400000)
Object.assign(session.flight, { ship, time, primary, sources: tree.sources })
describe(ship, primary.body.mu, session.flight.orbit)
const pose = createCamera(tree, ship)
const random = createRandom(1)
const stars = [{ ...system.star, position: new Vector3(1e17, 0, 0) }]
const factory = createWorldFactory()
let globe
let earthLoads = 0
let earthReleases = 0
let wallMs = 0
const view = createViewport(
  scene,
  camera,
  (body, settings) => {
    if (body.id === 'plate') {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(1_200_000), 3))
      const root = new Mesh(geometry, new MeshBasicNodeMaterial())
      return {
        root,
        update() {},
        stats: () => ({}),
        dispose() {
          geometry.dispose()
          root.material.dispose()
        },
      }
    }
    const visual = factory(body, settings)
    if (body.id === 'earth') {
      globe = visual
      earthLoads++
      return {
        ...visual,
        dispose() {
          earthReleases++
          visual.dispose()
        },
      }
    }
    return visual
  },
  { belt: system.belt, random: random.fork('belt/sun') },
  { random, sample: () => stars },
)
const fence = new Uint8Array(4)
async function draw({
  preset = 'high',
  position = 'hero',
  width = 800,
  turn = 0,
  elapsedMs = 1000 / 60,
}) {
  writes.length = 0
  wallMs += elapsedMs
  session.view = position === 'seat' ? 'cockpit' : 'chase'
  session.settings.preset = preset
  const height = Math.round((width * 9) / 16)
  if (canvas.width !== width) {
    targets.resize(width, height)
    gpu.setSize(width, height)
    view.resize(height)
  }
  const eye = pose(ship, session.view, camera.aspect, 51, 0, 0)
  if (position === 'far') {
    eye.position.setLength(au)
    eye.attitude.setFromUnitVectors(
      new Vector3(0, 0, -1),
      eye.position.clone().normalize().negate(),
    )
  } else if (turn) {
    const away = new Quaternion()
      .setFromUnitVectors(
        new Vector3(0, 0, -1).applyQuaternion(eye.attitude),
        eye.position.clone().normalize(),
      )
      .multiply(eye.attitude)
    eye.attitude.slerp(away, turn)
  }
  session.flight.sources = tree.sources
  if (position === 'denied') {
    const plate = sample(0).session.flight.sources[2]
    const centre = new Vector3(0, -0.4, -0.1).applyQuaternion(eye.attitude).add(eye.position)
    session.flight.sources = [
      ...tree.sources,
      { ...plate, frame: { ...plate.frame, parent: eye.frame, position: centre } },
    ]
  }
  const start = performance.now()
  const samples = targetSamples(preset, width, height, msaa)
  targets.configure(samples)
  view.update(session, eye, height, height, samples, wallMs)
  targets.render(scene, camera)
  const submitMs = performance.now() - start
  if (backend === 'webgpu') await gpu.backend.device.queue.onSubmittedWorkDone()
  else {
    const gl = gpu.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, fence)
    if (gl.getError()) throw new Error('WebGL readback failed')
  }
  return {
    backend,
    wallMs,
    turn,
    earthLoads,
    earthReleases,
    writes,
    mapUploadBytes: writes.reduce((bytes, w) => bytes + w.bytes, 0),
    submitMs,
    fencedMs: performance.now() - start,
    ...view.stats(),
    earth: globe.stats(),
    three: { ...gpu.info.memory },
  }
}
async function dispose() {
  targets.dispose()
  view.dispose()
  const before = { ...gpu.info.memory }
  await gpu.dispose()
  return {
    ...view.stats(),
    earthLoads,
    earthReleases,
    before,
    after: { ...gpu.info.memory },
    children: scene.children.length,
  }
}
window.fixture = { draw, status: () => globe.stats().status, dispose }
