/* global document, window */
import { Vector3 } from 'three/webgpu'
import { createRandom } from '../../src/core'
import { arrive, createCamera } from '../../src/flight/arrival'
import { createEphemeris, describe } from '../../src/physics'
import { createWorldFactory } from '../../src/planet'
import { createRenderer } from '../../src/render'
import { sample } from '../../src/render/precision/route'
import { solarSystem } from '../../src/universe'

const system = solarSystem()
const tree = createEphemeris(system)
const primary = tree.sources.find((s) => s.body.id === 'earth')
const { ship, time } = arrive(primary.body, false)
tree.sample(time)
const { session } = sample(400000)
Object.assign(session.flight, { ship, time, primary, sources: tree.sources })
describe(ship, primary.body.mu, session.flight.orbit)
const pose = createCamera(tree, ship)
const random = createRandom(802)
const factory = createWorldFactory()
const stars = Array.from({ length: 2000 }, () => ({
  ...system.star,
  absoluteMagnitude: 0,
  position: new Vector3(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5).setLength(
    1e17,
  ),
}))
let globe
const canvas = document.querySelector('canvas')
const renderer = await createRenderer(
  canvas,
  (body, settings) => {
    const visual = factory(body, settings)
    if (body.id === 'earth') globe = visual
    return visual
  },
  { belt: system.belt, random: random.fork('belt/sun') },
  { random: random.fork('sky'), sample: () => stars },
)
function draw({ preset, width, height, seat, dpr = 1, yaw = 0, keepSize = false }) {
  session.settings.preset = preset
  session.view = seat ? 'cockpit' : 'chase'
  if (!keepSize) renderer.resize(width, height, dpr)
  const resized = renderer.stats()
  const eye = pose(ship, session.view, canvas.width / canvas.height, 51, yaw, 0)
  renderer.draw(session, eye, 0)
  return {
    resized: resized.targetBytes,
    ...renderer.stats(),
    status: globe.stats().status,
    canvas: [canvas.width, canvas.height],
  }
}
window.fixture = { renderer, draw, ready: () => globe.stats().status === 'ready' }
