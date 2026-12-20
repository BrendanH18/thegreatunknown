import {
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { normalize, positionLocal, uniform, vec3, mix } from 'three/tsl'
import type { Body, WorldVisual } from '../core/contracts'
import { createRandom } from '../core/random'
import { rings } from '../../shaders/planet/rings'
import { weather } from '../../shaders/planet/giant'
import { field } from '../../shaders/planet/detail'
import { orbitalDetail } from './orbitalDetail'

// Signed rates about body +Z. Jet speeds below are relative to the
// rotating frame, specified at the equator (multiply by cos latitude).
export function circulation(body: Body) {
  const { id, radius } = body
  const rng = createRandom(1).fork('weather/' + id + '/' + radius)
  const j = id === 'jupiter',
    s = id === 'saturn',
    u = id === 'uranus'
  const ice = u || id === 'neptune'
  const prograde = Math.sign(body.spinRate) || 1
  const latitude = ((j ? -22 : s ? 35 : ice ? -32 : 58 * rng.next() - 29) * Math.PI) / 180
  const width = j ? 8000000 / radius : s ? 0.082 : u ? 0.054 : 0.052 + rng.next() * 0.093
  return {
    j,
    s,
    ice,
    neptune: id === 'neptune',
    reference: body.spinRate * 0.005,
    latitude,
    width,
    longitude: j ? 0.4 : rng.next() * Math.PI * 2,
    aspect: j ? 1.46 : 1.4 + rng.next() * 1.2,
    equator: (prograde * (j ? 128 : s ? 413 : ice ? -82 : 75 + 135 * rng.next())) / radius,
    flank: (prograde * (j ? -52 : s ? -44 : ice ? 230 : -45 - 70 * rng.next())) / radius,
    drift: (prograde * (j ? -4 : s ? -28 : ice ? 78 : 39)) / (radius * Math.cos(latitude)),
    curl: (prograde * (latitude > 0 ? -1 : 1) * (j ? 178 : 85)) / (width * radius),
    seed: rng.next() * 20,
    spacing: j ? 29 : s ? 38 : ice ? 17 : 16 + rng.next() * 27,
  }
}

// Root pose is set by the presenter. Optional diameter is in render pixels.
// Pass the resolved primary for extra-solar systems.
export function giant(body: Body, compact: boolean, primary?: Body) {
  const orbit = body.orbit
  if (
    body.kind !== 'gas' ||
    !orbit ||
    (body.parentId !== 'sun' && !primary) ||
    (primary && (primary.kind !== 'star' || body.parentId !== primary.id))
  )
    throw Error('Expected a giant and its primary')
  const profile = circulation(body)
  const { radius } = body
  const root = new Group()
  const sun = uniform(new Vector3(1, 0, 0)),
    eye = uniform(new Vector3(2, 0, 0)),
    light = uniform(1)
  const sheet = rings(body, sun, eye, light)
  const n = normalize(positionLocal)
  const mu = n.dot(sun)
  const limb = n
    .dot(normalize(eye.sub(n)))
    .saturate()
    .oneMinus()
  const rays = mu
    .max(0)
    .pow(0.82)
    .mul(light)
    .mul(sheet?.transmission ?? 1)
  const haze = limb.pow(3).mul(profile.ice ? 0.37 : 0.24)
  const map = orbitalDetail(body.id)
  const cloud = weather(profile, n, body.color, field(map))
  const material = (deck: typeof cloud.far) => {
    const m = new MeshBasicNodeMaterial()
    m.colorNode = mix(deck, vec3(0.51, 0.64, 0.87), haze).mul(rays)
    return m
  }
  const near = material(cloud.near),
    far = material(cloud.far)
  const segments = compact ? 96 : 160
  const globe = new Mesh(new SphereGeometry(1, segments, segments / 2), near)
  globe.scale.setScalar(radius)
  root.add(globe)
  const ring =
    sheet && new Mesh(new RingGeometry(sheet.inner, sheet.outer, segments * 2), sheet.mat)
  if (ring) {
    ring.scale.setScalar(radius)
    root.add(ring)
  }

  // Same eccentricity vector and photographic adaptation as orbital().
  const { ascendingNode: a, argumentOfPeriapsis: w, inclination: i, eccentricity: e } = orbit
  const peri = new Vector3(
    Math.cos(w),
    Math.sin(w) * Math.cos(i),
    Math.sin(w) * Math.sin(i),
  ).applyAxisAngle(new Vector3(0, 0, 1), a)
  const unit = 149597870700 / (orbit.periapsis * (1 + e))
  const luminosity =
    body.parentId === 'sun'
      ? 1
      : (primary!.radius / 695700000) ** 2 * (primary!.temperature / 5772) ** 4
  const inertial = new Vector3()
  let disposed = false,
    flux = 0
  return {
    root,
    update(camera, direction, time, diameter?: number) {
      if (disposed) throw Error('Retired weather')
      eye.value.copy(camera).divideScalar(radius)
      sun.value.copy(direction).normalize()
      const d = eye.value.length()
      const pixels = diameter ?? (compact ? 850 : 2000) / d
      if (!(
        Number.isFinite(time) &&
        Number.isFinite(pixels) &&
        pixels >= 0 &&
        Number.isFinite(d) &&
        d > 1 &&
        sun.value.lengthSq() > 0
      ))
        throw RangeError('Invalid presentation')
      // An infinitesimally thin sheet has no projected area from its plane.
      // Skip degenerate triangles that can flicker along the rolled equator.
      if (ring) ring.visible = camera.z !== 0
      inertial.copy(sun.value).applyQuaternion(root.quaternion)
      flux = luminosity * (unit * (1 - e * inertial.dot(peri))) ** 2
      light.value = flux ** 0.09
      cloud.update(time, pixels)
      globe.material = pixels <= 56 ? far : near
    },
    stats: () => ({
      disposed,
      flux,
      light: light.value,
      detail: cloud.detail.value,
      maps: Number(!disposed),
      storm: cloud.storm.value,
      segments,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      root.clear()
      globe.geometry.dispose()
      map.dispose()
      near.dispose()
      far.dispose()
      ring?.geometry.dispose()
      sheet?.mat.dispose()
    },
  } satisfies WorldVisual<Group>
}
