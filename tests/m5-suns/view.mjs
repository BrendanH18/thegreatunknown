/* global document, requestAnimationFrame, cancelAnimationFrame, AbortController */
import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { createRandom, relativeState } from '../../src/core'
import { arrive } from '../../src/flight/arrival'
import { createTicks } from '../../src/flight/ticks'
import { createOrbitStepper } from '../../src/physics'
import { createWorldFactory } from '../../src/planet'
import { sample } from '../../src/render/precision/route'
import { createViewport } from '../../src/render/viewport'
import { createPilot } from '../../src/ship'
import { createSystem } from '../../src/ui/system'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

// A fixed inspection camera, real flight sources and chart. Only the job
// transport is inline. Use the same generation and HYG data as the game.
export async function mount(pair) {
  const jobs = { submit: async (job) => starsJob(job) }
  const random = createRandom(0)
  const voyage = await createVoyage('sandbox', 0, random, jobs, new AbortController().signal)
  const id = 'gen/1/11,0,1/1'
  const system = pair ? voyage.system((await voyage.resolve(id)).star) : voyage.sol
  if (system.companions.length !== Number(pair)) throw Error('Missing integrated W6 binary')
  const planet = system.bodies.find((b) => b.id === (pair ? id + '/disk/p0' : 'earth'))
  const { ship, time } = arrive(planet, false)
  const step = () => createOrbitStepper(system, { height: () => 0 })
  const ticks = createTicks(ship, time, step(), step(), createPilot(), 0)
  ticks.pause(true)
  const { session } = sample(400000)
  session.view = 'photo'
  session.settings.preset = 'low'
  const flight = (session.flight = ticks.present(0))
  const root = flight.sources[0]
  const other = pair && flight.sources.at(-1)
  const catalogue = await voyage.sample(system.star.position, system.star.id)
  // Deliberately offer duplicates at the fixed catalogue anchor, too.
  const field = [system.star, ...system.companions, ...catalogue].slice(0, 16384)
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, 16 / 9, 0.02, 1e14)
  const canvas = document.querySelector('canvas')
  const gpu = new WebGPURenderer({ canvas, forceWebGL: true, logarithmicDepthBuffer: true })
  gpu.toneMapping = ACESFilmicToneMapping
  await gpu.init()
  const view = createViewport(scene, camera, createWorldFactory(jobs, random), undefined, {
    random,
    sample: () => field,
  })
  const delta = { position: new Vector3(), velocity: new Vector3() }
  if (pair) relativeState(other.frame, root.frame, delta)
  const axis = pair ? delta.position.clone().normalize() : new Vector3(1, 0, 0)
  const up = new Vector3(-axis.y, axis.x, 0)
  const offset = axis.clone().multiplyScalar(-0.8)
  offset.z = 0.6
  offset.multiplyScalar(root.body.radius * 28)
  const bearing = axis.clone().add(offset.clone().normalize().negate()).normalize()
  const dialog = document.querySelector('dialog')
  let raf
  return {
    draw(close) {
      const position = close ? new Vector3(0, 0, other.body.radius * 8) : offset
      camera.up.copy(up)
      camera.lookAt(close ? new Vector3(0, 0, -1) : bearing)
      const frame = close ? other.frame : root.frame
      view.update(session, { frame, position, attitude: camera.quaternion, fov: 50 }, canvas.height)
      gpu.render(scene, camera)
      // Read the submitted image at independently projected ephemeris bearings.
      const copy = document.createElement('canvas')
      copy.width = canvas.width
      copy.height = canvas.height
      const g = copy.getContext('2d')
      g.drawImage(canvas, 0, 0)
      const pixels = (close ? [other] : pair ? [root, other] : [root]).map((star) => {
        relativeState(star.frame, frame, delta)
        const p = delta.position.sub(position).project(camera)
        const x = Math.floor(((1 + p.x) * canvas.width) / 2)
        const y = Math.floor(((1 - p.y) * canvas.height) / 2)
        return { x, y, rgb: [...g.getImageData(x, y, 1, 1).data].slice(0, 3) }
      })
      const { skyStars, skyExposure, details, points } = view.stats()
      return {
        pixels,
        skyStars,
        expected: field.length - 1 - Number(pair),
        skyExposure,
        details,
        points,
      }
    },
    open() {
      dialog.showModal()
      const chart = createSystem(
        dialog,
        (a) => ticks.select(a.id),
        () => dialog.close(),
      )
      function update(now) {
        session.flight = ticks.present(0)
        chart.update(session, now)
        raf = requestAnimationFrame(update)
      }
      raf = requestAnimationFrame(update)
      if (!pair) return
      relativeState(other.frame, flight.primary.frame, delta)
      const au = delta.position.sub(ship.position).length() / 149597870700
      const { periapsis, eccentricity } = other.body.orbit
      const a = periapsis / (1 - eccentricity)
      const period = 2 * Math.PI * Math.sqrt(a ** 3 / (root.body.mu + other.body.mu))
      return { au, years: period / 31557600, name: other.body.name, id: other.body.id }
    },
    target: () => ticks.nav.target,
    async dispose() {
      cancelAnimationFrame(raf)
      view.dispose()
      ticks.dispose()
      voyage.dispose()
      await gpu.dispose()
      return scene.children.length
    },
  }
}
