import { MeshBasicNodeMaterial, type Texture, type Node } from 'three/webgpu'
import {
  Fn,
  Loop,
  atan,
  cross,
  dot,
  float,
  mix,
  mx_noise_float,
  normalize,
  positionLocal,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl'
import {
  width,
  rows,
  diffuseWidth,
  diffuseRows,
  type Profile,
} from '../../src/planet/scattering/tables'

type Scalar = Node<'float'>
type Vector = Node<'vec3'>
export interface Maps {
  day: Texture
  cloud: Texture
}

// Sample at texel centres. Explicit LOD in the march avoids implicit
// derivatives in control flow. The ground uses wrapped map derivatives.
function sample(map: Texture, x: Scalar, y: Scalar, w: number, h: number) {
  return texture(
    map,
    vec2(x, y)
      .mul(vec2(w - 1, h - 1))
      .add(0.5)
      .div(vec2(w, h)),
  ).level(float(0)).rgb
}

function surface(
  n: Vector,
  altitude: Scalar,
  facing: Scalar,
  light: Vector,
  sky: Vector,
  maps?: Maps,
) {
  if (!maps) {
    const relief = mx_noise_float(n.mul(12))
      .mul(0.22)
      .add(mx_noise_float(n.mul(61)).mul(0.12))
    return vec3(0.32, 0.113, 0.047).mul(relief.add(1)).mul(light)
  }
  const uv = vec2(
    atan(n.y, n.x.add(1e-8)).div(2 * Math.PI),
    n.z.clamp(-1, 1).asin().div(Math.PI),
  ).add(0.5)
  const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
  const read = (map: Texture) => texture(map, uv).grad(wrap(uv.dFdx()), wrap(uv.dFdy()))
  // Clear surface cameras. Blend in the static orbital composite above the deck.
  const detail = (scale: number) =>
    mx_noise_float(n.mul(scale)).mul(smoothstep(0.6, 2, n.fwidth().length().mul(scale)).oneMinus())
  const density = read(maps.cloud).r.mul(detail(540).mul(0.65).add(detail(1640).mul(0.4)).add(1))
  const cover = smoothstep(0.035, 0.89, density).mul(smoothstep(5200, 20000, altitude))
  // Match the orbital ocean mask. Use mean sky for unresolved reflections.
  const albedo = read(maps.day).rgb
  const sea = smoothstep(0.001, 0.004, albedo.b.sub(albedo.r.max(albedo.g))).mul(
    smoothstep(0.008, 0.055, albedo.r).oneMinus(),
  )
  const water = vec3(0.002, 0.015, 0.042).add(albedo.mul(0.46)).mul(light)
  const fresnel = facing.saturate().oneMinus().pow(5).mul(0.98).add(0.02)
  const terrain = mix(albedo.mul(light), mix(water, sky, fresnel), sea)
  return mix(terrain, light.mul(0.79), cover)
}

export const scatteringMaterial = makeMaterial(false)
export const filteredScatteringMaterial = makeMaterial(true)

function makeMaterial(filtered: boolean) {
  return function (
    p: Profile,
    direct: Texture,
    diffuse: Texture,
    eyeHeight: Scalar,
    forward: Vector,
    right: Vector,
    up: Vector,
    sun: Vector,
    meridian: Scalar,
    maps?: Maps,
  ) {
    const mat = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false })
    mat.colorNode = Fn(() => {
      const plane = forward.add(right.mul(positionLocal.x)).add(up.mul(positionLocal.y))
      const centre = normalize(plane)
      // Eye on +X, with separate altitude to retain metre-scale clearance.
      const r = eyeHeight.add(p.radius)
      const eye = vec3(r, 0, 0)
      const outside = eyeHeight.sub(p.top).mul(r.add(p.radius + p.top))
      const ground = eyeHeight.mul(r.add(p.radius))
      function march(ray: Vector) {
        const b = r.mul(ray.x)
        const chord = b.mul(b).sub(outside)
        const half = chord.max(0).sqrt()
        const start = b.negate().sub(half).max(0)
        const discriminant = b.mul(b).sub(ground)
        const hit = b.lessThan(0).and(discriminant.greaterThanEqual(0))
        const distance = ground.div(discriminant.max(0).sqrt().sub(b).max(1e-5))
        const span = hit.select(distance, half.sub(b)).sub(start).max(0)
        const cos = dot(ray, sun).clamp(-1, 1)
        const phaseR = cos
          .mul(cos)
          .add(1)
          .mul(3 / (16 * Math.PI))
        const g = vec3(...p.g)
        const phaseM = g
          .mul(g)
          .oneMinus()
          .div(
            g
              .mul(g)
              .add(1)
              .sub(g.mul(cos).mul(2))
              .pow(1.5)
              .mul(4 * Math.PI),
          )

        const through = vec3(1).toVar(),
          radiance = vec3(0).toVar()
        // Bias intervals toward the denser endpoint. Space-to-space chords
        // have an interior tangent and use uniform intervals instead.
        const cells = 40
        const edge = (u: Scalar) =>
          hit.select(u.oneMinus().pow(2).oneMinus(), b.greaterThanEqual(0).select(u.mul(u), u))
        Loop(cells, ({ i }) => {
          const a = edge(float(i).div(cells)),
            z = edge(float(i).add(1).div(cells))
          const ds = z.sub(a).mul(span)
          const d = start.add(a.add(z).mul(0.5).mul(span))
          const pos = eye.add(ray.mul(d))
          const h = pos.length().sub(p.radius).clamp(0, p.top)
          const { beam, sky } = light(h, dot(normalize(pos), sun))
          const gas = vec3(...p.gas).mul(h.div(-p.scale).exp())
          const dust = vec3(...p.aerosol).mul(h.div(-p.height).exp())
          const ozone = vec3(...p.ozone).mul(h.sub(25000).abs().div(15000).oneMinus().max(0))
          const scatter = dust.mul(vec3(...p.albedo))
          const extinction = gas.add(dust).add(ozone)
          const t = extinction.mul(ds).negate().exp()
          const source = gas
            .mul(phaseR)
            .add(scatter.mul(phaseM))
            .mul(beam)
            .add(gas.add(scatter).mul(sky))
          radiance.addAssign(through.mul(t.oneMinus()).mul(source.div(extinction.max(1e-25))))
          through.mulAssign(t)
        })
        return { radiance, through, hit, distance }
      }
      function light(h: Scalar, mu: Scalar) {
        const low = h
          .mul(h.add(2 * p.radius))
          .sqrt()
          .negate()
          .div(h.add(p.radius))
        const delta = mu.sub(low)
        const y = h.div(p.top).sqrt()
        const x = delta.div(low.oneMinus()).max(0).mul(1.1).add(0.0025).sqrt().sub(0.05)
        // At altitude Δcos is narrower than the Sun's angular radius.
        // Compare sin(elevation - horizon) with sin(apparent radius).
        const elevation = mu
          .mul(p.radius)
          .div(h.add(p.radius))
          .sub(low.mul(mu.mul(mu).oneMinus().max(0).sqrt()))
        const size = Math.sin(p.sunRadius)
        const visible = filtered
          ? smoothstep(-size, size, elevation)
          : smoothstep(-p.sunRadius, p.sunRadius, delta)
        const s = mu.abs().sqrt().mul(mu.sign()).mul(0.5).add(0.5)
        return {
          beam: sample(direct, x, y, width, rows).mul(visible),
          sky: sample(diffuse, s, y, diffuseWidth, diffuseRows),
        }
      }

      function groundLight(ray: Vector, distance: Scalar) {
        const normal = normalize(eye.add(ray.mul(distance)))
        const mu = dot(normal, sun)
        const { beam, sky } = light(float(0), mu)
        const groundNormal = normal.mul(vec3(meridian, meridian, 1))
        const lightAtGround = beam.mul(mu.max(0).div(Math.PI)).add(sky)
        return surface(groundNormal, eyeHeight, dot(normal, ray).negate(), lightAtGround, sky, maps)
      }
      const chordRadius = 2 * Math.sin(p.sunRadius / 2)
      if (!filtered) {
        const ray = centre
        const { radiance, through, hit, distance } = march(ray)
        const land = groundLight(ray, hit.select(distance, 0))
        // C705 control.
        const angle = ray.sub(sun).length()
        const aa = ray.dFdy().length().mul(0.5).max(1e-7)
        const disc = smoothstep(aa.negate(), aa, angle.sub(chordRadius)).oneMinus()
        const background = hit.select(land, vec3(disc.mul(40)))
        return radiance.add(through.mul(background)).mul(6)
      }

      // Compare the signed cosine distance to each tangent against the
      // pixel's cosine footprint. The disc test uses unit-vector chords.
      const dx = plane.dFdx().toVar(),
        dy = plane.dFdy().toVar()
      const pixel = centre.x.fwidth().max(1e-8)
      // Contract the footprint smoothly outside the tangent. Switching
      // straight to a point sample here makes thin atmospheres shimmer.
      const near = (q: Scalar) =>
        smoothstep(1, 2.5, centre.x.add(q.max(0).sqrt().div(r)).abs().div(pixel)).oneMinus()
      const limb = near(ground).max(outside.greaterThan(0).select(near(outside), 0))
      const offset = centre.sub(sun).length().sub(chordRadius)
      const discPixel = centre.fwidth().length().max(1e-8)
      const solar = offset
        .lessThanEqual(discPixel)
        .and(limb.greaterThan(0).or(offset.abs().lessThanEqual(discPixel)))
      const spread = limb.max(smoothstep(0.6, 1, offset.abs().div(discPixel)).oneMinus()).toVar()
      const count = solar.select(64, limb.greaterThan(0).select(16, 1)).toVar()
      // Small discs can fall between all the pixel samples. Integrate
      // equal solid angles on the source instead. Bilinear weights sum
      // to one across neighbours. Project dΩ to focal-plane area / cos³.
      const area = dx.length().mul(dy.length()).max(1e-16)
      const projected = area.mul(dot(sun, forward).max(0.001).pow(3))
      const tiny = smoothstep(1.5, 2.5, float(chordRadius * 2).div(projected.sqrt())).oneMinus()
      const extra = offset.lessThan(discPixel.mul(2)).and(tiny.greaterThan(0)).select(16, 0)
      const east = normalize(
        cross(
          sun,
          sun.x
            .abs()
            .lessThan(0.9)
            .select(vec3(1, 0, 0), vec3(0, 1, 0)),
        ),
      )
      const north = cross(sun, east)
      const sum = vec3(0).toVar(),
        transmitted = vec3(0).toVar()
      // A stratified pixel footprint. Both coordinates are centred even
      // for a single sample. Integrate occlusion and extinction together.
      Loop(count.add(extra).toInt(), ({ i }) => {
        const s = float(i).add(0.5).div(count)
        const t = s.mul(solar.select(23, 7)).fract()
        const pixelRay = normalize(
          plane.add(dx.mul(s.sub(0.5).mul(spread))).add(dy.mul(t.sub(0.5).mul(spread))),
        )
        const index = float(i).sub(count)
        const onSun = index.greaterThanEqual(0)
        const angle = index.mul(2.399963229728653)
        const chord = index.add(0.5).max(0).div(16).sqrt().mul(chordRadius)
        const axis = chord.mul(chord).mul(0.5).oneMinus()
        const tangential = chord.mul(chord.mul(chord).mul(0.25).oneMinus().sqrt())
        const source = sun
          .mul(axis)
          .add(east.mul(angle.cos()).add(north.mul(angle.sin())).mul(tangential))
        const ray = onSun.select(source, pixelRay).toVar()
        const { hit, radiance, through } = march(ray)
        const z = dot(ray, forward).max(0.001)
        const delta = ray.div(z).sub(plane)
        const tent = (v: Vector) => dot(delta, v).div(dot(v, v)).abs().oneMinus().max(0)
        const flux = tent(dx)
          .mul(tent(dy))
          .mul((Math.PI * chordRadius ** 2) / 16)
          .div(area.mul(z.pow(3)))
        const disc = onSun.select(
          flux.mul(count).mul(tiny),
          float(ray.sub(sun).length().lessThan(chordRadius)).mul(tiny.oneMinus()),
        )
        sum.addAssign(
          onSun.select(vec3(0), radiance).add(through.mul(disc.mul(40)).mul(float(hit.not()))),
        )
        transmitted.addAssign(through.mul(float(hit.and(onSun.not()))))
      })
      // Extend the tangent ground sample into the sky for stable explicit
      // map gradients. Only covered subrays transmit this surface term.
      const b = r.mul(centre.x).min(ground.sqrt().negate())
      const distance = ground.div(b.mul(b).sub(ground).max(0).sqrt().sub(b).max(1e-5))
      return sum
        .add(transmitted.mul(groundLight(centre, distance)))
        .mul(6)
        .div(count)
    })()
    return mat
  }
}
