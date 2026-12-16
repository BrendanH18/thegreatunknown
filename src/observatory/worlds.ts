import { ACESFilmicToneMapping, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { createRandom } from '../core'
import { createAnomaly, observe, type Finding } from '../planet/anomaly'
import { createSky } from '../render/sky'
import type { Legend, OpenInstrument } from './contracts'

function legend(f: Finding): Legend {
  switch (f.kind) {
    case 'ocean':
      return {
        caption: 'Tidal lock keeps the ocean sunward. Ice forms near 273 K · 3,600× time',
        moving: true,
      }
    case 'ring':
      return {
        caption: `Proposed rings end at ${Math.round((100 * f.outer) / f.roche)}% of the Roche limit. A ${(f.mass / 5.9722e24).toFixed(1)} Earth-mass planet casts the shadow · 1,200× time`,
        moving: true,
      }
    case 'rogue':
      return {
        caption: 'Detached analogue at J2000 · Simulated altimeter, blue lows to gold peaks',
        alternateLabel: 'Visible light',
        alternateCaption: `Detached analogue · No sunlight. At ${Math.round(f.surfaceK)} K only the missing stars reveal its outline.`,
      }
  }
}

export const open: OpenInstrument = async ({ target, proof, voyage, signal, check, renderer }) => {
  check()
  if (
    proof?.display !== 'anomaly' ||
    proof.time !== 0 ||
    proof.arrival !== null ||
    proof.progression !== false ||
    proof.row.kind !== target.key ||
    proof.row.mode !== 'sandbox' ||
    proof.row.seed !== target.seed ||
    proof.row.id !== target.id ||
    proof.finding.kind !== target.key ||
    proof.finding.id !== target.id
  )
    throw Error('Expected a verified world observation')
  const model = await observe(voyage, proof.finding.kind, signal)
  check()
  const { f } = model
  if (
    f.id !== target.id ||
    f.seed !== target.seed ||
    f.bodyId !== proof.row.sourceId ||
    f.bodyId !== proof.finding.bodyId ||
    f.starId !== proof.finding.starId ||
    f.mass !== proof.finding.mass ||
    f.radius !== proof.finding.radius
  )
    throw Error('World changed during survey')

  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const observer = new Vector3()
  const eye = new Vector3()
  const ring = f.kind === 'ring'
  const rogue = f.kind === 'rogue'
  const extent = ring ? f.outer : f.radius
  const distance = extent * (ring ? 6 : 3.6)
  const tangent = extent / Math.sqrt(distance ** 2 - extent ** 2)
  const initial = model.at(0)
  const sun = initial.sun.clone().applyQuaternion(initial.rotation)
  const pole = camera.up.set(0, 0, 1).applyQuaternion(initial.rotation)
  const sky = createSky(scene, createRandom(f.seed))
  let retired = false
  let world: ReturnType<typeof createAnomaly> | undefined
  function dispose() {
    if (retired) return
    retired = true
    signal.removeEventListener('abort', dispose)
    world?.dispose()
    sky.dispose()
  }
  try {
    sky.setStars(model.sample, rogue ? undefined : f.starId)
    const pass = (world = createAnomaly(model, signal))
    // Expose the reflected bands independently of the dark-adapted sky.
    pass.gain.value = rogue ? 2.5 : ring ? 24 : 10
    scene.add(pass.root)
    signal.addEventListener('abort', dispose, { once: true })
    return {
      ...legend(f),
      dispose,
      draw({ seconds, x, y, zoom, alternate }) {
        check()
        if (retired) throw Error('Retired world')
        const { width, height } = renderer.domElement
        const aspect = width / height
        // Keep the planet and sky on the same off-axis projection. Reserve
        // extra room below the limb for the deck, even in a short viewport.
        const short = aspect > 1.95
        const span = ring
          ? Math.min(0.89 * aspect, short ? 0.84 : 1.04)
          : Math.min(0.85 * aspect, short ? 0.48 : 0.61)
        const rise = aspect < 1 ? 0.105 : 0.085
        camera.fov = (360 / Math.PI) * Math.atan(tangent / span)
        camera.zoom = zoom
        const pan = height * span * zoom * 0.43
        const tilt = ring ? -0.26 : 0.25
        const dy = (ring ? y * 0.4 : y) * pan
        camera.setViewOffset(width, height, x * pan, height * rise - dy, width, height)
        const m = camera.projectionMatrix.elements
        // The visible ring ellipse is foreshortened to <0.55 of its width
        // at this fixed elevation and roll. Include the air and edge filter.
        const radius = span * zoom
        pass.bounds.value.set(
          (radius * 1.04) / aspect + 4 / width,
          radius * (ring ? 0.6 : 1.04) + 4 / height,
          -m[8],
          -m[9],
        )

        // A guided sweep around the synchronous terminator. The ring view
        // stays inertial to show real spin under the planet's moving shadow.
        if (rogue) eye.set(1, -1, 0.36)
        else if (ring) eye.copy(sun).applyAxisAngle(pole, 0.72).addScaledVector(pole, -0.31)
        else {
          const phase = 1.02 + 0.32 * Math.sin(seconds * 0.09)
          eye.copy(sun).applyAxisAngle(pole, seconds * 3600 * model.body.spinRate + phase)
          eye.addScaledVector(pole, 0.21)
        }
        eye.setLength(distance)
        camera.position.copy(eye).normalize()
        camera.lookAt(0, 0, 0)
        camera.rotateZ(tilt)
        const time = rogue ? 0 : seconds * (ring ? 1200 : 3600)
        const mode = rogue && !alternate ? 'altimeter' : 'visible'
        const centre = pass.update(time, eye, camera, mode)
        sky.update(observer.copy(centre).add(eye), camera, height, rogue ? 0 : 1)
        const { toneMapping, toneMappingExposure } = renderer
        try {
          renderer.toneMapping = ACESFilmicToneMapping
          renderer.toneMappingExposure = rogue ? 1 : 0.75
          renderer.render(scene, camera)
        } finally {
          renderer.toneMapping = toneMapping
          renderer.toneMappingExposure = toneMappingExposure
        }
      },
    }
  } catch (error) {
    dispose()
    throw error
  }
}
