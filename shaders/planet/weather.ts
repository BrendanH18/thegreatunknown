import { MeshBasicNodeMaterial, type Data3DTexture, type Node, type Texture } from 'three/webgpu'
import {
  Fn,
  If,
  Loop,
  atan,
  dot,
  float,
  mix,
  normalize,
  positionLocal,
  reflect,
  smoothstep,
  texture,
  texture3D,
  vec2,
  vec3,
} from 'three/tsl'
import type { EarthMaps } from '../../src/core/contracts'
import {
  width,
  rows,
  diffuseWidth,
  diffuseRows,
  type Profile,
} from '../../src/planet/scattering/tables'

type S = Node<'float'>
type V = Node<'vec3'>
type View = {
  radial: V
  altitude: S
  sun: V
  forward: V
  right: V
  up: V
  rotation: Node<'vec2'>
  clouds: S
  shadows: S
  cities: S
}

function coords(n: V) {
  const r = n.xy.length()
  return vec2(atan(n.y, n.x.add(r.lessThan(1e-7).select(1e-7, 0))).mul(0.5), atan(n.z, r))
    .div(Math.PI)
    .add(0.5)
}

function hg(c: S, g: number) {
  return float((1 - g * g) / (4 * Math.PI)).div(
    float(1 + g * g)
      .sub(c.mul(2 * g))
      .pow(1.5),
  )
}

