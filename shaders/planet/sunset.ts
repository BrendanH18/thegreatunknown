import { MeshBasicNodeMaterial, Vector3, type Node, type Texture } from 'three/webgpu'
import {
  Fn,
  Loop,
  If,
  uniform,
  float,
  vec2,
  vec3,
  vec4,
  positionGeometry,
  output,
  screenUV,
  normalize,
  mix,
  smoothstep,
  texture,
  atan,
  uvec4,
  uint,
  bitXor,
  shiftRight,
  reflect,
  cameraNear,
  cameraFar,
  viewZToLogarithmicDepth,
} from 'three/tsl'
import { cloudVolume } from './cloudVolume'
import { cloudMotion } from './cloudMotion'
import { coastMask, waterFresnel } from './coastMask'
import type { SunsetMaps } from '../../src/planet/sunset'
import {
  width,
  rows,
  diffuseWidth,
  diffuseRows,
  type Profile,
} from '../../src/planet/scattering/tables'

type V = Node<'vec3'>
type F = Node<'float'>

// C1205 longitude gradient and pole reconstruction, south-first imagery.
function sample(map: Texture, n: V) {
  const r = n.xy.length()
  const uv = vec2(
    atan(n.y, r.equal(0).select(1, n.x)).div(2 * Math.PI),
    atan(n.z, r).div(Math.PI),
  ).add(0.5)
  const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
  const pixel = texture(map, uv).grad(wrap(uv.dFdx()), wrap(uv.dFdy()))
  const pole = texture(map, vec2(0.5, n.z.greaterThan(0).select(1, 0))).level(float(0))
  return mix(pole, pixel, smoothstep(0, Math.sin(Math.PI / map.width), r))
}

// Three supports uvec4 bit operations. Its current declarations list
// only scalar overloads. Keep the two vector overloads local.
type U = Node<'uvec4'>
const xor = bitXor as unknown as (a: U, b: U) => U
const shift = shiftRight as unknown as (a: U, b: U) => U
// Repeatable 3D value noise. Hash two horizontal quads in parallel.
// Pack signed cells through signed ints before wrapping to uint.
function noise(n: V, k: number, periodic = false, footprint = n) {
  const p = n.mul(k),
    q = p.floor(),
    s = p.fract(),
    w = s.mul(s).mul(s.mul(-2).add(3))
  const x = uint(q.x.toInt()),
    y = uint(q.y.toInt()),
    z = uint(q.z.toInt())
  const cell = (p: U) => (periodic ? p.mod(uvec4(4096)) : p)
  const xy = xor(
    cell(uvec4(x).add(uvec4(0, 1, 0, 1))).mul(uint(1597334677)),
    cell(uvec4(y).add(uvec4(0, 0, 1, 1))).mul(uint(3812015801)),
  )
  function plane(d: number) {
    const hash = xor(xy, cell(uvec4(z.add(uint(d)))).mul(uint(2798796415)))
    const a = xor(hash, shift(hash, uvec4(16))).mul(uint(2246822519))
    const entries = vec4(xor(a, shift(a, uvec4(13))))
      .mul(1 / 2147483648)
      .sub(1)
    const line = mix(entries.xz, entries.yw, w.x)
    return mix(line.x, line.y, w.y)
  }
  return mix(plane(0), plane(1), w.z).mul(
    smoothstep(0.45, 1.55, footprint.fwidth().length().mul(k)).oneMinus(),
  )
}

export function tableLight(p: Profile, tables: SunsetMaps['tables'], angular: F) {
  const R = p.radius
  // Same inverse table coordinates and finite stellar shadow as C1505.
  return (h: F, mu: F) => {
    const low = h
      .mul(h.add(2 * R))
      .sqrt()
      .negate()
      .div(h.add(R))
    const x = mu.sub(low).div(low.oneMinus()).max(0).mul(1.1).add(0.0025).sqrt().sub(0.05)
    const y = h.div(p.top).sqrt()
    const s = mu.abs().sqrt().mul(mu.sign()).mul(0.5).add(0.5)
    const read = (m: Texture, u: F, w: number, l: number) =>
      texture(
        m,
        vec2(u, y)
          .mul(vec2(w - 1, l - 1))
          .add(0.5)
          .div(vec2(w, l)),
      ).level(float(0)).rgb
    const sine = mu
      .mul(R)
      .div(h.add(R))
      .sub(low.mul(mu.pow2().oneMinus().max(0).sqrt()))
    return {
      beam: read(tables.direct, x, width, rows).mul(smoothstep(angular.negate(), angular, sine)),
      sky: read(tables.diffuse, s, diffuseWidth, diffuseRows),
    }
  }
}

