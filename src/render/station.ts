import { Mesh, Vector3, type Scene } from 'three/webgpu'
import type { Frame, PortId, Session, Stats, Subsystem, Vec3 } from '../core/contracts'
import { relativePosition } from '../core/frames'
import { portNames, stationRange } from '../core/ports'
import { stationLight } from './stationLight'
import { stationModel } from './stationModels'

function assemble(scene: Scene, id: PortId) {
  const light = stationLight()
  const shape = stationModel(id)
  const mesh = new Mesh(shape.geometry, light.material)
  mesh.name = portNames[id]
  scene.add(mesh)
  return { id, mesh, light, shape }
}

/** At most one station can be local. Borrow only the pose at the
 * presentation epoch, never an ephemeris or a flight between draws. */
export function createStation(scene: Scene): Subsystem & {
  update(session: Session, observer: Frame, sun: Readonly<Vec3>): void
} {
  let active: ReturnType<typeof assemble> | undefined
  let disposed = false
  const toStar = new Vector3()
  let state = 'hidden'
  function release() {
    if (!active) return
    active.mesh.removeFromParent()
    active.mesh.geometry.dispose()
    active.mesh.material.dispose()
    active = undefined
  }
  return {
    update({ flight, settings }, observer, sun) {
      if (disposed) return
      const { station, primary, sources } = flight
      if (!station || station.id !== primary.body.id || !(station.range <= stationRange)) {
        state = 'hidden'
        release()
        return
      }
      const { id, pose, selected, ready, docked } = station
      if (active && active.id !== id) release()
      active ??= assemble(scene, id)
      const { mesh, shape, light } = active
      relativePosition(primary.frame, observer, mesh.position)
      mesh.position.add(pose.position)
      mesh.quaternion.copy(pose.attitude)
      const close =
        mesh.position.lengthSq() < (shape.geometry.drawRange.count === shape.full ? 1050 : 900) ** 2
      shape.geometry.setDrawRange(0, docked ? shape.berthed : close ? shape.full : shape.distant)

      // Match the ship's primary-limb eclipse and soften the local
      // planetshine as the visible cap recedes or turns into night.
      const source = light.sun.value.copy(sun)
      light.sunLocal.value.set(source.dot(pose.right), source.dot(pose.up), source.dot(pose.out))
      light.up.value.copy(pose.up)
      const ratio = Math.min(
        1,
        primary.body.radius / Math.hypot(pose.position.x, pose.position.y, pose.position.z),
      )
      const horizon = (light.horizon.value = Math.sqrt(1 - ratio * ratio))
      const elevation = light.up.value.dot(sun)
      const star = sources[0]
      let arc = 0.00465
      if (star && star !== primary) {
        relativePosition(star.frame, primary.frame, toStar)
        arc = Math.asin(Math.min(1, star.body.radius / toStar.sub(pose.position).length()))
      }
      const separation = Math.acos(Math.max(-1, Math.min(1, -elevation)))
      light.day.value = Math.max(
        0,
        Math.min(1, 0.5 + (separation - Math.asin(ratio)) / (2 * Math.max(arc, 1e-6))),
      )
      const cap =
        (1 - horizon) *
        Math.max(0, Math.min(1, 0.5 + (0.5 * elevation) / Math.max(horizon, arc, 1e-6)))
      light.bounce.value
        .setHex(primary.body.color)
        .multiplyScalar(0.55)
        .addScalar(0.29)
        .multiplyScalar(0.44 * cap)

      state = docked ? 'berthed' : ready ? 'ready' : selected ? 'approach' : 'open'
      light.signal.value.setHex(docked ? 0xc0deff : ready ? 0x67ffc2 : 0xfff2c7)
      light.closed.value = docked || ready ? 1 : 0
      light.power.value = selected ? 1.8 : 0.96
      light.travel.value =
        selected && !settings.reducedMotion && flight.warp === 1 && !ready && !docked ? 1.6 : 0
      light.phase.value = light.travel.value ? ((flight.time % 1.8) * Math.PI * 2) / 1.8 : 0
    },
    stats: (): Stats => ({
      station: active?.mesh.name ?? 'none',
      stationLights: state,
      stationChase: !!active?.light.travel.value,
      stationTriangles: active ? active.mesh.geometry.drawRange.count / 3 : 0,
      stationDaylight: active?.light.day.value ?? 0,
    }),
    dispose() {
      disposed = true
      state = 'hidden'
      release()
    },
  }
}
