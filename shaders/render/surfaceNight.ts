import { MeshBasicNodeMaterial, Vector3 } from 'three/webgpu'
import {
  attribute,
  cameraWorldMatrix,
  dot,
  float,
  fwidth,
  mix,
  normalLocal,
  normalView,
  positionView,
  smoothstep,
  uniform,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import type { Patch } from '../../src/planet/ground/contact'

// Synthetic return on the real visible facets. Encode the slant range and
// incidence to the receiver, with a thin grazing-angle cue. Preserve paint
// boundaries as classification, independent of illumination and exposure.
export function returns() {
  const hull = new MeshBasicNodeMaterial()
  const rods = new MeshBasicNodeMaterial()
  const p = positionView
  const incidence = dot(normalView, p.normalize().negate()).abs().saturate()
  const range = smoothstep(24, 43, p.length()).oneMinus()
  const rim = incidence.oneMinus().pow(9)
  const relief = incidence.pow(2.6).mul(0.94).add(0.105).mul(range.mul(0.92).add(0.4))
  const colour = vertexColor().rgb
  const seam = attribute('seam', 'vec2')
  const joint = smoothstep(0, 0.12, seam.x.min(seam.y)).mul(0.68).add(0.32)
  const cool = mix(vec3(0.042, 0.122, 0.19), vec3(0.51, 0.87, 1.07), colour.g.sqrt())
  const warm = smoothstep(0.18, 0.55, colour.r.sub(colour.b))
  const panel = mix(cool, vec3(1.14, 0.39, 0.07), warm)
  hull.colorNode = panel
    .mul(relief)
    .mul(joint)
    .add(vec3(0.19, 0.65, 0.88).mul(rim))
  rods.colorNode = vec3(0.36, 0.68, 0.8).mul(relief)
  return { hull, rods }
}

export function survey(patch: Pick<Patch, 'height' | 'east'>) {
  const enabled = uniform(0)
  const east = uniform(new Vector3()),
    north = uniform(new Vector3()),
    arm = uniform(new Vector3())
  // Reconstruct ENU on the submitted W5 triangles, after split-coordinate
  // projection. The eye-to-site offset is differenced in JS doubles.
  const delta = cameraWorldMatrix.mul(vec4(positionView, 0)).xyz.add(arm)
  const x = dot(delta, east),
    y = dot(delta, north)
  const r = x.mul(x).add(y.mul(y)).sqrt()
  const spacing = r.div(5)
  const blur = fwidth(spacing).max(0.001)
  const resolved = smoothstep(0.13, 0.48, blur).oneMinus()
  const ring = smoothstep(float(0), blur.mul(1.08), spacing.add(0.5).fract().sub(0.5).abs())
    .oneMinus()
    .mul(resolved)
  const height = attribute('bed', 'float').sub(patch.height)
  const grade = dot(normalLocal, vec3(patch.east.x, patch.east.y, patch.east.z))
  const bed = mix(
    vec3(0.01, 0.021, 0.048),
    vec3(0.027, 0.105, 0.132),
    smoothstep(-1.5, 1.5, height),
  ).mul(grade.mul(4).add(0.68).clamp(0.3, 1.1))
  const index = smoothstep(3.5, 4.5, r).mul(smoothstep(5.5, 6.5, r).oneMinus())
  const scale = mix(vec3(0.055, 0.18, 0.225), vec3(0.17, 0.42, 0.39), index)
  const meridian = smoothstep(0, fwidth(x).max(0.06), x.abs())
    .oneMinus()
    .mul(smoothstep(0, 3, y))
  // Eight compass divisions around the inner five-metre index. Only the
  // positive north spoke extends beyond the short divisions.
  const axis = x.abs().min(y.abs()).min(x.abs().sub(y.abs()).abs().mul(0.7071))
  const tick = smoothstep(0, fwidth(axis).max(0.07), axis)
    .oneMinus()
    .mul(smoothstep(0.3, 0.44, r.sub(5).abs()).oneMinus())
  const sensor = mix(
    mix(bed, scale, ring.mul(0.78)),
    vec3(0.18, 0.55, 0.52),
    meridian.mul(0.55).max(tick),
  ).mul(smoothstep(14, 115, r).oneMinus())
  return { enabled, east, north, arm, sensor }
}
