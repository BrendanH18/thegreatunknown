import { mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import { meadow } from '../low-relief/index.mjs'
import { locate } from './chart.mjs'

function colour({ grain, wind, footprint, pigment, seam, value, rock, fleck, grit }) {
  // A hard bright threshold on a small fleck strobes in oblique views.
  // Broaden the transition and lose the white facets as the footprint grows.
  const blur = footprint.mul(2.8).min(0.26)
  const chips = rock.add(fleck.mul(0.36)).add(grit.mul(0.19))
  const stone = smoothstep(blur.mul(-0.3).add(0.39), blur.add(0.65), chips)
    .mul(smoothstep(0.028, 0.105, footprint).oneMinus())
    .mul(0.47)
  const cover = mix(pigment, vec3(2.6, 2.19, 2.35), seam.mul(0.82).max(stone))
  // Wind-streaked short grasses. Stretch the long direction only, keeping
  // the inherited octave filter conservative along the short axis.
  const straw = grain(vec2(wind.x, wind.y.mul(0.38)), 0.117)
  return cover.mul(value.sub(grit.mul(0.23)).add(straw.mul(0.27)).max(0.24))
}

export function createGateRelief(scene) {
  const phase = uniform(1)
  return meadow(scene, { phase, locate: (p) => locate(p, phase), colour })
}
