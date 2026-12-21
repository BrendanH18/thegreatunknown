import {
  Color,
  DirectionalLight,
  Group,
  Matrix4,
  Mesh,
  HemisphereLight,
  MeshStandardNodeMaterial,
  Vector3,
  type Scene,
} from 'three/webgpu'
import { attribute, mix, positionLocal, mx_noise_float, vec3 } from 'three/tsl'
import { relativeState } from '../core'
import type { Finish, Frame, Payload, Session } from '../core/contracts'
import { rankFor } from '../core/missions'
import { exhaust } from '../../shaders/render/exhaust'
import { finishPanels } from '../../shaders/vehicle/finish'
import { reflections } from '../../shaders/vehicle/reflections'
import { createCraftAtlas } from './craftAtlas'
import { dressPanels } from './craftPanels'
import { bells, skiff } from './skiff'
import { instrument } from './skiffInstruments'
import { paintPanels } from './skiffPaint'
import { skiffRank } from './skiffRank'

const sunIntensity = 5.95
// Display aid for the unlit silhouette, in linear irradiance units.
const visibilityFloor = 0.092

// Private presentation hook. The original materials stay owned here.
type Display = (root: Group, body: Mesh, detail: Mesh, frame: Mesh) => () => void

export function createVehicle(scene: Scene, display?: Display, live = false) {
  const root = new Group()
  root.name = 'survey craft'
  const key = new DirectionalLight(0xffc685, sunIntensity)
  const fill = new HemisphereLight(0, 0, 1)
  const floorTint = new Color(0xaccaff).multiplyScalar(visibilityFloor)
  const floor = floorTint.clone()
  const jet = exhaust()
  const material = new MeshStandardNodeMaterial({ vertexColors: true })
  const finish = attribute('finish', 'vec4')
  const seam = attribute('seam', 'vec2')
  const edge = seam.x.min(seam.y)
  // A gasket is about six centimetres wide. Integrate the dark line and
  // its worn lip across a pixel as the panel turns edge-on or recedes.
  const blur = seam.x.fwidth().mul(0.44)
  const bevel = mix(
    edge
      .smoothstep(blur.negate(), blur.add(0.065))
      .mul(0.85)
      .add(0.27)
      .sub(edge.smoothstep(blur.negate().add(0.065), blur.add(0.17)).mul(0.12)),
    1,
    blur.smoothstep(0.02, 0.22),
  )
  material.metalnessNode = finish.x
  material.roughnessNode = finish.y
  const atlas = live ? createCraftAtlas() : undefined
  const relief = atlas && finishPanels(material, atlas.map)
  const { shine, down, sun, sunlight, horizon, beacon, emission, rim } = reflections(
    jet.power,
    relief,
  )
  material.emissiveNode = emission
  const surface = relief
    ? bevel.mul(relief)
    : bevel.add(mx_noise_float(positionLocal.mul(vec3(20, 20, 7))).mul(0.12))
  material.colorNode = vec3(surface).mul(rim.add(1))
  const { body, detail, frame } = skiff(material)
  if (atlas) {
    dressPanels(body.geometry)
    dressPanels(detail.geometry)
  }
  root.add(body, detail, frame)
  let paint: Finish = 'ivory'
  let repaint: ReturnType<typeof paintPanels>[] | undefined
  let payload: Payload = 'standard'
  const heads: Partial<Record<Exclude<Payload, 'standard'>, ReturnType<typeof instrument>>> = {}
  let fitted: ReturnType<typeof instrument> | undefined
  let rank = rankFor()
  let markings: ReturnType<typeof skiffRank> | undefined
  key.target = root
  key.castShadow = true
  key.shadow.mapSize.set(512, 512)
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 })
  key.shadow.normalBias = 0.035
  key.shadow.bias = -0.0003
  for (const mesh of [body, detail, frame]) mesh.castShadow = true
  // The live skiff is rigid. Keep the projection in ship coordinates so
  // even a moving camera can reuse its depth map. Record only a submitted
  // shadow draw. A second update can arrive before the first render.
  const { shadow } = key
  const shadowFromShip = new Matrix4()
  const shipFromWorld = new Matrix4()
  const localSun = new Vector3()
  const shadowSun = new Vector3()
  let shadowsActive = false
  let shadowDraws = 0
  let shadowDetail = false
  let shadowFrame = false
  let extension = 0
  let shadowExtension = 0
  let depth: typeof shadow.map = null
  body.onAfterShadow = (_renderer, _scene, _camera, shadowCamera) => {
    if (shadowCamera !== shadow.camera || !shadowsActive) return
    shadowDraws++
    shadowFromShip.multiplyMatrices(shadow.matrix, root.matrixWorld)
    shadowSun.copy(localSun)
    shadowDetail = detail.visible
    shadowFrame = frame.visible
    shadowExtension = extension
    depth = shadow.map
  }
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
  let illuminates = false
  root.visible = false
  return {
    root,
    get illuminates() {
      return illuminates
    },
    sun: sun.value,
    atlas,
    cabin: atlas && { map: atlas.map, sun, sunlight, down, shine },
    material,
    down: down.value,
    update(
      { flight, view, settings, scanProgress, journal }: Session,
      eye: Frame,
      focal: number,
      hideVehicle = false,
      gear = 0,
    ) {
      extension = gear
      const { ship, sources, primary, outfit } = flight
      const nextRank = rankFor(flight.merit)
      if (rank !== nextRank) {
        rank = nextRank
        if (!markings) {
          markings = skiffRank(material, live)
          detail.add(markings.mesh)
        }
        markings.select(rank)
      }
      const nextPaint = outfit?.finish ?? 'ivory'
      if (paint !== nextPaint) {
        repaint ??= [paintPanels(body.geometry), paintPanels(detail.geometry)]
        for (const apply of repaint) apply(nextPaint)
        paint = nextPaint
      }
      const nextPayload = outfit?.payload ?? 'standard'
      if (payload !== nextPayload) {
        if (fitted) fitted.mesh.visible = false
        payload = nextPayload
        fitted = undefined
        if (payload !== 'standard') {
          fitted = heads[payload] ??= instrument(payload, material, live)
          if (!fitted.mesh.parent) root.add(fitted.mesh)
        }
        // Two updates may precede the first submitted shadow with this fit.
        depth = null
      }
      // Isothermal approximation using the presentation density and
      // reference pressure. 18 kPa is the visual half-confinement pressure.
      const gas = primary.body.atmosphere
      const pa = gas && gas.density > 0 ? (flight.density * gas.pressure) / gas.density : 0
      jet.pressure.value = pa / (pa + 18000)
      jet.phase.value = settings.reducedMotion ? 0 : 0.037 * Math.sin(flight.time * 28)
      // Keep the scene light list stable across view switches. Changing it
      // would recompile even the unlit W5 shaders on WebGL2.
      root.visible = (view !== 'cockpit' || !!flight.excursion) && !hideVehicle
      // The cockpit hides the hull and exhaust. The work lights and
      // plume still illuminate the ground unless the photo omits the ship.
      illuminates = !hideVehicle && sources.length > 0
      jet.power.value = root.visible && ship.fuel > 0 ? Math.sqrt(flight.controls.throttle) : 0
      jets.visible = jet.power.value > 0
      beacon.value =
        settings.reducedMotion || flight.warp !== 1
          ? 0
          : 2.6 * Math.max(0, Math.cos(Math.PI * flight.time)) ** 8
      if (!sources.length) {
        shadow.autoUpdate = shadowsActive = false
        depth = null
        return
      }
      let parent = primary.frame
      if (illuminates && parent.id !== ship.frameId) {
        for (let i = 0; i < sources.length; i++) {
          const frame = sources[i]!.frame
          if (frame.id === ship.frameId) {
            parent = frame
            break
          }
        }
        if (parent.id !== ship.frameId) {
          if (root.visible) throw new RangeError('Unknown ship frame')
          // The precision scene seats the viewer in a local frame outside
          // the gravity catalogue. It only needs the eye-relative sun.
          illuminates = false
        }
      }
      craft.parent = illuminates ? parent : eye
      if (illuminates) craft.position.copy(ship.position)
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
      sun.value.copy(key.position)
      const cosine = -fill.position.dot(key.position)
      const separation = Math.acos(Math.min(1, Math.max(-1, -cosine)))
      const fraction = 0.5 + (separation - Math.asin(ratio)) / (2 * angularRadius)
      const stellar = primary.body.id === star.id
      sunlight.value = stellar ? 1 : Math.max(0, Math.min(1, fraction))
      key.intensity = sunIntensity * sunlight.value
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
      albedo.multiplyScalar(0.54).addScalar(0.46 * peak)
      albedo.multiplyScalar((0.55 * sunIntensity * illumination) / (0.095 + illumination))
      // Light returning from the work lamps makes the gear and hull
      // readable in darkness, without adding a light to the scene graph.
      floor
        .copy(floorTint)
        .multiplyScalar(1 - 0.52 * sunlight.value + 4.2 * extension * (1 - sunlight.value))
      // HemisphereLight's first colour faces the primary. Allow a weaker
      // secondary scatter toward space only for a wide planetary disc.
      fill.color.copy(albedo).add(floor)
      fill.groundColor
        .copy(albedo)
        .multiplyScalar(0.4 * (1 - horizon.value))
        .add(floor)
      key.position.multiplyScalar(23).add(root.position)
      const shadows = settings.preset !== 'low'
      shadow.autoUpdate = shadowsActive = shadows && root.visible && key.intensity > 0
      if (!shadowsActive) depth = null
      if (!root.visible) return
      body.receiveShadow = detail.receiveShadow = frame.receiveShadow = shadows
      root.quaternion.copy(ship.attitude)
      const span = (focal * 17) / root.position.length()
      detail.visible = span > (detail.visible ? 58 : 66)
      frame.visible = span > 12
      if (markings) {
        markings.mesh.material = detail.material
        markings.mesh.receiveShadow = shadows
      }
      if (fitted) {
        fitted.mesh.material = body.material
        fitted.mesh.visible = frame.visible
        fitted.mesh.receiveShadow = shadows
        fitted.indicate(payload === 'spectrometer' ? scanProgress > 0 : journal.cooldown <= 0)
      }
      // Private display hooks may add independent casters. In the main
      // view 0.0001 rad across the whole 17 m span is under 0.04 texels
      // on a 22 m / 512 map. Compare to the last draw, never the last tick.
      if (shadowsActive && !display) {
        shipFromWorld.compose(root.position, root.quaternion, root.scale).invert()
        localSun.copy(sun.value).transformDirection(shipFromWorld)
        if (
          depth &&
          depth === shadow.map &&
          !shadow.needsUpdate &&
          detail.visible === shadowDetail &&
          frame.visible === shadowFrame &&
          extension === shadowExtension &&
          localSun.distanceToSquared(shadowSun) < 1e-8
        ) {
          shadow.autoUpdate = false
          shadow.matrix.multiplyMatrices(shadowFromShip, shipFromWorld)
        }
      }
    },
    stats: () => ({
      ...atlas?.stats(),
      sunlight: sunlight.value,
      planetshine: 0.2126 * shine.value.r + 0.7152 * shine.value.g + 0.0722 * shine.value.b,
      visibilityFloor: floor.b,
      vehicleShadows: shadowsActive,
      vehicleShadowDraws: shadowDraws,
      vehicleFinish: paint,
      vehiclePayload: payload,
      vehicleRank: rank.name,
      plume: root.visible && jets.visible,
      confinement: jet.pressure.value,
      vehicle: root.visible ? (detail.visible ? 'full' : 'distant') : 'hidden',
    }),
    dispose() {
      detach?.()
      scene.remove(root, key, fill)
      body.geometry.dispose()
      detail.geometry.dispose()
      if (markings) {
        markings.mesh.removeFromParent()
        markings.mesh.geometry.dispose()
        markings.mesh.dispose()
      }
      for (const { mesh } of Object.values(heads)) {
        root.remove(mesh)
        mesh.geometry.dispose()
        mesh.dispose()
      }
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