export function weatherMaterial(
  p: Profile,
  maps: EarthMaps<Texture>,
  tables: { direct: Texture; diffuse: Texture; noise: Data3DTexture },
  v: View,
  steps: { air: number; cloud: number; light: number },
  base: number,
  top: number,
) {
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false })
  const R = p.radius
  const { sun, rotation, altitude } = v

  // C705's warped grids, cell centres and finite solar disc visibility.
  function light(h: S, mu: S) {
    const low = h
      .mul(h.add(2 * R))
      .sqrt()
      .negate()
      .div(h.add(R))
    const delta = mu.sub(low)
    const y = h.div(p.top).sqrt()
    const x = delta.div(low.oneMinus()).max(0).mul(1.1).add(0.0025).sqrt().sub(0.05)
    const s = mu.abs().sqrt().mul(mu.sign()).mul(0.5).add(0.5)
    const read = (map: Texture, u: S, w: number, rows: number) =>
      texture(
        map,
        vec2(u, y)
          .mul(vec2(w - 1, rows - 1))
          .add(0.5)
          .div(vec2(w, rows)),
      ).level(float(0)).rgb
    return {
      beam: read(tables.direct, x, width, rows).mul(smoothstep(-p.sunRadius, p.sunRadius, delta)),
      sky: read(tables.diffuse, s, diffuseWidth, diffuseRows),
    }
  }

  // Smooth the sub-pixel octaves toward their expectation. Cartesian
  // coordinates stay continuous across both the date line and the poles.
  function density(n: V, h: S, footprint: S, shadow: boolean) {
    const d = vec3(
      n.x.mul(rotation.x).sub(n.y.mul(rotation.y)),
      n.y.mul(rotation.x).add(n.x.mul(rotation.y)),
      n.z,
    )
    const texel = d.xy
      .length()
      .max(0.05)
      .mul((Math.PI * R) / 1024)
    const atlas = texture(maps.cloud, coords(d)).level(footprint.div(texel).max(1).log2()).r
    const field = mix(atlas, 0.43, smoothstep(0.997, 0.99998, d.z.abs()))
    const pos = d.mul(h.add(R))
    const warp = texture3D(tables.noise, pos.div(113000))
      .level(float(0))
      .r.sub(0.5)
      .mul(smoothstep(4000, 19000, footprint).oneMinus())
    const warped = pos.add(vec3(7200, -8300, 3950).mul(warp))
    const band = (size: number) =>
      texture3D(tables.noise, warped.div(size * 8))
        .level(float(0))
        .r.sub(0.49)
        .mul(smoothstep(size * 0.18, size * 0.86, footprint).oneMinus())
    const coarse = band(31900).mul(0.79).add(band(8900).mul(0.73))
    const grain = shadow
      ? coarse
      : coarse.add(band(2870).mul(0.59)).add(band(940).mul(0.45)).add(band(270).mul(0.37))
    const mass = field.add(0.018).sqrt().mul(grain).add(field)
    const z = h.sub(base).div(top - base)
    const bottom = smoothstep(0, 0.095, z)
    const cap = smoothstep(0.7, 1, z).oneMinus()
    const tower = smoothstep(0.125, 0.84, mass.sub(z.mul(0.74)))
      .mul(bottom)
      .mul(cap)
    const veil = smoothstep(0.55, 0.78, z).mul(cap).mul(mass.sub(0.35).max(0)).mul(0.018)
    return tower.add(veil).mul(0.0018).mul(v.clouds)
  }

  // Slant optical depth in metres along the sunward chord. Quadratic
  // spacing resolves the nearest extinction even on long twilight chords.
  function depth(n: V, h: S, mu: S, footprint: S, ground = false) {
    const r = h.add(R),
      b = r.mul(mu)
    const rise = float(top)
      .sub(h)
      .max(0)
      .mul(r.add(R + top))
    const half = b.mul(b).add(rise).sqrt()
    // Ground shadows start sampling at the base, even on Low. The
    // receiver is only queried when the Sun is above its local horizon.
    const gap = base * (2 * R + base)
    const start = ground ? float(gap).div(b.mul(b).add(gap).sqrt().add(b)) : float(0)
    const path = b
      .greaterThan(0)
      .select(rise.div(half.add(b).max(1e-6)), half.sub(b))
      .sub(start)
    const tau = float(0).toVar()
    const lightCells = { start: 0, end: steps.light, type: 'int', name: 'k' } as const
    Loop(lightCells, (indices) => {
      // LoopNode supports named indices, but @types/three assumes "i".
      const { k: i } = indices as unknown as { k: Node<'int'> }
      const a = float(i).div(steps.light).pow(2),
        z = float(i).add(1).div(steps.light).pow(2)
      const ds = path.mul(z.sub(a))
      const point = n.mul(r).add(sun.mul(start.add(path.mul(z.add(a)).mul(0.5))))
      tau.addAssign(
        density(normalize(point), point.length().sub(R), footprint.max(ds.mul(0.66)), true).mul(ds),
      )
    })
    return tau
  }

  material.colorNode = Fn(() => {
    const ray = normalize(
      v.forward.add(v.right.mul(positionLocal.x)).add(v.up.mul(positionLocal.y)),
    )
    const pixel = ray.dFdy().length().max(1e-8).toVar()
    const radius = altitude.add(R),
      eye = v.radial.mul(radius)
    const b = dot(ray, v.radial).mul(radius)
    // Factor differences of squares using the separate metre altitude.
    // Rationalize the small root to preserve clearance close to the ground.
    const chord = (h: number) => {
      const c = altitude.sub(h).mul(radius.add(R + h))
      const disc = b.mul(b).sub(c)
      const half = disc.max(0).sqrt()
      const near = b
        .lessThan(0)
        .and(disc.greaterThanEqual(0))
        .select(c.div(half.sub(b).max(1e-7)), b.negate().sub(half))
      return {
        near: near.max(0),
        far: b
          .greaterThan(0)
          .and(c.lessThan(0))
          .select(c.negate().div(half.add(b).max(1e-7)), half.sub(b))
          .max(0),
        hit: b.lessThan(0).and(disc.greaterThanEqual(0)),
      }
    }
    const air = chord(p.top),
      outer = chord(top),
      inner = chord(base),
      floor = chord(0)
    const end = floor.hit.select(floor.near, air.far)
    const cos = dot(ray, sun).clamp(-1, 1)
    const phaseR = cos
      .mul(cos)
      .add(1)
      .mul(3 / (16 * Math.PI))
    const phaseM = hg(cos, p.g[0])
    const phase = hg(cos, 0.76).mul(0.83).add(hg(cos, -0.28).mul(0.17))
    const through = vec3(1).toVar(),
      radiance = vec3(0).toVar()
    const start = air.near.toVar()
    // Air, descending shell, air below deck, ascending shell, air.
    // Missing roots collapse at closest approach. Never see past terrain.
    Loop(5, ({ i }) => {
      const stop = i
        .equal(0)
        .select(
          outer.near,
          i
            .equal(1)
            .select(inner.near, i.equal(2).select(inner.far, i.equal(3).select(outer.far, end))),
        )
        .min(end)
        .max(start)
        .toVar()
      const cloudy = i.equal(1).or(i.equal(3))
      const count = cloudy.select(float(steps.cloud), float(steps.air))
      const span = stop.sub(start)
      If(span.greaterThan(0), () => {
        const cells = { start: 0, end: count, type: 'float', condition: '<', name: 'j' } as const
        Loop(cells, (indices) => {
          const { j } = indices as unknown as { j: S }
          // Concentrate samples near the viewer for long paths within the
          // deck. Short crossings get almost uniform vertical resolution.
          const bias = smoothstep(9000, 95000, span)
          const edge = (u: S) =>
            i
              .equal(0)
              .select(
                u.mul(float(2).sub(u)),
                i
                  .equal(2)
                  .select(
                    u,
                    cloudy.select(
                      mix(u.mul(u.mul(0.32).add(0.68)), u.mul(u).mul(u), bias),
                      u.mul(u),
                    ),
                  ),
              )
          const a = edge(float(j).div(count)),
            z = edge(float(j).add(1).div(count))
          const ds = z.sub(a).mul(span)
          const t = start.add(z.add(a).mul(0.5).mul(span))
          const point = eye.add(ray.mul(t))
          const n = normalize(point),
            h = point.length().sub(R).clamp(0, p.top)
          const mu = dot(n, sun)
          const { beam, sky } = light(h, mu)
          const gas = vec3(...p.gas).mul(h.div(-p.scale).exp())
          const dust = vec3(...p.aerosol).mul(h.div(-p.height).exp())
          const ozone = vec3(...p.ozone).mul(h.sub(25000).abs().div(15000).oneMinus().max(0))
          const scatter = dust.mul(vec3(...p.albedo))
          const extinction = gas.add(dust).add(ozone).toVar()
          const source = gas
            .mul(phaseR)
            .add(scatter.mul(phaseM))
            .mul(beam)
            .add(gas.add(scatter).mul(sky))
            .toVar()
          If(cloudy, () => {
            const footprint = pixel
              .mul(t)
              .div(dot(n, ray).abs().max(0.1).sqrt())
              .max(ds.mul(mix(0.26, 1.05, bias)))
            const k = density(n, h, footprint, false)
            If(k.greaterThan(0), () => {
              const glow = sky.mul(0.43).toVar()
              // No shell point can see the solar disc below this elevation.
              If(mu.greaterThan(-0.057), () => {
                const tau = depth(n, h, mu, footprint)
                const single = tau.negate().exp().mul(phase)
                const multiple = tau
                  .mul(-0.58)
                  .exp()
                  .mul(0.145)
                  .mul(smoothstep(-0.057, -0.045, mu))
                glow.addAssign(beam.mul(single.add(multiple)).add(sky.mul(multiple.mul(5))))
              })
              // A photographic shadow lift of *indirect* skylight only.
              // Broaden upward emission over several VIIRS texels.
              const lift = sky.b.mul(10000).saturate().sqrt().sqrt()
              const city = texture(maps.lights, coords(n)).level(h.div(5200).add(1)).r
              const bounce = city.mul(v.cities).mul(smoothstep(-0.1, 0, mu).oneMinus())
              const ambient = vec3(0.002, 0.005, 0.014).mul(lift).mul(k.mul(-440).exp())
              glow.addAssign(ambient.add(vec3(0.028, 0.009, 0.002).mul(bounce)))
              source.addAssign(glow.mul(k).mul(0.995))
              extinction.addAssign(vec3(k))
            })
          })
          const transmit = extinction.mul(ds).negate().exp()
          radiance.addAssign(
            through.mul(transmit.oneMinus()).mul(source.div(extinction.max(1e-25))),
          )
          through.mulAssign(transmit)
        })
      })
      start.assign(stop)
    })
    const n = normalize(eye.add(ray.mul(floor.hit.select(end, 0))))
    const uv = coords(n)
    const wrap = (d: Node<'vec2'>) => vec2(d.x.sub(d.x.round()), d.y)
    const sample = (map: Texture) => texture(map, uv).grad(wrap(uv.dFdx()), wrap(uv.dFdy()))
    const albedo = sample(maps.day).rgb
    const sea = smoothstep(0.001, 0.004, albedo.b.sub(albedo.r.max(albedo.g))).mul(
      smoothstep(0.008, 0.055, albedo.r).oneMinus(),
    )
    const water = vec3(0.002, 0.015, 0.042).add(albedo.mul(0.46))
    const mu = dot(n, sun)
    const { beam, sky } = light(float(0), mu)
    const shadow = float(1).toVar()
    If(floor.hit.and(mu.greaterThan(0)), () => {
      shadow.assign(depth(n, float(0), mu, pixel.mul(end), true).mul(v.shadows).negate().exp())
    })
    const direct = beam.mul(mu.max(0)).mul(shadow)
    const facing = dot(ray, n).negate().saturate()
    const fresnel = facing.oneMinus().pow(5).mul(0.98).add(0.02)
    const glint = dot(reflect(ray, n), sun).saturate().pow(280).mul(11)
    const terrain = mix(albedo, water, sea)
      .mul(direct.div(Math.PI).add(sky))
      .add(sky.add(direct.mul(glint)).mul(fresnel).mul(sea))
    const power = sample(maps.lights).r
    const streets = texture3D(tables.noise, n.mul(R / 37000)).level(float(0)).r
    const contrast = mix(streets.mul(1.9).pow(2), 1, smoothstep(1200, 3900, pixel.mul(end)))
    const lamps = vec3(1, 0.41, 0.1)
      .mul(power.mul(power.add(0.12)))
      .mul(contrast)
      .mul(0.18)
      .mul(smoothstep(-0.1, 0, mu).oneMinus())
      .mul(v.cities)
    const aa = pixel.mul(0.5)
    const angle = ray.sub(sun).length()
    const disc = smoothstep(aa.negate(), aa, angle.sub(2 * Math.sin(p.sunRadius / 2))).oneMinus()
    // Compact optical glare, gated by the visible fraction of the Sun.
    const horizon = altitude.mul(radius.add(R)).sqrt().div(radius)
    const visible = smoothstep(-p.sunRadius, p.sunRadius, dot(v.radial, sun).add(horizon))
    const glare = visible
      .mul(float(1).div(angle.mul(115).add(1).pow(2)))
      .mul(angle.mul(-13).exp())
      .mul(0.8)
    return radiance
      .add(through.mul(floor.hit.select(terrain.add(lamps), vec3(disc.mul(40).add(glare)))))
      .mul(6)
  })()
  return material
}
