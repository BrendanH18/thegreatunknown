import {
  Color,
  DirectionalLight,
  Group,
  Mesh,
  HemisphereLight,
  MeshStandardNodeMaterial,
  Vector3,
  type Scene,
} from 'three/webgpu'
import {
  attribute,
  normalWorld,
  positionWorld,
  positionLocal,
  mx_noise_float,
  reflect,
  uniform,
  vertexColor,
  vec3,
} from 'three/tsl'
import { relativeState } from '../core'
import type { Frame, Session } from '../core/contracts'
import { exhaust } from '../../shaders/render/exhaust'
import { finishPanels } from '../../shaders/vehicle/finish'
import { createCraftAtlas } from './craftAtlas'
import { dressPanels } from './craftPanels'
import { bells, skiff } from './skiff'

const sunIntensity = 4.7
// Display aid for the unlit silhouette, in linear irradiance units.
const visibilityFloor = 0.048

// Private presentation hook. The original materials stay owned here.
type Display = (root: Group, body: Mesh, detail: Mesh, frame: Mesh) => () => void

export function createVehicle(scene: Scene, display?: Display, live = false) {
  const root = new Group()
  root.name = 'survey craft'
  const key = new DirectionalLight(0xffedcf, sunIntensity)
  const fill = new HemisphereLight(0, 0, 1)
  const floor = new Color(0xaccaff).multiplyScalar(visibilityFloor)
  const shine = uniform(new Color(0))
  const down = uniform(new Vector3())
  const horizon = uniform(0)
  const jet = exhaust()
  const material = new MeshStandardNodeMaterial({ vertexColors: true })
  const finish = attribute('finish', 'vec3')
  const seam = attribute('seam', 'vec2')
  const edge = seam.x.min(seam.y)
  const bevel = edge
    .smoothstep(0, 0.065)
    .mul(0.85)
    .add(0.27)
    .sub(edge.smoothstep(0.065, 0.17).mul(0.12))
  const grain = mx_noise_float(positionLocal.mul(vec3(20, 20, 7))).mul(0.12)
  material.colorNode = vec3(bevel.add(grain))
  material.metalnessNode = finish.x
  material.roughnessNode = finish.y
  const atlas = live ? createCraftAtlas() : undefined
  const relief = atlas && finishPanels(material, atlas.map, bevel)
  // Approximate the broad reflection of the primary on the metal and glass.
  const ray = reflect(positionWorld.normalize(), normalWorld)
  const disc = ray.dot(down).sub(horizon).smoothstep(-0.12, 0.12)
  const bounce = disc.mul(0.26).add(0.1).mul(shine)
  // Negative light coefficients mark the ceramic liner heated by the jet.
  const liner = finish.z.negate().max(0).mul(jet.power)
  const reflection = finish.z.max(0).add(finish.x.mul(bounce))
  material.emissiveNode = vertexColor()
    .rgb.mul(relief ? reflection.mul(relief) : reflection)
    .add(vec3(0.17, 0.48, 0.91).mul(liner))
  const { body, detail, frame } = skiff(material)
  if (atlas) {
    dressPanels(body.geometry)
    dressPanels(detail.geometry)
  }
  root.add(body, detail, frame)
  key.target = root
  key.castShadow = true
  key.shadow.mapSize.set(512, 512)
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 })
  key.shadow.normalBias = 0.035
  key.shadow.bias = -0.0003
  for (const mesh of [body, detail, frame]) mesh.castShadow = true
  const jets = new Group()
  for (const [x, y, z, r] of bells) {
    const plume = new Mesh(jet.geometry, jet.material)
    plume.position.set(x, y, z)
    plume.scale.setScalar(r)
    jets.add(plume)
  }
  root.add(jets)
  const detach = display?.(root, body, detail, frame)
  scene.add(root, key, fill)
  const craft = {
    id: 'craft',
    parent: null as Frame | null,
    position: new Vector3(),
    velocity: new Vector3(),
  }
  const offset = { position: root.position, velocity: new Vector3() }
  const lighting = { position: key.position, velocity: new Vector3() }
  const nadir = { position: fill.position, velocity: new Vector3() }
  root.visible = false
  return {
    atlas,
    material,
    down: down.value,
    update({ flight, view, settings }: Session, eye: Frame, focal: number, hideVehicle = false) {
      const { ship, sources, primary } = flight
      // Isothermal approximation using the presentation density and
      // reference pressure. 18 kPa is the visual half-confinement pressure.
      const gas = primary.body.atmosphere
      const pa = gas && gas.density > 0 ? (flight.density * gas.pressure) / gas.density : 0
      jet.pressure.value = pa / (pa + 18000)
      jet.phase.value = settings.reducedMotion ? 0 : (flight.time * 28) % (2 * Math.PI)
      jet.power.value = ship.fuel > 0 ? Math.sqrt(flight.controls.throttle) : 0
      jets.visible = jet.power.value > 0
      // Keep the scene light list stable across view switches. Changing it
      // would recompile even the unlit W5 shaders on WebGL2.
      root.visible = view !== 'cockpit' && !hideVehicle
      if (!sources.length) return
      let parent = primary.frame
      if (root.visible && parent.id !== ship.frameId) {
        for (let i = 0; i < sources.length; i++) {
          const frame = sources[i]!.frame
          if (frame.id === ship.frameId) {
            parent = frame
            break
          }
        }
        if (parent.id !== ship.frameId) throw new RangeError('Unknown ship frame')
      }
      // The seat and a vehicle-free photograph only need an eye-relative light.
      craft.parent = root.visible ? parent : eye
      if (root.visible) craft.position.copy(ship.position)
      else craft.position.setScalar(0)
      try {
        relativeState(craft, eye, offset)
        relativeState(sources[0]!.frame, craft, lighting)
        relativeState(primary.frame, craft, nadir)
      } finally {
        craft.parent = null
      }
      const ratio = Math.min(1, primary.body.radius / fill.position.length())
      horizon.value = Math.sqrt(Math.max(0, 1 - ratio * ratio))
      fill.position.normalize()
      down.value.copy(fill.position)
      // Approximate the visible fraction of the star across the primary's
      // limb. Keep the small shadow camera centred on the moving ship.
      const star = sources[0]!.body
      const angularRadius = Math.asin(Math.min(1, star.radius / key.position.length()))
      key.position.normalize()
      const cosine = -fill.position.dot(key.position)
      const separation = Math.acos(Math.min(1, Math.max(-1, -cosine)))
      const fraction = 0.5 + (separation - Math.asin(ratio)) / (2 * angularRadius)
      const stellar = primary.body.id === star.id
      key.intensity = sunIntensity * (stellar ? 1 : Math.max(0, Math.min(1, fraction)))
      // Approximate the visible cap's lit fraction. At distance this tends to
      // (1 + cos phase) / 2. Up close the terminator crosses only the small
      // surface cap visible out to the horizon. Solid angle is in hemispheres.
      const lit = Math.min(
        1,
        Math.max(0, 0.5 + (0.5 * cosine) / Math.max(horizon.value, angularRadius)),
      )
      const illumination = stellar ? 0 : lit * (1 - horizon.value)
      // Body.color is our linear RGB albedo proxy after sRGB decoding.
      // Soften its tint and compress the range to keep dawn readable.
      const albedo = shine.value.setHex(primary.body.color)
      const peak = Math.max(albedo.r, albedo.g, albedo.b)
      albedo.multiplyScalar(0.32).addScalar(0.68 * peak)
      albedo.multiplyScalar((sunIntensity * illumination) / (0.095 + illumination))
      // HemisphereLight's first colour faces the primary. Allow a weaker
      // secondary scatter toward space only for a wide planetary disc.
      fill.color.copy(albedo).add(floor)
      fill.groundColor
        .copy(albedo)
        .multiplyScalar(0.62 * (1 - horizon.value))
        .add(floor)
      key.position.multiplyScalar(23).add(root.position)
      const shadows = settings.preset !== 'low'
      key.shadow.autoUpdate = shadows && root.visible && key.intensity > 0
      if (!root.visible) return
      body.receiveShadow = detail.receiveShadow = frame.receiveShadow = shadows
      root.quaternion.copy(ship.attitude)
      const span = (focal * 17) / root.position.length()
      detail.visible = span > (detail.visible ? 58 : 66)
      frame.visible = span > 12
    },
    stats: () => ({
      ...atlas?.stats(),
      sunlight: key.intensity / sunIntensity,
      planetshine: 0.2126 * shine.value.r + 0.7152 * shine.value.g + 0.0722 * shine.value.b,
      visibilityFloor,
      vehicleShadows: key.shadow.autoUpdate,
      plume: root.visible && jets.visible,
      confinement: jet.pressure.value,
      vehicle: root.visible ? (detail.visible ? 'full' : 'distant') : 'hidden',
    }),
    dispose() {
      detach?.()
      scene.remove(root, key, fill)
      body.geometry.dispose()
      detail.geometry.dispose()
      atlas?.dispose()
      material.dispose()
      jet.geometry.dispose()
      jet.material.dispose()
      frame.geometry.dispose()
      frame.material.dispose()
      frame.dispose()
      key.dispose()
      fill.dispose()
    },
  }
}
