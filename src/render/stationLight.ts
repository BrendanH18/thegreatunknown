import { Color, MeshBasicNodeMaterial, Vector3, type Node } from 'three/webgpu'
import {
  attribute,
  mix,
  mx_noise_float,
  normalWorld,
  positionLocal,
  positionWorld,
  reflect,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import { approach, cell, foil, gaps, lamp, metal, seal } from './stationHull'

// Fade out unresolved panel lines before a distant array becomes a moiré pattern.
function line(p: Node<'float'>, width: number) {
  const pixel = p.fwidth().max(0.0001)
  const d = p.add(0.5).fract().sub(0.5).abs()
  return d
    .smoothstep(width, pixel.mul(0.64).add(width))
    .oneMinus()
    .mul(pixel.smoothstep(width, 0.46).oneMinus())
    .mul(pixel.div(width).add(1).reciprocal())
}

/** Local sky, eclipse, metal and lamps. No additions to the shared scene
 * light list or the small shadow projection owned by the ship. */
export function stationLight() {
  const material = new MeshBasicNodeMaterial()
  const sun = uniform(new Vector3())
  const sunLocal = uniform(new Vector3())
  const up = uniform(new Vector3())
  const day = uniform(1)
  const horizon = uniform(0)
  const bounce = uniform(new Color())
  const signal = uniform(new Color())
  const closed = uniform(0)
  const phase = uniform(0)
  const travel = uniform(0)
  const power = uniform(1)
  const paint = attribute('paint', 'vec4')
  const finish = paint.a.mul(255).round()
  const is = (code: number) => finish.equal(code >>> 24)
  const p = positionLocal
  const n = normalWorld
  const view = positionWorld.normalize()
  const reflected = reflect(view, n)
  const facing = view.dot(n).abs().saturate()
  const grazing = facing.oneMinus().pow(3)
  const glint = reflected.dot(sun).saturate()
  // Two occluders inside the lock sleeve and central service module.
  // Project towards the Sun in station axes, with a soft penumbra. The
  // local approximation does not render a second scene shadow map.
  function shadow(z: number, r: number) {
    const offset = vec3(0, 0, z).sub(p)
    const t = offset.dot(sunLocal)
    const d = offset.sub(sunLocal.mul(t)).length()
    return d
      .smoothstep(r - 0.22, r + 0.26)
      .oneMinus()
      .mul(t.smoothstep(0, r))
  }
  const light = day.mul(shadow(-4.1, 3.45).max(shadow(-14.3, 6.15)).oneMinus())
  const key = n.dot(sun).saturate().mul(light)
  const rim = reflected.dot(up).add(horizon)
  const earthshine = bounce.mul(n.dot(up).negate().mul(0.35).add(0.56))
  const sky = vec3(0.48, 0.69, 1).mul(n.dot(up).mul(0.019).add(0.051))
  const nearLimb = rim.abs().smoothstep(0, 0.19).oneMinus()
  const reflectedLight = bounce.mul(rim.smoothstep(-0.15, 0.1).oneMinus().add(nearLimb.mul(1.86)))
  const gloss = is(metal).or(is(foil))
  const specular = gloss.select(glint.pow(58).mul(1.82), glint.pow(26).mul(0.093))
  const spec = vec3(1, 0.85, 0.68).mul(specular).mul(light)
  const solar = vec3(1, 0.84, 0.66).mul(key).mul(1.17)
  const pigment = paint.rgb.pow(2.2)
  const metres = uv().mul(32767 / 128)
  const u = metres.x
  const v = metres.y
  const sheet = metres.mul(vec2(0.51, 0.62)).add(0.46)
  const panel = line(sheet.x, 0.014).max(line(sheet.y, 0.014))
  const lip = line(sheet.x.add(0.022), 0.011).max(line(sheet.y.add(0.022), 0.011))
  const footprint = p.fwidth().length()
  const fastener = sheet
    .add(0.5)
    .fract()
    .sub(0.5)
    .abs()
    .sub(0.061)
    .length()
    .smoothstep(0.016, 0.029)
    .oneMinus()
    .mul(footprint.smoothstep(0.04, 0.12).oneMinus())
  const relief = mx_noise_float(p.mul(vec3(17, 22, 9))).mul(
    footprint.smoothstep(0.023, 0.17).oneMinus(),
  )
  const blanket = u
    .mul(25)
    .add(v.mul(7).sin().mul(1.8))
    .sin()
    .mul(u.fwidth().smoothstep(0.008, 0.1).oneMinus())
  const wear = lip.mul(0.22).sub(panel.mul(0.76)).sub(fastener.mul(0.57)).add(relief.mul(0.126))
  const coat = pigment.mul(
    is(foil)
      .select(blanket.mul(0.17).add(relief.mul(0.62)), wear)
      .add(1),
  )

  // Work light spills onto the two sleeves of the seal. Keep the
  // pressure door darker, so a pilot can see the inner alignment sight.
  const radius = p.xy.length()
  const pool = radius.sub(3).pow2().add(p.z.add(0.24).pow2()).mul(1.65).add(1).reciprocal()
  const recess = radius.smoothstep(2.2, 2.46).oneMinus().mul(p.z.smoothstep(-2.5, 0).oneMinus())
  const deck = p.y
    .sub(5.75)
    .pow2()
    .add(p.z.add(6.06).pow2())
    .mul(4)
    .add(1)
    .reciprocal()
    .mul(p.x.abs().smoothstep(6.67, 7.44).oneMinus())
  const indirect = sky
    .add(earthshine)
    .add(signal.mul(pool).mul(0.33))
    .add(vec3(0.68, 0.34, 0.1).mul(deck))
  const diffuse = solar.add(indirect).mul(recess.mul(0.9).oneMinus())
  const sheen = reflectedLight.add(vec3(0.065, 0.092, 0.145).mul(grazing))
  const reflectedMetal = sheen.mul(gloss.select(0.68, 0.095)).add(spec)
  const lit = coat.mul(diffuse).mul(gloss.select(0.61, 1)).add(reflectedMetal)

  // Photovoltaic cells carry fine silver fingers over a dark blue
  // dielectric. The grazing response is stronger than on thermal paint.
  const bus = line(u.mul(2.5), 0.024).max(line(v.mul(1.58), 0.019))
  const film = facing
    .add(u.mul(0.015))
    .sub(v.mul(0.024))
    .sub(0.88)
    .abs()
    .smoothstep(0, 0.081)
    .oneMinus()
  const glass = pigment
    .mul(diffuse.add(0.3))
    .add(bus.mul(0.21).mul(day.add(0.19)))
    .add(vec3(0.025, 0.036, 0.08).mul(film).mul(day))
    .add(sheen.mul(grazing.add(0.12)))
    .add(glint.pow(96).mul(light).mul(0.86))
  const wave = p.x.abs().mul(0.84).add(phase).cos().max(0).pow(6)
  const chaser = vec3(1, 0.36, 0.046).mul(wave.mul(travel).add(0.68)).mul(power)
  const bars = mix(chaser, signal.mul(0.74), closed)
  const rings = is(gaps).select(signal.mul(closed.mul(3.5)), signal.mul(3.5))
  const hardware = is(cell).select(glass, lit)
  const lamps = is(lamp).select(pigment.mul(1.7), hardware)
  material.colorNode = is(approach).select(bars, is(seal).or(is(gaps)).select(rings, lamps))
  return { material, sun, sunLocal, up, day, horizon, bounce, signal, closed, phase, travel, power }
}
