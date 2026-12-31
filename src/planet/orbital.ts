import {
  type Group,
  type Node,
  Mesh,
  MeshBasicNodeMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { dot, float, mix, normalize, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl'
import type { Body, Elements, WorldVisual } from '../core/contracts'
import { bodyTint } from '../render/skyColour'
import { rock } from '../../shaders/planet/rock'
import { rings } from '../../shaders/planet/rings'
import { atmosphere, clouds, corona, coronaRadius, photosphere } from '../../shaders/planet/sky'
import { field } from '../../shaders/planet/detail'
import { weather } from '../../shaders/planet/giant'
import { circulation } from './giant'
import { orbitalDetail, OrbitalSurface } from './orbitalDetail'

// Moons supply only planetocentric orbits. Use nominal host distances.
const hostAU: Record<string, number> = {
  earth: 1,
  mars: 1.524,
  jupiter: 5.2,
  saturn: 9.58,
  uranus: 19.2,
  neptune: 30.1,
  pluto: 39.5,
}

// Ecliptic eccentricity vector. Its dot product with the outward solar
// radial gives e cos(true anomaly), even though W2 sends only direction.
function eccentricityVector(o: Elements) {
  const x = Math.cos(o.argumentOfPeriapsis)
  const y = Math.sin(o.argumentOfPeriapsis)
  const c = Math.cos(o.ascendingNode)
  const s = Math.sin(o.ascendingNode)
  const v = y * Math.cos(o.inclination)
  return new Vector3(c * x - s * v, s * x + c * v, y * Math.sin(o.inclination)).multiplyScalar(
    o.eccentricity,
  )
}

export function orbital(body: Body, compact: boolean): WorldVisual<Group> {
  const { radius, orbit, id, kind } = body
  const star = kind === 'star'
  const gas = kind === 'gas' || id === 'venus' || id === 'titan'
  const planet = body.parentId === 'sun' && orbit
  const eccentricity = planet && eccentricityVector(planet)
  const inertial = new Vector3()
  const range = planet
    ? (planet.periapsis * (1 + planet.eccentricity)) / 149597870700
    : (hostAU[body.parentId ?? ''] ?? 1)
  let flux = 1 / (range * range)
  // Local photographic exposure, normalized at Earth. Keep the outer
  // planets legible while retaining relative differences in irradiance.
  const light = uniform(flux ** 0.09)
  const map = orbitalDetail(id)
  const volume = field(map)
  const eye = uniform(new Vector3(2, 0, 0))
  const sun = uniform(new Vector3(1, 0, 0))
  const phase = uniform(0)
  const n = normalize(positionLocal)
  const annulus = rings(body, sun, eye, light)
  const segments = compact ? 96 : 160
  const geometry = new SphereGeometry(1, segments, segments / 2)
  const mat = new MeshBasicNodeMaterial()
  const giant = kind === 'gas' ? weather(circulation(body), n, body.color, volume) : undefined
  const source = star ? { ...body, color: bodyTint(body) } : undefined
  function shade(up: Node<'vec3'>) {
    const view = normalize(eye.sub(up))
    const facing = dot(up, view).saturate()
    const mu = dot(up, sun)
    if (source) return photosphere(source, up, facing, volume)
    if (gas) {
      const direct = mu
        .max(0)
        .pow(0.78)
        .mul(annulus?.transmission ?? float(1))
      const haze = facing
        .oneMinus()
        .pow(3)
        .mul(giant ? 0.31 : 0.58)
      const colour = giant?.near ?? clouds(body, up, phase, volume)
      const filter =
        id === 'titan'
          ? vec3(0.86, 0.465, 0.152)
          : id === 'venus'
            ? vec3(1.08, 0.96, 0.73)
            : vec3(0.54, 0.68, 0.91)
      return mix(colour, filter, haze).mul(direct.mul(light).add(0.003))
    }
    const ground = rock(body, up, sun, mu, view, volume)
    if (id !== 'mars') return ground.mul(light)
    const haze = facing.oneMinus().pow(3).mul(0.84)
    const dust = mix(vec3(0.24, 0.31, 0.44), vec3(1.03, 0.55, 0.28), smoothstep(-0.12, 0.41, mu))
    const sky = dust.mul(mu.max(0).mul(0.74).add(0.25)).mul(smoothstep(-0.15, 0.08, mu))
    return mix(ground, sky, haze).mul(light)
  }
  mat.colorNode = shade(n)
  const globe = new Mesh(geometry, mat)
  globe.scale.setScalar(radius)
  const air = atmosphere(body, eye, sun, light)
  const root = new OrbitalSurface(globe, shade, air?.aerial)
  const halo = source ? { mat: corona(eye, volume, source), scale: coronaRadius } : air
  if (halo) {
    const shell = new Mesh(geometry, halo.mat)
    shell.scale.setScalar(radius * halo.scale)
    root.add(shell)
  }
  const plane =
    annulus && new Mesh(new RingGeometry(annulus.inner, annulus.outer, segments * 2), annulus.mat)
  if (plane) {
    plane.scale.setScalar(radius)
    root.add(plane)
  }
  let disposed = false
  return {
    root,
    update(camera, direction, time) {
      // Use the displayed radius for shading. On a cold start below mean
      // radius, the wrong eye position would put all of Mars in limb haze.
      eye.value.copy(camera).multiplyScalar(1 / globe.scale.x)
      sun.value.copy(direction).normalize()
      if (eccentricity) {
        inertial.copy(sun.value).applyQuaternion(root.quaternion)
        const inverseAU = (1 - eccentricity.dot(inertial)) / range
        flux = inverseAU * inverseAU
        light.value = flux ** 0.09
      }
      if (plane) plane.visible = camera.z !== 0
      if (giant) giant.update(time)
      else if (gas) phase.value = (time * body.spinRate * 0.005) % (2 * Math.PI)
    },
    stats: () => ({
      status: disposed ? 'disposed' : 'ready',
      maps: Number(!disposed),
      detailBytes: disposed ? 0 : map.image.data!.byteLength,
      storm: giant?.storm.value ?? 0,
      segments,
      flux,
      exposure: light.value / flux,
      phase: giant?.phase.value ?? phase.value,
      altitude: eye.value.length() * globe.scale.x - radius,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      root.clear()
      geometry.dispose()
      mat.dispose()
      map.dispose()
      plane?.geometry.dispose()
      annulus?.mat.dispose()
      halo?.mat.dispose()
    },
  }
}
