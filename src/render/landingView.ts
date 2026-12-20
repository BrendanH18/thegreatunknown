import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Vector3,
  type Scene,
  type Texture,
} from 'three/webgpu'
import { landingGround } from '../../shaders/render/landingGround'
import { bodyRotation, relativePosition } from '../core/frames'
import { createRandom } from '../core/random'
import type { Frame, Session, Surface } from '../core/contracts'
import { hasFlightGround } from '../planet/flightGround'
import { landingFeet } from './landingFeet'
import { landingStones } from './landingStones'
import type { createVehicle } from './vehicle'

function fade(low: number, high: number, height: number) {
  const a = Math.max(0, Math.min(1, (height - low) / (high - low)))
  return 1 - a * a * (3 - 2 * a)
}

export function createLandingView(
  scene: Scene,
  craft: ReturnType<typeof createVehicle>,
  surface: Surface,
  seed: number,
) {
  const feet = landingFeet(craft.material)
  const stones = landingStones(scene, surface, seed)
  feet.visible = false
  craft.root.add(feet)
  const noise = createRandom(seed).fork('landing/grit')
  const data = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < data.length; i += 4) {
    const bits = noise.uint32()
    data[i] = bits & 255
    data[i + 1] = (bits >>> 8) & 255
    data[i + 2] = (bits >>> 16) & 255
    data[i + 3] = 255
  }
  const map = new DataTexture(data, 128, 128)
  map.generateMipmaps = true
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.wrapS = map.wrapT = RepeatWrapping
  map.needsUpdate = true
  let ground = landingGround(map)
  const patch = new Mesh(new PlaneGeometry(2, 2), ground.material)
  patch.name = 'Local datum'
  patch.frustumCulled = false
  patch.renderOrder = -1
  patch.visible = false
  scene.add(patch)
  const eye = new Vector3()
  const fixed = new Vector3()
  const inverse = new Quaternion()
  const spin = new Quaternion()
  let extension = 0
  let active = false
  let height = Infinity
  let disposed = false
  function deploy({ flight, settings }: Session) {
    const { body } = flight.primary
    active = body.id === 'earth' || hasFlightGround(body)
    height = active ? (flight.clearance ?? flight.altitude) : Infinity
    extension = fade(120, 360, height)
    feet.visible = extension > 0
    feet.receiveShadow = settings.preset !== 'low'
    feet.scale.set(0.42 + 0.58 * extension, 0.42 + 0.58 * extension, Math.max(0.001, extension))
    feet.position.z = (1 - extension) * 3.4
    return extension
  }
  function update(session: Session, observer: Frame, terrain: boolean, day?: Texture) {
    const { primary, time, ship, altitude } = session.flight
    const { body } = primary
    const earth = body.id === 'earth'
    // Keep the actual rotating ground through every quadtree handoff.
    // A cold start can spend many frames waiting for the first complete
    // cut. Until then use the measured sub-ship height, including valleys.
    patch.visible = active && height < (earth ? 6000 : 3200) && (earth || !terrain)
    // The day map belongs to Earth. Keep the same binding while this
    // assembly is hidden near the 6 km cutoff, until retirement at 9 km.
    const texture = earth && (patch.visible || ground.dayMap) ? day : undefined
    if (ground.dayMap !== texture) {
      ground.material.dispose()
      ground = landingGround(map, texture)
      patch.material = ground.material
      stones.map(texture)
    }
    const scatter = earth || terrain ? fade(44, 90, height) : 0
    if (!patch.visible && !scatter) {
      stones.hide()
      return
    }
    bodyRotation(body, time, spin)
    inverse.copy(spin).invert()
    relativePosition(observer, primary.frame, eye)
    eye.applyQuaternion(inverse)
    fixed.copy(ship.position).normalize().applyQuaternion(inverse)
    const relief = earth
      ? 0
      : session.flight.clearance === undefined
        ? surface.height(body, fixed)
        : altitude - height
    stones.update(body, eye, fixed, spin, craft.sun, body.radius + relief, scatter)
    if (!patch.visible) return
    ground.update(
      eye,
      craft.sun,
      inverse,
      body.radius + relief,
      body.color,
      earth ? fade(1600, 6000, height) : fade(800, 3200, height),
    )
    ground.lighting.update(session, craft.root.position, craft.sun, craft.root.visible)
  }
  return {
    deploy,
    update,
    resolved() {
      patch.visible = false
    },
    stats: () => ({
      landingGear: feet.visible && craft.root.visible,
      landingExtension: extension,
      landingDatum: patch.visible,
      landingShadow: craft.root.visible && height < 180,
      ...stones.stats(),
    }),
    dispose() {
      if (disposed) return
      disposed = true
      feet.removeFromParent()
      stones.dispose()
      feet.geometry.dispose()
      patch.removeFromParent()
      patch.geometry.dispose()
      patch.material.dispose()
      map.dispose()
    },
  }
}
