import {
  Color,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { stellarGlare } from '../../shaders/render/glare'
import type { Body, Flight } from '../core/contracts'
import { bodyTint } from './skyColour'

interface Sightline {
  readonly offset: Vector3
  glare?: ReturnType<typeof createStarlight>
}

function clamp(x: number) {
  return Math.max(0, Math.min(1, x))
}

function smooth(x: number) {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}

/** Visible area of the luminous disc for an occultation. The tangent
 * plane uses angular radii in radians. A transit by a distant moon must
 * never black out a much larger sun. */
export function visibleDisc(sun: number, body: number, separation: number) {
  if (separation >= body + sun) return 1
  if (separation <= Math.abs(body - sun)) return body >= sun ? 0 : 1 - (body / sun) ** 2
  // Intersection area = sum of two circular segments. Normalise before
  // squaring and use the difference of squares near a large body's limb.
  const chord = ((separation - body) * (separation + body) + sun * sun) / (2 * separation)
  return clamp(
    1 - (segment(chord / sun) + segment((separation - chord) / body) * (body / sun) ** 2) / Math.PI,
  )
}

function segment(x: number) {
  if (x <= -1) return Math.PI
  if (x >= 1) return 0
  const angle = Math.acos(x)
  return angle - x * Math.sin(angle)
}

/** Camera-only response. Neither this optical depth nor the disc overlap
 * is used for forces, solar power or the pilot's attitude. */
export function createStarlight(star: Body) {
  const { material, tint, span, centre: projected, extent } = stellarGlare()
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.name = 'Stellar glare ' + star.id
  mesh.visible = false
  // After the catalogue, before the planet's air, vehicle glass and jets.
  mesh.renderOrder = -90
  const colour = new Color(bodyTint(star))
  const direction = new Vector3()
  const relative = new Vector3()
  const inverse = new Quaternion()
  let visible = 0
  let glare = 0
  let extinction = 0
  function update(
    centre: Vector3,
    camera: PerspectiveCamera,
    sources: Flight['sources'],
    lines: readonly Sightline[],
  ) {
    mesh.visible = false
    visible = glare = extinction = 0
    const distance = centre.length()
    if (distance <= star.radius) return 1
    const ratio = star.radius / distance
    const radius = Math.asin(ratio)
    direction.copy(centre).divideScalar(distance)
    relative.copy(direction).applyQuaternion(inverse.copy(camera.quaternion).invert())
    // Meter a sun just outside the frame too. Fade smoothly on the way
    // out instead of switching exposure as its centre crosses an edge.
    const m = camera.projectionMatrix.elements
    const dx = Math.abs(relative.x + (relative.z * m[8]) / m[0]) + relative.z / m[0]
    const dy = Math.abs(relative.y + (relative.z * m[9]) / m[5]) + relative.z / m[5]
    const margin = Math.max(dx, dy) - radius
    const sensitivity = smooth((0.25 - margin) / 0.38)
    if (relative.z >= 0 || sensitivity === 0) return 0
    const projection = -1 / relative.z
    projected.value.set(
      relative.x * m[0] * projection - m[8],
      relative.y * m[5] * projection - m[9],
    )

    visible = 1
    for (let i = 0; i < sources.length; i++) {
      const body = sources[i]!.body
      if (body === star) continue
      const offset = lines[i]!.offset
      const along = offset.dot(direction)
      if (along <= 0 || along >= distance) continue
      const range = offset.length()
      const edge = body.radius + (body.atmosphere?.top ?? 0)
      const perpendicular = relative.copy(offset).addScaledVector(direction, -along).length()
      if (perpendicular > edge + range * ratio) continue
      const limb = Math.asin(Math.min(1, body.radius / range))
      const angle = Math.atan2(perpendicular, along)
      // Use the deepest individual eclipse for overlapping silhouettes.
      visible = Math.min(visible, visibleDisc(radius, limb, angle))
      if (!visible) return 0
      const air = body.atmosphere
      if (air && air.scaleHeight > 0) {
        // Estimate a tangent column at the centre of the visible portion.
        // The atmosphere shell itself still filters the actual image.
        const h = Math.max(
          0,
          perpendicular - body.radius,
          (perpendicular + along * ratio - body.radius) / 2,
        )
        if (h < air.top) {
          const density = Math.min(2, air.density / 1.225)
          extinction +=
            density * Math.exp(-h / air.scaleHeight) * smooth((air.top - h) / air.scaleHeight)
        }
      }
    }

    const transmission = visible * Math.exp(-4 * extinction)
    const temperature = star.temperature > 0 ? star.temperature : 5772
    const strength = ratio * (149597870700 / 695700000) * (temperature / 5772) ** 2
    // Once resolved at close range, let the photosphere and its own
    // corona carry the detail. The lens never fills the whole viewport.
    glare = transmission * Math.min(1.25, strength) * smooth((0.07 - radius) / 0.055)
    const halfSize = Math.min(0.24, 44 * ratio)
    if (glare > 0.0001 && margin < halfSize) {
      extent.value.set(m[0], m[5]).multiplyScalar(halfSize * projection)
      span.value = halfSize / ratio
      tint.value.copy(colour).multiplyScalar(glare)
      tint.value.g *= Math.exp(-3 * extinction)
      tint.value.b *= Math.exp(-9 * extinction)
      mesh.visible = true
    }
    return sensitivity * transmission * Math.min(1, strength)
  }
  return {
    mesh,
    update,
    get visible() {
      return visible
    },
    get brightness() {
      return glare
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

/**
 * A spot meter for the background sky. Sample illuminated coverage with
 * soft-edged rays in camera space. For the few large bodies in view this
 * reuses the very same offsets as the draw, with no GPU readback.
 */
export function createLightMeter() {
  let adapted = 0
  let bright = 0
  let sunlight = 0
  const inverse = new Quaternion()
  const light = new Vector3()
  const centre = new Vector3()
  const ray = new Vector3()

  function update(
    camera: PerspectiveCamera,
    sources: Flight['sources'],
    lines: readonly Sightline[],
    seconds: number,
    photograph = false,
  ) {
    bright = sunlight = 0
    const m = camera.projectionMatrix.elements
    const dx = 1 / (7 * m[0])
    const dy = 1 / (5 * m[5])
    const width = Math.min(dx, dy)
    inverse.copy(camera.quaternion).invert()
    for (let i = 0; i < sources.length; i++) {
      const { offset, glare } = lines[i]!
      const body = sources[i]!.body
      if (glare) {
        sunlight += glare.update(offset, camera, sources, lines)
        continue
      }
      if (body.radius ** 2 < width ** 2 * offset.lengthSq()) continue
      centre.copy(offset).applyQuaternion(inverse).divideScalar(body.radius)
      if (centre.z > 1) continue
      light.subVectors(lines[0]!.offset, offset).applyQuaternion(inverse).normalize()
      const distance2 = centre.lengthSq()
      const footprint = width * Math.sqrt(distance2)
      for (let y = -4; y <= 4; y += 2) {
        for (let x = -6; x <= 6; x += 2) {
          ray.set(x * dx, y * dy, -1).normalize()
          const along = ray.dot(centre)
          if (along <= 0) continue
          const chord2 = 1 - distance2 + along * along
          if (chord2 <= -2 * footprint) continue
          const coverage = smooth(0.5 + chord2 / Math.max(0.001, 4 * footprint))
          const hit = along - Math.sqrt(Math.max(0, chord2))
          const incidence = ray.multiplyScalar(hit).sub(centre).dot(light)
          bright += coverage * smooth((incidence + 0.06) / 0.36)
        }
      }
    }
    bright = Math.min(1, bright / 35)
    const target = 1 / (1 + 4.2 * sunlight + 16 * bright)
    if (photograph) return target
    // Adapt in stops. A camera cut, paused shot or the first submission
    // needs a settled image even if we never draw a second frame.
    if (!adapted || !(seconds > 0)) adapted = target
    else {
      const ease = -Math.expm1(-seconds / (target > adapted ? 0.8 : 0.19))
      adapted *= (target / adapted) ** ease
    }
    return adapted
  }
  return {
    update,
    stats: () => ({ sunInFrame: sunlight, brightSurface: bright, skyAdaptation: adapted }),
  }
}
