import { Vector3 } from 'three/webgpu'
import { mix, mx_noise_float, positionLocal, smoothstep, uniform, vec2, vec3 } from 'three/tsl'

// Parallel rays through a spinning bipolar source. The observer is above
// the swept cones. Relative surface and beam brightness are illustrative.
export function lighthouse(halfAngle: number, inclination: number) {
  const axis = uniform(new Vector3())
  const phase = uniform(0)
  const field = uniform(0)
  const p = positionLocal.xy
  const r = p.length()
  const radius = 0.146
  const side = axis.xy.length()
  const direction = axis.xy.div(side)
  const along = p.dot(direction)
  const x = p.dot(vec2(direction.y.negate(), direction.x))
  const y = along.abs().div(side)
  const width = y.mul(Math.tan(halfAngle))
  const d = x.abs().div(width.max(0.006))
  const fade = smoothstep(0.34, 1.13, y).oneMinus()
  const strand = x.div(width.max(0.006))
  const texture = mx_noise_float(vec3(strand.mul(13), y.mul(3), axis.z)).add(
    mx_noise_float(vec3(strand.mul(31), y.mul(6), axis.x)).mul(0.46),
  )
  const cone = d
    .mul(-2.1)
    .exp()
    .mul(1.8)
    .add(d.sub(0.89).abs().mul(-20).exp().mul(0.4))
    .mul(texture.mul(0.49).add(1))
    .mul(fade)
  const beam = vec3(0.31, 0.62, 1.45)
    .mul(cone)
    .add(vec3(0.29, 0.18, 0.79).mul(d.mul(-0.63).exp()).mul(fade))

  // Invert three projected magnetic meridians. In each plane the
  // equatorial radius L is constant along a dipole line r = L sin²(theta).
  const fieldSheet = (azimuth: number) => {
    const u = x.div(Math.cos(azimuth))
    const z = along.sub(x.mul(axis.z).mul(Math.tan(azimuth))).div(side)
    const shell = vec2(u, z).length().pow(3).div(u.pow2().max(0.0001))
    const index = shell.sqrt().mul(12)
    const line = index.fract().sub(0.5).abs()
    const pixel = index.fwidth().max(0.018)
    const thread = smoothstep(0, pixel.mul(1.25), line)
      .oneMinus()
      .mul(smoothstep(0.07, 0.5, pixel).oneMinus())
    return thread.mul(smoothstep(0.38, 1.06, shell).oneMinus())
  }
  const lines = fieldSheet(0).add(fieldSheet(0.71).add(fieldSheet(-0.71)).mul(0.45))
  const haze = r.mul(-5.9).exp()
  const sky = beam
    .add(vec3(0.48, 0.2, 0.91).mul(haze))
    .add(mix(vec3(0.18, 0.105, 0.34), vec3(1.03, 0.57, 0.26), field).mul(lines))

  // Transform the visible hemisphere back into the rotating frame so
  // the surface texture moves with the hot poles, even at full zoom.
  // Clamp to the limb outside the disc. An unbounded normal there makes
  // the hot-cap power large enough to erase the beam in a fused mix.
  const uv = p.div(r.max(radius))
  const mu = uv.dot(uv).oneMinus().max(0).sqrt()
  const normal = vec3(uv, mu)
  const cap = normal.dot(axis).abs().pow(19)
  const projected = uv.y.mul(Math.cos(inclination)).sub(mu.mul(Math.sin(inclination)))
  const pole = uv.y.mul(Math.sin(inclination)).add(mu.mul(Math.cos(inclination)))
  const local = vec3(
    uv.x.mul(phase.cos()).add(projected.mul(phase.sin())),
    projected.mul(phase.cos()).sub(uv.x.mul(phase.sin())),
    pole,
  )
  const crust = mx_noise_float(local.mul(11))
    .mul(0.25)
    .add(mx_noise_float(local.mul(38)).mul(0.14))
  const star = vec3(0.27, 0.48, 1.19)
    .mul(mu.add(0.23).add(crust))
    .add(vec3(1.41, 1.28, 1.38).mul(cap))
    .add(vec3(0.5, 0.31, 0.82).mul(mu.oneMinus().pow(4)))
  const outside = smoothstep(-0.5, 0.5, r.sub(radius).div(r.fwidth().max(0.00001)))
  return { axis, field, phase, color: mix(star, sky, outside) }
}
