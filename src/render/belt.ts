import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Mesh,
  type PerspectiveCamera,
  DataTexture,
  RGBAFormat,
  FloatType,
  type Scene,
  Vector2,
  Vector3,
} from 'three/webgpu'
import type { Belt, Random, Settings } from '../core/contracts'
import { tracerMaterial } from '../../shaders/render/belt'

const tau = 2 * Math.PI
const bins = 256
const counts = { low: 2048, medium: 4096, high: 8192, ultra: 16384 }

// Invert a trapezoidal number density in radius. Taper the first and last
// 15% instead of stacking tracers against either edge of the annulus.
function quantile(u: number) {
  const t = 0.15
  const area = Math.min(u, 1 - u) * (1 - t)
  const x = area < t / 2 ? Math.sqrt(2 * area * t) : area + t / 2
  return u < 0.5 ? x : 1 - x
}

// Every prefix used by a preset samples the full radial distribution.
// Each bin shares only a radius and a rotation since J2000. Independent
// orbital planes and initial phases live in two immutable data tables.
export function population({ inner, outer, inclinationRms }: Belt, random: Random) {
  const radii = new Float64Array(bins)
  const turns = Array.from({ length: bins }, () => new Vector2())
  const p = new BufferAttribute(new Float32Array(4 * counts.ultra), 4)
  const q = new BufferAttribute(new Float32Array(4 * counts.ultra), 4)
  const tilts = new Float64Array(bins)
  for (let i = 0; i < bins; i++) {
    radii[i] = inner + (outer - inner) * quantile((i + random.next()) / bins)
  }
  for (let start = 0; start < counts.ultra; start += bins) {
    // Rayleigh inclinations, normalized per batch to the supplied RMS.
    let sum = 0
    for (let i = 0; i < bins; i++) {
      const square = -Math.log(1 - random.next())
      tilts[i] = Math.sqrt(square)
      sum += square
    }
    const scale = sum > 0 ? inclinationRms / Math.sqrt(sum / bins) : 0
    for (let i = 0; i < bins; i++) {
      const node = random.next() * tau
      const phase = random.next() * tau
      const tilt = tilts[i]! * scale
      const c = Math.cos(node),
        s = Math.sin(node)
      const a = Math.cos(phase),
        b = Math.sin(phase)
      const h = Math.cos(tilt),
        k = Math.sin(tilt)
      // Rz(node) Rx(tilt) Rz(phase), first two columns. Store the
      // relative reflecting area and lookup index in the spare components.
      const area = (0.05 / (1.05 - random.next())) ** 1.5
      p.setXYZW(start + i, c * a - s * h * b, s * a + c * h * b, k * b, area)
      q.setXYZW(start + i, -c * b - s * h * a, -s * b + c * h * a, k * a, i)
    }
  }

  function sample(mu: number, time: number) {
    for (let i = 0; i < bins; i++) {
      const r = radii[i]!
      const period = tau * Math.sqrt((r * r * r) / mu)
      const angle = tau * ((time % period) / period)
      turns[i]!.set(r * Math.cos(angle), r * Math.sin(angle))
    }
  }
  return { radii, turns, p, q, sample }
}

export function createBelt(scene: Scene, camera: PerspectiveCamera, belt: Belt, random: Random) {
  const { parentId, inner, outer } = belt
  const { p, q, sample, turns } = population(belt, random.fork('tracers'))
  const geometry = new BufferGeometry()
  // Orbit samples are immutable. Upload only the prefix used by the
  // preset. Retain the largest requested prefix across later changes.
  const width = Math.sqrt(counts.ultra)
  let capacity = counts.low
  function table(attribute: BufferAttribute) {
    const data = attribute.array.subarray(0, capacity * 4)
    const map = new DataTexture(data, width, capacity / width, RGBAFormat, FloatType)
    map.needsUpdate = true
    return map
  }
  const orbitP = table(p)
  const orbitQ = table(q)
  function grow(map: DataTexture, attribute: BufferAttribute) {
    map.dispose()
    map.image = { data: attribute.array.subarray(0, capacity * 4), width, height: capacity / width }
    map.needsUpdate = true
  }
  const shader = tracerMaterial(turns, orbitP, orbitQ)
  const mesh = new Mesh(geometry, shader.material)
  mesh.name = 'asteroid belt'
  mesh.visible = false
  mesh.frustumCulled = false // Test the orbital volume, not the untransformed unit quad.
  mesh.renderOrder = -1
  scene.add(mesh)
  const forward = new Vector3()
  return {
    parentId,
    hide() {
      mesh.visible = false
    },
    place(
      offset: Vector3,
      star: Vector3,
      mu: number,
      time: number,
      preset: Settings['preset'],
      height: number,
    ) {
      const distance = offset.length()
      // Suppress unresolved light from the inner system. Fade completely
      // before distant particles can pile up in a single pixel.
      const fade =
        MathUtils.smoothstep(distance, 0.6 * inner, inner) *
        (1 - MathUtils.smoothstep(distance, 2.5 * outer, 4 * outer))
      if (!fade || !(mu > 0)) return
      forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
      const focal = height * 0.5 * camera.projectionMatrix.elements[5]
      const diagonal = Math.hypot(camera.aspect, 1) * height * 0.5
      const cone = Math.atan2(diagonal + 3, focal)
      const depth = forward.dot(offset)
      const side = Math.sqrt(Math.max(0, distance * distance - depth * depth))
      if (depth < -outer || side * Math.cos(cone) - depth * Math.sin(cone) > outer) return

      sample(mu, time)
      shader.origin.value.copy(offset)
      shader.star.value.copy(star)
      shader.gain.value = fade
      shader.pixel.value = 3 / focal
      const compact = Math.min(height, height * camera.aspect) < 600
      const count = compact ? Math.min(counts[preset], counts.medium) : counts[preset]
      if (count > capacity) {
        capacity = count
        grow(orbitP, p)
        grow(orbitQ, q)
      }
      geometry.setDrawRange(0, count * 6)
      mesh.visible = true
    },
    stats: () => ({
      beltParticles: mesh.visible ? geometry.drawRange.count / 6 : 0,
      beltTextureBytes: capacity * 32,
      beltSourceBytes: capacity ? p.array.byteLength + q.array.byteLength : 0,
      beltDraws: mesh.visible ? 1 : 0,
    }),
    dispose() {
      capacity = 0
      mesh.visible = false
      mesh.removeFromParent()
      geometry.dispose()
      orbitP.dispose()
      orbitQ.dispose()
      shader.material.dispose()
    },
  }
}
