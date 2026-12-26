import type { DataTexture } from 'three/webgpu'
import {
  atan,
  attribute,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  float,
  positionGeometry,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { pointGain, pointFluxLimit, starPass } from './sky'

// Match C1002 integrated unit-V flux at a reference plate scale of
// 1/450 rad per pixel on axis (540 px high, 62° vertical field).
// Hold surface brightness fixed on zoom.
export const diffuseGain = pointGain / (0.003168 * 450 ** 2)

// Solar V flux at 1 au in zero-magnitude star units (absolute V = 4.83).
const solarV = 10 ** (-0.4 * 4.83) * ((10 * 3.085677581491367e16) / 149597870700) ** 2

export function deepMaterials(maps: readonly DataTexture[]) {
  const pass = starPass()
  const { field, points, exposure, focal, pixel, travel } = pass
  const gain = uniform(diffuseGain)
  field.depthNode = points.depthNode = float(1)
  field.vertexNode = vec4(positionGeometry.xy, 0, 1)
  const view = cameraProjectionMatrixInverse.mul(vec4(positionGeometry.xy, 0, 1))
  const d = varying(cameraWorldMatrix.mul(vec4(view.xyz, 0)).xyz).normalize()
  const horizontal = d.xy.length()
  const u = atan(d.y, horizontal.equal(0).select(1, d.x))
    .div(2 * Math.PI)
    .add(0.5)
  const row = atan(d.z, horizontal).div(Math.PI).add(0.5).mul(256)
  // Southern rows 0..128 and northern rows 127..255 share the
  // equatorial bilinear footprint. Sample both outside dynamic control flow.
  function lookup(i: number) {
    const south = texture(maps[i]!, vec2(u, row.div(129)))
    const north = texture(maps[i + 1]!, vec2(u, row.sub(127).div(129)))
    return row.lessThan(128).select(south, north)
  }
  const local = lookup(0)
  const distant = lookup(2)
  // Distant alpha is diagnostic only. The two integrated lines already
  // include local attenuation. Assign each to its containing 88 nm band.
  const transmit = vec3(local.b.mul(-0.82).exp(), local.a, local.b.mul(-1.3).exp())
  field.colorNode = distant.rgb
    .mul(transmit)
    .add(vec3(local.r, 0, local.g))
    .mul(gain)
    .mul(exposure)

  // Same pixel-centred PSF as C1002. Source.w now includes the two physical
  // columns, so do not evaluate the original analytic disc extinction.
  const source = attribute('starRay', 'vec4')
  const light = attribute('starLight', 'vec4')
  const { apparent, clip } = pass.project(source)
  // In daylight match the atmosphere's solar scale. A pixel covers
  // z³/f² steradians and the integrated point profile includes pointGain.
  // Leave the rays, interstellar columns and atmospheric path untouched.
  const daylightWeight = uniform(0)
  const solarScale = focal
    .mul(focal)
    .div(clip.w.max(0.01).pow(3))
    .div(pointGain * solarV)
  const scale = exposure.mul(daylightWeight.oneMinus()).add(solarScale.mul(daylightWeight))
  const flux = apparent.mul(scale).min(pointFluxLimit)
  const size = light.w.mul(apparent.sqrt()).mul(focal).div(clip.w.max(0.01))
  const variance = size.mul(size).add(0.44).add(flux.pow(0.75).mul(3.25)).min(16)
  const corner = uv().mul(2).sub(1).mul(pixel).mul(variance.sqrt().mul(4)).mul(clip.w)
  points.vertexNode = vec4(clip.xy.add(corner), 0, clip.w)
  const energy = flux.mul(pointGain).div(variance.mul(2 * Math.PI))
  const tint = varying(light.rgb.mul(energy))
  points.colorNode = tint.mul(pass.footprint(clip, variance))
  return { field, points, travel, exposure, gain, focal, pixel, daylightWeight }
}
