import {
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { dot, float, mix, normalize, positionLocal, uniform, vec3 } from 'three/tsl'
import type { Body, Elements, WorldVisual } from '../core/contracts'
import { bodyTint } from '../render/skyColour'
import { rock } from '../../shaders/planet/rock'
import { rings } from '../../shaders/planet/rings'
import { clouds, corona, coronaRadius, photosphere } from '../../shaders/planet/sky'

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
  const root = new Group()
  const eye = uniform(new Vector3(2, 0, 0))
  const sun = uniform(new Vector3(1, 0, 0))
  const phase = uniform(0)
  const n = normalize(positionLocal)
  const facing = dot(n, normalize(eye.sub(n))).saturate()
  const mu = dot(n, sun)
  const annulus = rings(body, sun, eye, light)
  const segments = compact ? 96 : 160
  const geometry = new SphereGeometry(1, segments, segments / 2)
  const mat = new MeshBasicNodeMaterial()
  if (star) {
    mat.colorNode = photosphere({ ...body, color: bodyTint(body) }, n, facing)
  } else if (gas) {
    const direct = mu
      .max(0)
      .pow(0.74)
      .mul(annulus?.transmission ?? float(1))
    const haze = facing.oneMinus().pow(4).mul(0.35)
    mat.colorNode = mix(clouds(body, n, phase), vec3(0.62, 0.77, 0.95), haze).mul(
      direct.mul(light).add(0.004),
    )
  } else {
    mat.colorNode = rock(body, n, sun, mu).mul(light)
  }
  const globe = new Mesh(geometry, mat)
  globe.scale.setScalar(radius)
  root.add(globe)
  const halo = star ? corona(eye) : undefined
  if (halo) {
    const shell = new Mesh(geometry, halo)
    shell.scale.setScalar(radius * coronaRadius)
    root.add(shell)
  }
  const sheet = annulus && new RingGeometry(annulus.inner, annulus.outer, segments * 2)
  if (annulus && sheet) {
    const plane = new Mesh(sheet, annulus.mat)
    plane.scale.setScalar(radius)
    root.add(plane)
  }
  let disposed = false
  return {
    root,
    update(camera, direction, time) {
      eye.value.copy(camera).multiplyScalar(1 / radius)
      sun.value.copy(direction).normalize()
      if (eccentricity) {
        inertial.copy(sun.value).applyQuaternion(root.quaternion)
        const inverseAU = (1 - eccentricity.dot(inertial)) / range
        flux = inverseAU * inverseAU
        light.value = flux ** 0.09
      }
      if (gas) phase.value = (time * body.spinRate * 0.005) % (2 * Math.PI)
    },
    stats: () => ({
      status: disposed ? 'disposed' : 'ready',
      maps: 0,
      segments,
      flux,
      exposure: light.value / flux,
      phase: phase.value,
      altitude: (eye.value.length() - 1) * radius,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      root.clear()
      geometry.dispose()
      mat.dispose()
      sheet?.dispose()
      annulus?.mat.dispose()
      halo?.dispose()
    },
  }
}
