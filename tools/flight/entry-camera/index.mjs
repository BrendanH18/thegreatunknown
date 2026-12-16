import { Vector3 } from 'three/webgpu'
import { cockpitFrame } from '../../../src/render/cockpit'
import { createDisplay as exterior } from './display.mjs'
import { skiffEye as outside } from './eye'
import { pilotEye, requireSeat } from './pilot'
import { approachFace } from './face'
import { sill } from './sill'

export function skiffEye(sample, aspect, side = 1) {
  return side === 2 ? pilotEye(sample, aspect) : outside(sample, aspect, side)
}

function cabin({ main, renderer, frame, hdr }) {
  const material = main.getObjectByName('survey craft').children[0].material
  const face = approachFace(renderer.toneMappingExposure)
  const seat = cockpitFrame(material, face)
  const liner = sill(material)
  const down = new Vector3()
  seat.root.add(liner)
  seat.housing.rotation.z = Math.PI
  seat.pod.rotation.x = -0.17
  main.add(seat.root)
  const height = renderer.domElement.clientHeight || hdr.height
  return {
    ...seat,
    update({ ship, up, throttle }) {
      seat.update(
        ship.attitude,
        frame.camera,
        down.copy(ship.position).normalize().negate(),
        height,
      )
      face.update(up, throttle)
      const { pod } = seat
      const { aspect } = frame.camera
      pod.position.set(0, height <= 510 ? -90 : aspect < 0.8 ? -143 : -158, -870)
      const size = Math.min(1, aspect * 1.52) * 0.89
      pod.scale.set(size, size, 1)
    },
    dispose() {
      liner.geometry.dispose()
      seat.dispose()
    },
  }
}

// The same hull, landing gear and shadow caster participate in both depth
// passes. The seat is only visible during a matching presentation.
export function createDisplay(scene) {
  const base = exterior(scene)
  let seat, selected, published, retired
  function stage(sample, pose, grant) {
    const inside = pose.skiff === 2
    if (inside) requireSeat(sample, scene.frame.camera.aspect, pose)
    const budget = inside ? Math.min(grant, seat ? 524288 : 196608) : grant
    const status = base.stage(sample, pose, budget)
    if (status === 'ready') selected = inside ? sample : undefined
    return status
  }
  function present() {
    if (!selected) {
      published = undefined
      return base.present()
    }
    seat ??= cabin(scene)
    seat.update(selected)
    seat.root.visible = true
    try {
      const eye = base.present()
      const { tick, time } = selected
      if (eye?.tick !== tick || eye.time !== time || base.stats().craft.side !== 2)
        throw Error('Unmatched cockpit receipt')
      published = { tick, time }
      return eye
    } finally {
      seat.root.visible = false
      selected = undefined
    }
  }
  function cancel() {
    selected = undefined
    base.cancel()
  }
  function dispose() {
    if (retired) return
    retired = true
    scene.life.signal.removeEventListener('abort', dispose)
    selected = published = undefined
    seat?.dispose()
    seat = undefined
    base.dispose()
  }
  scene.life.signal.addEventListener('abort', dispose, { once: true })
  return {
    ...base,
    stage,
    present,
    cancel,
    dispose,
    stats: () => ({ ...base.stats(), seat: { ...seat?.stats(), published } }),
  }
}
