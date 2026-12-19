import { AdditiveBlending, CylinderGeometry, DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu'
import {
  Discard,
  Fn,
  If,
  Loop,
  cameraFar,
  cameraNear,
  exp,
  float,
  frontFacing,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  positionGeometry,
  positionLocal,
  uniform,
  vec3,
  vec4,
  viewZToLogarithmicDepth,
} from 'three/tsl'

// Local units are nozzle radii. Integrate optically thin emission over the
// visible portion of the volume, including end-on and inside views.
export function exhaust() {
  const power = uniform(0)
  const pressure = uniform(0)
  const phase = uniform(0)
  const material = new MeshBasicNodeMaterial({
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })

  // An octagon circumscribes the emitting cone. Deform its two ends
  // with throttle and confinement. The undeformed cylinder bounds every
  // setting, so Three can still cull its original bounding sphere.
  const support = 1.4
  const mouth = 0.76
  const length = mix(11.7, 7.5, pressure).mul(power.mul(0.66).add(0.34))
  const slope = pressure.oneMinus().pow2().mul(0.256).add(0.006)
  const geometry = new CylinderGeometry(6, 6, 12, 8, 1, false, Math.PI / 8)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 6)
  const plane = positionGeometry.z.mul(length).div(12)
  const width = plane.mul(slope).add(mouth)
  material.positionNode = vec3(
    positionGeometry.xy.mul(support / (6 * Math.cos(Math.PI / 8))).mul(width),
    plane,
  )

  const beam = Fn(() => {
    const eye = modelWorldMatrixInverse.mul(vec4(0, 0, 0, 1)).xyz
    const dir = positionLocal.sub(eye).normalize()
    const axis = eye.xy.abs()
    const span = axis.x.max(axis.y).max(axis.x.add(axis.y).mul(Math.SQRT1_2))
    const inside = span
      .lessThanEqual(eye.z.mul(slope).add(mouth).mul(support))
      .and(eye.z.greaterThanEqual(0))
      .and(eye.z.lessThanEqual(length))
    Discard(inside.select(frontFacing, frontFacing.not()))

    // Project the cone into a cylinder. With w = mouth + slope * z, a
    // ray (start + dir*s, 1) / w becomes a straight line a + b*u where
    // u = s/w. Inverse-area density ds/w² is then just du/w(start).
    const start = inside.select(eye, positionLocal)
    const w = start.z.mul(slope).add(mouth)
    const a = vec4(start, 1).div(w)
    const b = vec4(dir, 0).sub(a.mul(slope.mul(dir.z)))
    const cap = length.div(length.mul(slope).add(mouth))
    const axial = dir.z.greaterThan(0).select(cap.sub(a.z), a.z).div(b.z.abs().max(1e-7))
    const d2 = b.xy.dot(b.xy).max(1e-9)
    const closest = a.xy.dot(b.xy).negate().div(d2)
    const offset = a.xy.add(b.xy.mul(closest))
    const extent = float(support * support)
      .sub(offset.dot(offset))
      .max(0)
      .div(d2)
      .sqrt()
    const lo = closest.sub(extent).max(0)
    const hi = closest.add(extent).min(axial)
    Discard(hi.lessThanEqual(lo))

    const confined = pressure.greaterThan(0.001)
    const steps = confined.select(24, 12)
    const step = hi.sub(lo).div(steps).toVar()
    const flux = vec4(0).toVar()
    Loop(steps.toInt(), ({ i }) => {
      const u = lo.add(step.mul(float(i).add(0.5)))
      const q = a.add(b.mul(u)).toVar()
      const z = q.z.div(q.w).max(0).toVar()
      const t = z.div(length).clamp()
      const compression = float(1).toVar()
      If(confined, () => {
        // Intersecting oblique shocks tighten the jet to a bright waist.
        const cell = z.mul(0.71).add(phase).fract().sub(0.5).abs().mul(2)
        const bell = mix(cell, cell.smoothstep(0, 1), 0.56)
        compression.assign(mix(1, bell.mul(0.6).add(0.51), pressure).pow2().reciprocal())
      })
      const radius = q.xy.dot(q.xy)
      const r2 = radius.mul(compression)
      const centre = exp(r2.mul(-5.1))
      const core = centre.mul(exp(z.mul(-1.22))).mul(compression)
      const sheath = exp(r2.sub(0.7).pow2().mul(-21))
      const edge = mix(sheath, centre.mul(1.45), pressure).mul(compression)
      const cool = edge.mul(t.smoothstep(0, 0.6)).mul(pressure.oneMinus())
      const veil = exp(radius.mul(-2.45))
      flux.addAssign(vec4(core, edge.sub(cool), cool, veil).mul(t.oneMinus().pow2()))
    })
    const emission = vec3(2.4, 4.15, 5.6)
      .mul(flux.x)
      .add(vec3(0.039, 0.121, 0.24).mul(flux.y))
      .add(vec3(0.042, 0.047, 0.12).mul(flux.z))
      .add(vec3(0.015, 0.046, 0.115).mul(flux.w))

    // Depth-test at the luminous segment, rather than the front of the
    // proxy. This keeps the far jet behind the nearer nozzle from the side.
    const centre = a.add(b.mul(lo.add(hi).mul(0.5)))
    const viewZ = modelViewMatrix.mul(centre).z.div(centre.w).min(cameraNear.negate())
    return vec4(emission.mul(step).mul(power).div(w), viewZ)
  })().toVar()
  material.colorNode = beam.rgb
  material.depthNode = viewZToLogarithmicDepth(beam.w, cameraNear, cameraFar).saturate()
  return { geometry, material, power, pressure, phase }
}
