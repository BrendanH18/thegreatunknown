// Boat-only composition. No catalogue dependency in W2 or the application entry.
/* global document, innerWidth, innerHeight, window, performance, requestAnimationFrame */
import {
  ACESFilmicToneMapping,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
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
import { createSky } from '../../src/render/sky'
import { createRenderer } from '../../src/render'
import { solarSystem } from '../../src/universe'
import { loadCatalogue } from '../../src/universe/catalogue'
import { density } from '../../src/universe/density'

const random = createRandom(502)
const pc = 3.085677581491367e16
const centre = new Vector3(-0.05487556, -0.99382138, -0.09647663)
const north = new Vector3(-0.86766615, -0.00035159, 0.49714719)
const along = new Vector3().crossVectors(north, centre)
const system = solarSystem()
const catalogue = await loadCatalogue(system.star)
const batch = []
for (let i = -10; i < 10; i++)
  for (let j = -10; j < 10; j++)
    for (let k = -10; k < 10; k++)
      for (const star of catalogue.cell(i, j, k)) if (star.id !== 'sun') batch.push(star)
const hyg = batch.length
// Bright-tracer sample outside the catalogue sphere. Bias toward giants
// and young associations in the plane, using W3's thin-disc envelope.
const draw = random.fork('sample').next
while (batch.length < 16384) {
  const x = 1400 * (draw() - 0.5),
    y = 1400 * (draw() - 0.5),
    z = 1400 * (draw() - 0.5)
  const d = Math.hypot(x, y, z)
  if (d < 31 || d > 700 || draw() > 10 * density(8200 - x, y, z).thin) continue
  const blue = draw() < 0.65
  if (blue && draw() > Math.exp(-Math.abs(z) / 80)) continue
  const position = centre
    .clone()
    .multiplyScalar(x)
    .addScaledVector(along, y)
    .addScaledVector(north, z)
    .multiplyScalar(pc)
  batch.push({
    ...system.star,
    id: 'sample/' + batch.length,
    position,
    absoluteMagnitude: draw() * 3 - 2.5,
    temperature: blue ? 7000 + draw() * 9000 : 3800 + draw() * 2000,
  })
}

const canvas = document.querySelector('canvas')
const isolated = document.createElement('canvas')
isolated.style.display = 'none'
document.body.append(isolated)
const gpu = new WebGPURenderer({
  canvas: isolated,
  antialias: true,
  logarithmicDepthBuffer: true,
  forceWebGL: window.location.search === '?gl',
})
gpu.toneMapping = ACESFilmicToneMapping
gpu.shadowMap.enabled = true
await gpu.init()
gpu.setSize(innerWidth, innerHeight)
const backend = gpu.coordinateSystem === WebGPUCoordinateSystem ? 'gpu' : 'gl'
const camera = new PerspectiveCamera(51, innerWidth / innerHeight, 0.02, 1e14)
const space = new Scene()
const deepSky = createSky(space, random)
deepSky.setStars(batch)
const tree = createEphemeris(system)
const sun = tree.sources[0]
const earth = tree.sources.find((s) => s.body.id === 'earth')
const { session } = sample(400000)
session.settings.preset = innerWidth < 600 ? 'low' : 'high'
const pose = createCamera(tree, arrive(earth.body, false).ship)
let world
const empty = []
let current = empty
const factory = createWorldFactory()
const renderer = await createRenderer(
  canvas,
  (body, settings) => {
    const visual = factory(body, settings)
    if (body.id === 'earth') world = visual
    return visual
  },
  { belt: system.belt, random: random.fork('belt/sun') },
  { random: random.fork('sky'), sample: () => current },
)
renderer.resize(innerWidth, innerHeight, 1)
renderer.lost.then((reason) => {
  throw new Error(reason)
})
const observer = new Vector3()
const mask = new Mesh(new PlaneGeometry(au / 16, au / 16), new MeshBasicNodeMaterial({ color: 0 }))
mask.position.z = -au
space.add(mask)

function flight(name) {
  current = name.endsWith('empty') ? empty : batch
  const day = name === 'day' || name === 'nadir'
  const { ship, time } = arrive(earth.body, day)
  tree.sample(time)
  Object.assign(session.flight, { ship, time, sources: tree.sources, primary: earth })
  session.view = name === 'cockpit' ? 'cockpit' : 'chase'
  let view
  const location = name.split('-')[0]
  if (['belt', 'inside', 'remote', 'sun'].includes(location)) {
    const position = new Vector3(0, -4, 0.45)
    if (location === 'remote') position.set(10, 0, 0)
    if (location === 'sun') position.set(0.08, 0, 0)
    if (location === 'inside') position.set(2.56, 0, 0.025)
    position.multiplyScalar(au)
    const target = position.clone().negate()
    if (location === 'inside') target.set(0.39, 1, -0.025)
    if (location === 'remote') {
      // Solar twin displaced along the ecliptic pole. Sirius is now
      // in a different direction from its bearing at the real Sun.
      sun.frame.position.z = 2 * pc
      const [sirius] = catalogue.byName('Sirius')
      target.copy(sirius.position).sub(sun.frame.position).sub(position)
      if (current !== empty) current = [sirius]
    }
    camera.up.set(0, 0, 1)
    camera.lookAt(target)
    view = { frame: sun.frame, attitude: camera.quaternion, position, fov: 60 }
    session.flight.primary = sun
    ship.frameId = sun.frame.id
    ship.position = position.clone().addScaledVector(target.normalize(), -100)
  } else {
    if (name === 'night') earth.frame.position = new Vector3().copy(ship.position).setLength(au)
    describe(ship, earth.body.mu, session.flight.orbit)
    const rig = day ? createCamera(tree, ship) : pose
    // Look at the lit limb and then at the same planet filling the frame.
    // They share a location, so only the light in the view should differ.
    const framing = name === 'nadir' ? { revision: 1, id: 'earth' } : undefined
    view = rig(ship, session.view, camera.aspect, 60, 0, 0, framing)
    // Keep the camera inertial, turn only the craft.
    if (name === 'roll') ship.attitude = { x: 0, y: 0, z: 0, w: 1 }
  }
  renderer.draw(session, view, 1 / 60)
  sun.frame.position.z = 0
  return renderer.stats()
}
const cold = flight('dawn-empty')
async function cruise() {
  const view = pose(session.flight.ship, 'chase', camera.aspect, 60, 0, 0)
  const frames = [],
    submission = [],
    uploads = []
  let before
  for (let i = 0; i < 16; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const start = performance.now()
    view.position.x += 100
    renderer.draw(session, view, 1 / 60)
    const { submitMs, frameUploadBytes } = renderer.stats()
    if (i >= 4) {
      frames.push(start - before)
      submission.push(submitMs)
      uploads.push(frameUploadBytes)
    }
    before = start
  }
  return { frames, submission, uploads }
}
function switchToSpace() {
  renderer.dispose()
  canvas.style.display = 'none'
  isolated.style.display = 'block'
  return renderer.stats()
}
function render(name) {
  const sky = deepSky
  let sunlight = 0
  mask.visible = name === 'blocked' || name === 'edge-blocked'
  observer.set(au, 0, 0)
  if (name.startsWith('edge'))
    observer
      .copy(centre)
      .multiplyScalar(-13000 * pc)
      .addScaledVector(north, 2500 * pc)
  camera.up.copy(north)
  camera.lookAt(centre)
  camera.rotateZ(0.42)
  if (name === 'bright') sunlight = 1
  if (name === 'bare') sky.setStars([])
  else if (name === 'edge') {
    sky.setStars(batch)
    camera.lookAt(
      centre
        .clone()
        .multiplyScalar(8200 * pc)
        .sub(observer),
    )
    camera.rotateZ(0.42)
  } else if (name === 'sirius') {
    const [star] = catalogue.byName('Sirius')
    camera.lookAt(new Vector3().copy(star.position).sub(observer))
    sky.setStars([star])
  } else if (name.endsWith('blocked') || name.endsWith('visible') || name.startsWith('shift')) {
    camera.quaternion.identity()
    const offset = name.startsWith('shift') ? Number(name.slice(5)) / 4 : 0
    const x = offset / (innerHeight * 0.5 * camera.projectionMatrix.elements[5])
    sky.setStars([
      {
        ...system.star,
        absoluteMagnitude: 1,
        position: observer.clone().add(new Vector3(x, 0, -1).multiplyScalar(10 * pc)),
      },
    ])
  }
  sky.update(observer, camera, innerHeight, sunlight)
  gpu.render(space, camera)
  return { backend, hyg, sunlight, ...sky.stats() }
}
async function timing() {
  const frames = []
  const submission = []
  const fence = new Uint8Array(4)
  let before
  for (let i = 0; i < 16; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const start = performance.now()
    camera.rotateY(0.0003)
    deepSky.update(observer, camera, innerHeight, 0)
    gpu.render(space, camera)
    const submit = performance.now() - start
    if (backend === 'gpu') await gpu.backend.device.queue.onSubmittedWorkDone()
    else {
      const gl = gpu.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, fence)
      if (gl.getError()) throw new Error('WebGL readback failed')
    }
    if (i >= 4) {
      submission.push(submit)
      frames.push(start - before)
    }
    before = start
  }
  return { frames, submission }
}
async function dispose() {
  mask.geometry.dispose()
  mask.material.dispose()
  const before = { ...gpu.info.memory }
  deepSky.dispose()
  const memory = { ...gpu.info.memory }
  await gpu.dispose()
  return { before, memory, ...deepSky.stats() }
}
window.fixture = { cold, flight, cruise, switchToSpace, render, world, timing, dispose }
