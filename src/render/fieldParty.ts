import {
  Group,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three/webgpu'
import { fieldLight, fieldShadow } from '../../shaders/render/fieldLight'
import type {
  Body,
  Coordinates,
  ExcursionDisplay,
  Frame,
  Session,
  Stats,
  Surface,
  Vec3,
} from '../core/contracts'
import { bodyRotation, relativePosition } from '../core/frames'
import { smooth } from '../core/smooth'
import { flightGround } from '../planet/flightGround'
import { siteBearing } from '../planet/footing'
import { beacon, hint, pin, specimen } from './fieldMarks'
import { fieldSuit } from './fieldSuit'

const rad = Math.PI / 180
const vertical = new Vector3(0, 1, 0)
const zero = new Vector3()

function assemble(scene: Scene) {
  const root = new Group()
  root.name = 'Field party'
  const light = fieldLight()
  const shadow = fieldShadow()
  const suit = fieldSuit(light.material)
  const footprint = new Mesh(new PlaneGeometry(5.2, 5.2).rotateX(-Math.PI / 2), shadow.material)
  footprint.name = 'Boot contact'
  footprint.position.y = 0.015
  footprint.renderOrder = 1
  suit.root.add(footprint)
  root.add(suit.root)
  scene.add(root)

  const rock = {
    vein: specimen('vein', light.material),
    fragment: specimen('fragment', light.material),
    core: specimen('core', light.material),
    ridge: specimen('ridge', light.material),
  }
  const staff = beacon(light.material)
  const pointer = hint(light.material)
  const shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadow.stone)
  shade.scale.set(1.8, 1, 1.15)
  shade.renderOrder = 1
  const guides = {
    site: pin('site', light.guide),
    ready: pin('ready', light.guide),
    logged: pin('logged', light.guide),
    ship: pin('ship', light.guide),
    board: pin('board', light.guide),
  }
  const guide = guides.site.clone()
  guide.renderOrder = 2
  root.add(guide)
  const geometries = new Set<BufferGeometry>()
  root.traverse((object) => {
    if (object instanceof Mesh) geometries.add(object.geometry)
  })
  for (const part of [staff, pointer, shade, ...Object.values(rock), ...Object.values(guides)])
    geometries.add(part.geometry)

  const spin = new Quaternion()
  const inverse = new Quaternion()
  const basis = new Matrix4()
  const eye = new Vector3()
  const up = new Vector3()
  const east = new Vector3()
  const back = new Vector3()
  const grade = new Vector3()
  const probe = new Vector3()
  const local = new Vector3()
  const direction = new Vector3()
  const previous = { latitude: 0, longitude: 0, distance: -1 }
  let seed = NaN
  let ground: Surface
  let forward = 1
  let sideways = 0
  let count = 0
  let previousSites = 0

  // Cache terrain slopes in the rotating frame. Heading changes rotate
  // the slope into boot space without another terrain query.
  function footing() {
    const last = new Vector3()
    const slope = new Vector3()
    let world = ''
    let lastSeed = NaN
    function rise(body: Body, r: number, axis: Vector3) {
      probe.copy(up).multiplyScalar(r).addScaledVector(axis, 0.5).normalize()
      const high = ground.height(body, probe)
      probe.copy(up).multiplyScalar(r).addScaledVector(axis, -0.5).normalize()
      return high - ground.height(body, probe)
    }
    return (group: Group, body: Body, site: Coordinates & { altitude: number }, heading = 0) => {
      const p = site.latitude * rad
      const q = site.longitude * rad
      const r = body.radius + site.altitude
      up.set(Math.cos(p) * Math.cos(q), Math.cos(p) * Math.sin(q), Math.sin(p))
      east.set(-Math.sin(q), Math.cos(q), 0)
      back.crossVectors(east, up)
      group.position.copy(up).multiplyScalar(r).sub(eye).applyQuaternion(spin)
      group.quaternion.setFromRotationMatrix(basis.makeBasis(east, up, back))
      group.rotateY(-heading * rad)
      if (world !== body.id || lastSeed !== seed || last.distanceToSquared(up) * r * r > 0.04) {
        world = body.id
        lastSeed = seed
        last.copy(up)
        slope
          .copy(east)
          .multiplyScalar(rise(body, r, east))
          .addScaledVector(back, rise(body, r, back))
      }
      grade.copy(slope).applyQuaternion(inverse.copy(group.quaternion).invert())
      grade.y = 0
      group.quaternion.premultiply(spin)
    }
  }
  const placeSuit = footing()
  function newSite() {
    const group = new Group()
    const sample = rock.vein.clone()
    const pole = staff.clone()
    const cue = pointer.clone()
    const contact = shade.clone()
    group.add(sample, pole, contact)
    root.add(group, cue)
    return { group, sample, pole, cue, contact, place: footing() }
  }
  const sites: ReturnType<typeof newSite>[] = []

  function update(session: Session, observer: Frame, sun: Readonly<Vec3>, field: ExcursionDisplay) {
    const { primary, time, ship } = session.flight
    const { body } = primary
    const { walker, selected } = field
    if (seed !== session.journal.seed) {
      seed = session.journal.seed
      ground = flightGround(seed)
    }
    root.visible = true
    bodyRotation(body, time, spin)
    relativePosition(observer, primary.frame, eye)
    eye.applyQuaternion(inverse.copy(spin).invert())
    placeSuit(suit.root, body, walker, walker.heading)
    // Distance is authoritative for animation. Bearing of the accepted
    // displacement distinguishes strafing and backing up from walking ahead.
    const reset = previous.distance < 0 || walker.distance < previous.distance
    const travel = reset ? walker.distance : walker.distance - previous.distance
    if (reset || !field.speed) {
      forward = 1
      sideways = 0
    } else if (
      travel > 0 &&
      (previous.latitude !== walker.latitude || previous.longitude !== walker.longitude)
    ) {
      const angle = (siteBearing(walker, previous) + 180 - walker.heading) * rad
      forward = Math.cos(angle)
      sideways = Math.sin(angle)
    }
    previous.latitude = walker.latitude
    previous.longitude = walker.longitude
    previous.distance = walker.distance
    const gravity = body.mu / (body.radius + walker.altitude) ** 2
    suit.pose(
      travel,
      field.speed,
      gravity,
      session.settings.reducedMotion,
      sideways,
      forward,
      grade,
    )

    light.sun.value.copy(sun)
    light.up.value.copy(up).applyQuaternion(spin)
    const elevation = light.up.value.dot(sun)
    light.day.value = Math.max(0, Math.min(1, elevation * 24))
    light.lampPower.value = Math.max(0, Math.min(1, 1 - elevation * 6))
    const tint = light.geology.value
    if (body.kind === 'ice') tint.set(0.68, 1.16, 1.41, 0.94)
    else if (body.kind === 'desert') tint.set(0.86, 0.39, 0.18, 0.54)
    else if (body.kind === 'volcanic') tint.set(0.29, 0.24, 0.21, 0.58)
    else if (body.id === 'moon') tint.set(0.46, 0.46, 0.48, 0.65)
    else tint.set(0, 0, 0, 0)
    light.axis.value.set(0, -0.32, -1).normalize().applyQuaternion(suit.root.quaternion)
    suit.head.localToWorld(light.origin.value.set(0, 0.055, -0.157))
    local.copy(sun).applyQuaternion(inverse.copy(suit.root.quaternion).invert())
    shadow.cast.value.set(-local.x, -local.z).divideScalar(Math.max(0.79, local.y))
    shadow.amount.value = light.day.value
    const a = suit.limbs[0]!.boot.position
    const b = suit.limbs[1]!.boot.position
    shadow.boots.value.set(a.x, a.z, b.x, b.z)
    shadow.support.value.set(1 / (1 + 22 * suit.limbs[0]!.lift), 1 / (1 + 22 * suit.limbs[1]!.lift))
    footprint.quaternion.setFromUnitVectors(
      vertical,
      direction.set(-grade.x, 1, -grade.z).normalize(),
    )

    count = field.sites.length
    previousSites = field.stakes.length
    for (let i = 0; i < Math.max(count + previousSites, sites.length); i++) {
      const offer = field.sites[i]
      const point = offer ?? field.stakes[i - count]
      const site = sites[i] ?? (sites[i] = newSite())
      site.group.visible = !!point
      site.pole.visible = !!point && (offer?.sampled ?? true)
      site.cue.visible = false
      if (!point) continue
      site.place(site.group, body, point)
      site.sample.geometry = rock[point.kind].geometry
      site.sample.name = rock[point.kind].name
      const range = site.group.position.length()
      const limit = i === selected ? 58 : 105
      if (!site.pole.visible && range < limit) {
        const cue = site.cue
        cue.visible = true
        cue.up.copy(vertical).applyQuaternion(site.group.quaternion)
        const size = Math.max(0.15, range * 0.023) * Math.min(1, (limit - range) / 12)
        cue.position.copy(site.group.position).addScaledVector(cue.up, 0.87 + size * 0.3)
        cue.scale.setScalar(size)
        cue.quaternion.setFromRotationMatrix(basis.lookAt(zero, cue.position, cue.up))
      }
      site.contact.quaternion.setFromUnitVectors(
        vertical,
        direction.set(-grade.x, 1, -grade.z).normalize(),
      )
      local.copy(sun).applyQuaternion(inverse.copy(site.group.quaternion).invert())
      const cast = (-0.2 * light.day.value) / Math.max(0.55, local.y)
      const x = local.x * cast
      const z = local.z * cast
      site.contact.position.set(x, 0.015 + x * grade.x + z * grade.z, z)
    }

    const target = field.sites[selected]
    guide.visible = selected === -1 || !!target
    if (!guide.visible) return
    let symbol: Mesh
    if (target) {
      const group = sites[selected]!.group
      guide.position.copy(group.position)
      guide.up.copy(vertical).applyQuaternion(group.quaternion)
      symbol = target.sampled ? guides.logged : field.canSample ? guides.ready : guides.site
    } else {
      // Keep the return cue below the engine bells on approach.
      guide.up.copy(ship.position).normalize()
      guide.position
        .copy(ship.position)
        .sub(eye.applyQuaternion(spin))
        .addScaledVector(guide.up, -8)
      symbol = field.canBoard ? guides.board : guides.ship
    }
    // Measure at marker height. After passing a site the camera can
    // cross directly over it. A fixed minimum size would fill the view.
    // When the boom retracts under a wing, nest the diamond just above
    // its chevron so the steeper view still shows the whole marker.
    const height = target ? 1.2 + 0.76 * smooth((suit.root.position.length() - 2.7) / 3) : 1.1
    guide.position.addScaledVector(guide.up, height)
    const size = guide.position.length() * 0.055
    if (size < 0.003) {
      guide.visible = false
      return
    }
    guide.geometry = symbol.geometry
    guide.name = symbol.name
    guide.scale.setScalar(size)
    if (target) guide.position.addScaledVector(guide.up, size * 0.56)
    else {
      // At a distance the hull is smaller than the cue. Move it to the
      // side, clearing even the fully extended arrays.
      const far = Math.max(0, Math.min(1, (field.shipDistance - 17) / 26))
      direction.crossVectors(guide.position, guide.up).normalize()
      guide.position.addScaledVector(
        direction,
        -(1.78 * size * (1 - far) + (9 + size * 0.68) * far),
      )
      guide.position.addScaledVector(guide.up, size * 0.56 * far)
    }
    guide.quaternion.setFromRotationMatrix(basis.lookAt(zero, guide.position, guide.up))
  }
  return {
    update,
    hide() {
      root.visible = false
      previous.distance = -1
    },
    stats: (): Stats => ({
      fieldParty: root.visible,
      fieldSites: root.visible ? count : 0,
      fieldPastSites: root.visible ? previousSites : 0,
      fieldLamp: root.visible ? light.lampPower.value : 0,
      fieldGuide: root.visible && guide.visible ? guide.name : 'none',
    }),
    dispose() {
      root.removeFromParent()
      for (const geometry of geometries) geometry.dispose()
      light.material.dispose()
      light.guide.dispose()
      shadow.material.dispose()
      shadow.stone.dispose()
    },
  }
}

/** No geometry, lights or terrain queries for a pilot who stays aboard. */
export function createFieldParty(scene: Scene) {
  let party: ReturnType<typeof assemble> | undefined
  let disposed = false
  return {
    update(session: Session, observer: Frame, sun: Readonly<Vec3>) {
      if (disposed) return
      const field = session.flight.excursion
      if (!field) return party?.hide()
      party ??= assemble(scene)
      party.update(session, observer, sun, field)
    },
    stats: (): Stats =>
      party?.stats() ?? {
        fieldParty: false,
        fieldSites: 0,
        fieldPastSites: 0,
        fieldLamp: 0,
        fieldGuide: 'none',
      },
    dispose() {
      disposed = true
      party?.dispose()
      party = undefined
    },
  }
}
