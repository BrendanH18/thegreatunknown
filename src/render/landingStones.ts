import {
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  Quaternion,
  Vector3,
  type Scene,
  type Texture,
} from 'three/webgpu'
import { float, mix, normalWorld, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl'
import { project } from '../../shaders/planet/earthSampling'
import { oceanTint } from '../../shaders/render/landingGround'
import type { Body, Surface } from '../core/contracts'
import { flightSeeds } from '../planet/flightGround'
import { lattice, scramble } from '../planet/ground/noise'

// Sample a shell of a Cartesian lattice. A rock's identity never depends
// on a cube face, longitude seam, camera direction or previous visit.
const spacing = 6
const capacity = 880
const zAxis = new Vector3(0, 0, 1)
export function landingStones(scene: Scene, ground: Surface, seed: number) {
  const geometry = new IcosahedronGeometry(1, 0)
  const p = geometry.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      h = p.getZ(i)
    p.setXYZ(i, x * (0.92 + 0.18 * y) + h * 0.23, y - 0.17 * h, Math.min(0.71, h + x * 0.22))
  }
  geometry.computeVertexNormals()
  const light = uniform(new Vector3())
  const site = uniform(new Vector3())
  const radial = uniform(new Vector3())
  const visibility = uniform(0)
  const walking = uniform(0)
  const night = uniform(0)
  function surface(day?: Texture) {
    const material = new MeshBasicNodeMaterial({ transparent: true })
    const delta = positionWorld.sub(site)
    const distance = delta.length()
    const sun = normalWorld.dot(light).max(0).mul(1.25).add(0.23)
    const lamps = normalWorld
      .dot(delta.negate().div(distance.max(0.01)))
      .max(0)
      .mul(0.42)
      .add(0.18)
    material.colorNode = vec3(mix(sun, lamps, night))
    // Fade out before the edge of the oldest possible lattice. Changing
    // cameras, including switching to the seat, cannot expose a new ring.
    const edge = mix(smoothstep(32, 52, distance), smoothstep(5, 15, distance), night)
    // Fragments are decorative. Fade the nearest ones before they could
    // cover a planted boot. Discard invisible pixels before writing depth.
    const clear = mix(1, smoothstep(0.58, 1.1, distance), walking)
    const opacity = edge.oneMinus().mul(visibility).mul(clear)
    material.opacityNode = opacity
    const visible = opacity.greaterThan(0.001)
    material.maskNode = day
      ? visible.and(oceanTint(project(radial).surface(day, float(0)).rgb).lessThan(0.4))
      : visible
    return material
  }
  const rocks = new InstancedMesh(geometry, surface(), capacity)
  const tint = new Color()
  rocks.setColorAt(0, tint)
  rocks.name = 'Surface fragments'
  rocks.visible = false
  rocks.frustumCulled = false
  scene.add(rocks)
  const seedFor = flightSeeds(seed)
  const anchor = new Vector3()
  const centre = new Vector3()
  const point = new Vector3()
  const axis = new Vector3()
  const size = new Vector3()
  const rotation = new Quaternion(),
    twist = new Quaternion()
  const matrix = new Matrix4()
  let world: Body | undefined
  let rebuilds = 0
  function populate(body: Body) {
    const key = seedFor(body)
    const { radius, kind } = body
    const colour =
      body.id === 'earth'
        ? 0x806b51
        : kind === 'rocky'
          ? 0x868383
          : kind === 'ice'
            ? 0xb0cada
            : body.color
    world = body
    rebuilds++
    anchor.copy(centre).divideScalar(spacing).round()
    const { x, y, z } = anchor
    anchor.multiplyScalar(spacing)
    let n = 0
    for (let i = -12; i <= 12; i++)
      for (let j = -12; j <= 12; j++)
        for (let k = -12; k <= 12; k++) {
          if (i * i + j * j + k * k > 144) continue
          point.set(x + i, y + j, z + k).multiplyScalar(spacing)
          if (Math.abs(point.length() - radius) > 1.4 * spacing) continue
          const hash = lattice(key, x + i, y + j, z + k)
          point.x += (((hash & 1023) + 0.5) / 1024 - 0.5) * spacing
          point.y += ((((hash >>> 10) & 1023) + 0.5) / 1024 - 0.5) * spacing
          point.z += ((((hash >>> 20) & 1023) + 0.5) / 1024 - 0.5) * spacing
          if (Math.abs(point.length() - radius) > spacing / 2 || n >= capacity) continue
          axis.copy(point).normalize()
          const floor = ground.height(body, axis)
          if (kind === 'ocean' && !floor && body.id !== 'earth') continue
          const shape = scramble(hash)
          const r = 0.08 + ((shape & 255) / 255) ** 3 * 0.65
          size.set(
            r,
            r * (0.57 + ((shape >>> 8) & 255) / 360),
            r * (0.45 + ((shape >>> 16) & 255) / 450),
          )
          rotation
            .setFromUnitVectors(zAxis, axis)
            .multiply(twist.setFromAxisAngle(zAxis, ((shape >>> 24) * Math.PI) / 128))
          point
            .copy(axis)
            .multiplyScalar(radius + floor - r * 0.06)
            .sub(anchor)
          rocks.setMatrixAt(n, matrix.compose(point, rotation, size))
          rocks.setColorAt(n++, tint.setHex(colour).multiplyScalar(0.4 + (hash >>> 30) * 0.18))
        }
    rocks.count = n
    rocks.instanceMatrix.needsUpdate = true
    rocks.instanceColor!.needsUpdate = true
  }

  function update(
    body: Body,
    eye: Vector3,
    fixed: Vector3,
    spin: Quaternion,
    sun: Vector3,
    radius: number,
    amount: number,
    onFoot: boolean,
  ) {
    rocks.visible = amount > 0
    if (!rocks.visible) return
    centre.copy(fixed).multiplyScalar(body.radius)
    if (body !== world || centre.distanceToSquared(anchor) > 12 ** 2) populate(body)
    radial.value.copy(fixed)
    site.value.copy(fixed).multiplyScalar(radius).sub(eye).applyQuaternion(spin)
    light.value.copy(sun)
    const daylight = Math.min(
      1,
      Math.max(0, sun.dot(axis.copy(fixed).applyQuaternion(spin)) * 8 + 0.3),
    )
    walking.value = onFoot ? 1 : 0
    night.value = onFoot ? 1 - daylight : 0
    visibility.value = amount * (onFoot ? 1 : daylight)
    rocks.position.subVectors(anchor, eye).applyQuaternion(spin)
    rocks.quaternion.copy(spin)
  }
  return {
    update,
    hide() {
      rocks.visible = false
    },
    map(day?: Texture) {
      rocks.material.dispose()
      rocks.material = surface(day)
    },
    stats: () => ({ landingStones: rocks.visible ? rocks.count : 0, landingRebuilds: rebuilds }),
    dispose() {
      rocks.removeFromParent()
      rocks.dispose()
      geometry.dispose()
      rocks.material.dispose()
    },
  }
}
