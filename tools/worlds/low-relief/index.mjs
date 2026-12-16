import { Vector2, Vector3 } from 'three/webgpu'
import {
  Fn,
  mix,
  mx_noise_float as noise,
  positionView,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { earthRadius } from '../../../src/planet/ground/earth'
import { createApproachRelief } from '../approach-relief/adapter.mjs'

// Fixed ENU chart near the nominal C2506 patch (rounded degrees).
// PositionView interpolates the same split vertices as the depth pass.
// Project the eye in doubles before adding metre-scale fragment offsets.
const phi = (43.321 * Math.PI) / 180,
  lambda = (19.596 * Math.PI) / 180
const east = new Vector3(-Math.sin(lambda), Math.cos(lambda), 0)
const north = new Vector3(
  -Math.sin(phi) * Math.cos(lambda),
  -Math.sin(phi) * Math.sin(lambda),
  Math.cos(phi),
)
const centre = new Vector3().crossVectors(east, north)

export function createLowRelief(scene) {
  return meadow(scene)
}

// Optional private refinement shares the land hook, targets and retirement.
export function meadow(scene, refinement) {
  const offset = uniform(new Vector2()),
    e = uniform(new Vector3()),
    n = uniform(new Vector3())
  const strength = uniform(1)
  const up = new Vector3()
  let material,
    base,
    enabled = true,
    local = 0
  const detail = Fn(() => {
    const p = vec2(positionView.dot(e), positionView.dot(n)).add(offset).toVar()
    const footprint = p.dFdx().length().max(p.dFdy().length()).toVar()
    const band = (s) => smoothstep(s * 0.18, s * 0.65, footprint).oneMinus()
    const grain = (xy, s) => {
      // Rotate and offset each octave independently to break up the noise lattice.
      const a = 13.71 * s,
        c = Math.cos(a),
        t = Math.sin(a)
      const uv = vec2(xy.x.mul(c).sub(xy.y.mul(t)), xy.x.mul(t).add(xy.y.mul(c)))
      const seed = vec2(c * 17, t * 21)
      return noise(uv.div(s).add(refinement ? seed.mul(refinement.phase) : seed))
        .mul(band(s))
        .toVar()
    }
    const wind = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)))
    const warp = vec2(grain(p, 68), grain(p.add(78), 53))
      .mul(13)
      .add(wind)
      .toVar()
    const broad = grain(warp, 152).add(grain(p, 55).mul(0.44)).toVar()
    const bush = grain(warp, 19).add(grain(p, 7.3).mul(0.62)).toVar()
    const tufts = grain(wind, 2.6)
    // Clumps remain distinct when the chase footprint is already too wide
    // for individual stems. Keep the filter tied to the shorter dimension.
    const clump = grain(vec2(wind.x, wind.y.mul(0.36)), 0.62)
    const fleck = grain(p, 1.07)
    const rock = grain(wind, 0.24)
    const grit = grain(p, 0.08)
    // Broken meadow, scrub and dry sediment at several resolved scales.
    // The narrow channels follow a distorted contour, never a screen grid.
    const field = broad
      .add(bush.mul(0.62))
      .add(tufts.mul(0.39))
      .add(fleck.mul(0.24))
      .add(clump.mul(0.19))
      .add(rock.mul(0.09))
      .toVar()
    const dry = smoothstep(0.02, 0.52, field)
    const scrub = smoothstep(-0.56, -0.09, field).oneMinus()
    const contour = grain(warp, 34)
      .add(tufts.mul(0.071))
      .add(fleck.mul(0.043))
      .add(rock.mul(0.039))
      .abs()
    const seam = smoothstep(0.012, 0.085, contour)
      .oneMinus()
      .mul(band(2.5))
      .mul(smoothstep(-0.18, 0.26, field))
    const pigment = mix(vec3(0.86, 1.34, 1.42), vec3(2.1, 1.37, 1.05), dry).mul(
      mix(vec3(1), vec3(0.43, 0.59, 0.75), scrub),
    )
    const value = bush
      .mul(0.34)
      .add(tufts.mul(0.49))
      .add(fleck.mul(0.61))
      .add(clump.mul(0.64))
      .add(rock.mul(0.53))
      .add(grit.mul(0.42))
      .add(1)
      .clamp(0.28, 2.05)
    const stone = smoothstep(0.4, 0.62, rock.add(fleck.mul(0.36)).add(grit.mul(0.31)))
      .mul(band(0.3))
      .mul(0.56)
    const gain = refinement
      ? refinement.colour({ grain, wind, footprint, pigment, seam, value, rock, fleck, grit })
      : mix(pigment, vec3(2.6, 2.19, 2.35), seam.mul(0.82).max(stone)).mul(value)
    const fade = smoothstep(850, 3100, positionView.length()).oneMinus()
    return mix(vec3(1), gain, fade.mul(strength))
  })()
  function land(q) {
    const m = scene.cut.root.children[0].children[0]?.material
    if (!m || (material && m !== material))
      throw Error('Expected one published C2205 land material')
    if (!material) {
      material = m
      base = m.colorNode
      // Modulate reflected light only. Meadow grain must never darken
      // the air between the camera and a distant ridge, or city lights.
      m.colorNode = scene.cut.withDetail(detail)
      m.needsUpdate = true
    }
    offset.value.set(east.dot(q.normal), north.dot(q.normal)).multiplyScalar(earthRadius + q.h)
    local = q.normal.dot(centre) > 0 ? (refinement ? refinement.locate(offset.value) : 1) : 0
    strength.value = enabled ? local : 0
    up.crossVectors(q.right, q.direction)
    function view(dst, axis) {
      dst.set(axis.dot(q.right), axis.dot(up), -axis.dot(q.direction))
    }
    view(e.value, east)
    view(n.value, north)
  }
  const a = createApproachRelief(scene, { overlap: true, land })
  function dispose() {
    scene.life.signal.removeEventListener('abort', dispose)
    if (material) {
      material.colorNode = base
      material.needsUpdate = true
      material = base = undefined
    }
    a.dispose()
  }
  scene.life.signal.addEventListener('abort', dispose, { once: true })
  return {
    ...a,
    dispose,
    detail(value) {
      enabled = value
      strength.value = enabled ? local : 0
    },
  }
}