export function lampLight(lamps: F, mu: F, flux: F) {
  return vec3(1, 0.39, 0.11)
    .mul(lamps.pow2())
    .mul(0.14)
    .mul(smoothstep(-0.13, 0, mu).oneMinus())
    .div(flux)
}

export function sunsetMaterial(
  p: Profile,
  { earth, coast, tables, strata }: SunsetMaps,
  depth = false,
) {
  const clouds = uniform(1)
  const rolling = uniform(new Vector3()),
    origin = uniform(new Vector3())
  const axis = uniform(new Vector3()),
    height = uniform(0),
    sun = uniform(new Vector3()),
    angular = uniform(0),
    flux = uniform(1)
  const forward = uniform(new Vector3()),
    right = uniform(new Vector3()),
    up = uniform(new Vector3())
  const R = p.radius,
    r = height.add(R)
  const eye = axis.mul(r)
  const C = (h: number) => height.sub(h).mul(r.add(R + h))
  const btm = C(0)
  const plane = forward.add(right.mul(positionGeometry.x)).add(up.mul(positionGeometry.y))
  const ray = normalize(plane)
  const b = r.mul(ray.dot(axis))
  const tangent = btm.sqrt()
  const hit = b.lessThanEqual(tangent.negate())
  // Extend the centre hit to tangency on the sky side for map derivatives.
  const distance = btm.div(
    b
      .negate()
      .max(tangent)
      .add(b.pow2().sub(btm).max(0).sqrt().mul(float(hit))),
  )
  const material = new MeshBasicNodeMaterial()
  // The preview alone borrows the unused opaque alpha channel. Preserve
  // the full linear RGB integral and keep every ordinary pass opaque.
  const preview = uniform(0)
  const covered = float(0).toVar()
  if (depth) material.outputNode = vec4(output.rgb, covered.mul(preview).oneMinus())
  material.vertexNode = vec4(positionGeometry.xy, 0, 1)
  material.depthNode = Fn(() =>
    hit.select(
      viewZToLogarithmicDepth(
        distance.div(plane.length()).negate(),
        cameraNear,
        cameraFar,
      ).saturate(),
      1,
    ),
  )()

  const light = tableLight(p, tables, angular)

  function weather(n: V) {
    const base = mix(sample(earth.cloud, n).r, 0.43, smoothstep(0.997, 0.99998, n.z))
    // Rotate and advect successive octaves in 3D to avoid a latitude
    // grid. Use the original footprint to avoid differentiating gradients.
    const turn = (p: V) =>
      vec3(p.dot(vec3(2, 2, 1)), p.dot(vec3(-2, 1, 2)), p.dot(vec3(1, -2, 2))).div(3)
    const q = turn(n)
    const warp = noise(q, 931).mul(0.00072)
    const flow = q.add(vec3(0.72, -0.83, 0.45).mul(warp))
    const fine = turn(flow)
    const detail = noise(flow, 430, false, n)
      .add(noise(fine, 1730, false, n).mul(0.87))
      .add(noise(flow, 5830, false, n).mul(0.68))
      .add(noise(fine, 19500, false, n).mul(0.45))
      .add(noise(n, 56200).mul(0.3))
    return smoothstep(0.095, 1.12, base.mul(detail.mul(0.57).add(1)).add(detail.mul(0.105)))
  }

  const motion = cloudMotion(R)
  const volume = depth
    ? cloudVolume(R, earth.cloud, sun, clouds, weather, motion.sample, strata)
    : undefined
  let field: Texture | undefined
  const composite = volume
    ? (background: Texture) => {
        field = background
      }
    : undefined
  material.colorNode = Fn(() => {
    const n = normalize(eye.add(ray.mul(distance)))
    const mu = n.dot(sun)
    const { beam, sky } = light(float(0), mu)
    // Solar ray from the surface to the nominal midpoint of the cloud deck.
    const rise = 5200 * (2 * R + 5200)
    const a = mu.max(0).mul(R)
    const shadow = weather(
      normalize(n.mul(R).add(sun.mul(float(rise).div(a.add(a.pow2().add(rise).sqrt()))))),
    )
    const direct = beam.mul(
      volume ? volume.surface(n, hit) : shadow.mul(clouds).mul(0.9).oneMinus(),
    )
    const albedo = sample(earth.day, n).rgb
    const lamps = sample(earth.lights, n).r
    const land = albedo
      .mul(noise(n, 3800).mul(0.38).add(1))
      .mul(direct.mul(mu.max(0).div(Math.PI)).add(sky))
      .add(lampLight(lamps, mu, flux))

    // Surface waves change only the specular response. The long path through
    // near-horizontal air attenuates reflected sunlight a second time.
    const sea = coastMask(coast, n).sea.toVar()
    const facing = n.dot(ray).negate().saturate()
    const reflected = reflect(ray, n)
    const swell = noise(n, 2600).add(noise(n, 18000).mul(0.74)).add(noise(n, 97000).mul(0.46))
    // A 4096-cell periodic field anchored in body metres. Add the local ray
    // offset after reducing the double eye, retaining sub-metre ripples.
    const point = origin.add(ray.mul(distance.min(5000)))
    const ripples = point.mul(vec3(3, 4, 1))
    const rollers = rolling.add(ray.mul(distance.min(50000).div(64))).mul(vec3(3, 4, 1))
    const small = noise(ripples, 1, true)
      .add(noise(ripples, 3, true).mul(0.82))
      .add(noise(ripples, 8, true).mul(0.58))
      .mul(smoothstep(1800, 4000, distance).oneMinus())
    const large = noise(rollers, 1, true)
      .mul(0.58)
      .add(noise(rollers, 5, true).mul(0.7))
      .add(noise(rollers, 18, true).mul(0.86))
      .mul(smoothstep(12000, 40000, distance).oneMinus())
    const streak = small.add(large)
    // Projected half-vector slope. Broaden the grazing lobe for the
    // unresolved solar disc and cap peak energy at the horizon.
    const half = sun.sub(ray)
    const slope = half.cross(n).length().pow2().div(half.dot(n).max(0).pow2().add(0.006))
    const glitter = slope
      .mul(-195)
      .exp()
      .mul(16)
      .add(slope.mul(-24).exp().mul(1.6))
      .mul(swell.mul(0.48).add(streak.mul(2.1)).add(1).max(0))
    const fresnel = waterFresnel(facing)
    const water = albedo
      .mul(0.34)
      .add(vec3(0.002, 0.014, 0.036))
      .mul(direct.mul(mu.max(0).div(Math.PI)).add(sky))
    const mirror = sky.toVar()
    // Quadratic spacing concentrates samples near the surface on upward
    // paths. The main march splits at closest approach for sky chords.
    const scatter = (pos: V, ds: F, cos: F) => {
      const h = pos.length().sub(R).clamp(0, p.top)
      const { beam, sky } = light(h, normalize(pos).dot(sun))
      const gas = vec3(...p.gas).mul(h.div(-p.scale).exp())
      const dust = vec3(...p.aerosol).mul(h.div(-p.height).exp())
      const ozone = vec3(...p.ozone).mul(h.sub(25000).abs().div(15000).oneMinus().max(0))
      const aerosol = dust.mul(vec3(...p.albedo))
      const g = p.g[0]
      const phaseM = float((1 - g * g) / (4 * Math.PI)).div(
        float(1 + g * g)
          .sub(cos.mul(2 * g))
          .pow(1.5),
      )
      const phaseR = cos
        .pow2()
        .add(1)
        .mul(3 / (16 * Math.PI))
      const extinction = gas.add(dust).add(ozone)
      const source = gas
        .mul(phaseR)
        .add(aerosol.mul(phaseM))
        .mul(beam)
        .add(gas.add(aerosol).mul(sky))
      return { tau: extinction.mul(ds), emission: source.mul(ds) }
    }
    If(sea.greaterThan(0).and(hit), () => {
      const k = facing.mul(R)
      const end = k
        .pow2()
        .add(p.top * (2 * R + p.top))
        .sqrt()
        .sub(k)
      const t = vec3(1).toVar()
      mirror.assign(vec3(0))
      Loop(12, ({ i }) => {
        const d = float(i).div(12).pow2().mul(end),
          z = float(i).add(1).div(12).pow2().mul(end)
        const { tau, emission } = scatter(
          n.mul(R).add(reflected.mul(d.add(z).mul(0.5))),
          z.sub(d),
          reflected.dot(sun),
        )
        const tr = tau.negate().exp()
        mirror.addAssign(t.mul(tr.oneMinus()).mul(emission.div(tau.max(1e-18))))
        t.mulAssign(tr)
      })
    })
    const ocean = mix(
      water,
      mirror.mul(swell.mul(0.09).add(streak.mul(0.34)).add(0.64).max(0)).add(direct.mul(glitter)),
      fresnel,
    )
    const surface = mix(land, ocean, sea).toVar()

    // Clip both branches of the 4–6.4 km shell against the visible chord.
    // Average long grazing chords separately. Deposit optical depth
    // by actual segment overlap, so a long integration step cannot skip it.
    const exit = b.pow2().sub(C(p.top)).max(0).sqrt()
    const start = b.negate().sub(exit).max(0)
    const end = exit.sub(b).max(start)
    const outer = b.pow2().sub(C(6400)).max(0).sqrt()
    const inner = b.pow2().sub(C(4000)).max(0).sqrt()
    const cos = ray.dot(sun).clamp(-1, 1)
    function layer(lo: F, hi: F) {
      const x = lo.sub(b).clamp(start, end)
      const y = hi.sub(b).clamp(start, end)
      const pos = eye.add(ray.mul(x.add(y).mul(0.5)))
      const normal = normalize(pos)
      const local = weather(normal).toVar()
      // A grazing branch can be 175 km long. Sampling one weather
      // column there can open an implausible slit through the whole deck.
      // Average in optical depth, tapering at the bottom and top.
      const path = y.sub(x)
      const mean = float(0).toVar()
      If(path.greaterThan(18000), () => {
        Loop(10, ({ i }) => {
          const along = x.add(path.mul(float(i).add(0.5).div(10)))
          const point = eye.add(ray.mul(along))
          const dir = normalize(point)
          const r = dir.xy.length()
          const uv = vec2(
            atan(dir.y, r.equal(0).select(1, dir.x)).div(2 * Math.PI),
            atan(dir.z, r).div(Math.PI),
          ).add(0.5)
          const value = texture(earth.cloud, uv).level(float(0)).r
          const base = mix(value, 0.43, smoothstep(0.997, 0.99998, dir.z))
          const weight = point
            .length()
            .sub(R + 5200)
            .div(1200)
            .pow2()
            .oneMinus()
            .saturate()
          mean.addAssign(smoothstep(0.095, 1.12, base).pow2().mul(weight).mul(0.15))
        })
      })
      const cover = mix(local.pow2(), mean, smoothstep(18000, 65000, path)).sqrt()
      const sunward = normal.dot(sun)
      const { beam, sky } = light(pos.length().sub(R).clamp(4000, 6400), sunward)
      const silver = cos.max(0).pow(38).mul(cover.oneMinus()).mul(0.29)
      const diffuse = sunward
        .max(0)
        .mul(0.145)
        .add(ray.dot(normal).negate().mul(0.032))
        .add(0.054)
        .mul(cover.mul(0.54).add(0.52))
      const colour = beam.mul(diffuse.add(silver)).add(sky.mul(1.24))
      const density = cover
        .pow2()
        .mul(clouds)
        .mul(2.45 / 2400)
      return { x: x.toVar(), y: y.toVar(), density: density.toVar(), colour: colour.toVar() }
    }
    const classic = volume
      ? undefined
      : { near: layer(outer.negate(), inner.negate()), far: layer(inner, outer) }
    const local = volume?.detail(eye, ray, b, height, hit.select(distance, end))
    // Far sky and disc share the same gas and cloud transmittance.
    // Only C1905 radiance is scaled by local stellar flux.
    const space = field ? texture(field, screenUV).level(float(0)).rgb.div(flux).toVar() : undefined
    // Resolve planet occultation and transmitted disc together. Evaluate
    // the map and cloud footprints outside non-uniform control flow.
    const dx = plane.dFdx().toVar(),
      dy = plane.dFdy().toVar()
    const horizon = b.add(tangent).abs().div(b.fwidth().max(0.001))
    const foot = ray.dFdy().length().max(1e-7)
    const rim = ray.sub(sun).length().sub(angular).abs().div(foot)
    const spread = smoothstep(0.6, 1.6, horizon.min(rim)).oneMinus().toVar()
    const count = spread.greaterThan(0).select(8, 1).toVar()
    const sum = vec3(0).toVar()
    if (depth) covered.assign(0)
    Loop(count.toInt(), ({ i }) => {
      const u = float(i).add(0.5).div(count)
      const dir = normalize(
        plane
          .add(dx.mul(u.sub(0.5).mul(spread)))
          .add(dy.mul(u.mul(3).fract().sub(0.5).mul(spread))),
      )
      const b = dir.dot(axis).mul(r)
      const ground = b.lessThanEqual(tangent.negate())
      const exit = b.pow2().sub(C(p.top)).max(0).sqrt()
      const start = b.negate().sub(exit).max(0)
      const range = btm.div(b.negate().max(tangent).add(b.pow2().sub(btm).max(0).sqrt()))
      const end = ground.select(range, exit.sub(b)).max(start)
      const air = vec3(0).toVar(),
        through = vec3(1).toVar()
      const span = end.sub(start)
      const pivot = b.negate().sub(start).div(span.max(0.001)).saturate()
      // Inverse quadratic map, continuously biased to the nearest endpoint
      // or the interior tangent, with samples on both sides of the minimum.
      const edge = (u: F) => {
        const q = pivot.sqrt().add(pivot.oneMinus().sqrt()).mul(u).sub(pivot.sqrt())
        return start.add(span.mul(pivot.add(q.mul(q.abs()))))
      }
      const column = volume?.column(eye, dir, b, height, end, local!)
      Loop(36, ({ i }) => {
        const x = edge(float(i).div(36)),
          y = edge(float(i).add(1).div(36))
        const { tau, emission } = scatter(
          eye.add(dir.mul(x.add(y).mul(0.5))),
          y.sub(x),
          dir.dot(sun).clamp(-1, 1),
        )
        let total: V, source: V
        if (column) {
          const cell = column(x, y, light)
          total = tau.add(cell.tau)
          source = emission.add(cell.emission)
        } else {
          const { near, far } = classic!
          const amount = (layer: typeof near) =>
            y.min(layer.y).sub(x.max(layer.x)).max(0).mul(layer.density)
          const front = amount(near),
            back = amount(far)
          total = tau.add(front).add(back)
          source = emission.add(near.colour.mul(front)).add(far.colour.mul(back))
        }
        const t = total.negate().exp()
        air.addAssign(through.mul(t.oneMinus()).mul(source.div(total.max(1e-18))))
        through.mulAssign(t)
      })
      const chord = dir.sub(sun).length()
      const aa = foot.mul(0.15)
      const open = smoothstep(aa.negate(), aa, chord.sub(angular))
      if (depth) covered.addAssign(ground.select(0, open.oneMinus()).div(count))
      const disc = vec3(open.oneMinus().div(angular.pow2().mul(Math.PI)))
      const background = space ? disc.add(space.mul(open)) : disc
      sum.addAssign(air.add(through.mul(ground.select(surface, background))))
    })
    // Normalized to sunlight at 1 AU. Keep exposure outside the HDR
    // target so the unattenuated solar disc fits within binary16.
    return sum.div(count).mul(flux)
  })()
  return {
    material,
    preview,
    composite,
    motion,
    clouds,
    rolling,
    origin,
    axis,
    height,
    sun,
    angular,
    flux,
    forward,
    right,
    up,
  }
}
