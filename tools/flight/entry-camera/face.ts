import { Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector2, Vector3 } from 'three/webgpu'
import { color, mix, positionLocal, uniform, vec3 } from 'three/tsl'

// The physical panel carries continuous cues. The flight deck draws the
// matching numbers at CSS resolution, independent of the planet render scale.
export function approachFace(exposure: number) {
  const up = uniform(new Vector3())
  const levels = uniform(new Vector2())
  const p = positionLocal.xy.div(43)
  const radius = p.length()
  const level = vec3(p, p.dot(p).oneMinus().max(0).sqrt().negate()).dot(up)
  const sky = level.smoothstep(-0.03, 0.03)
  const band = level.abs().smoothstep(0.01, 0.06).oneMinus()
  const dial = mix(vec3(0.18, 0.072, 0.041), vec3(0.013, 0.17, 0.34), sky).add(band)
  const wings = p.x.abs().sub(0.42).abs().sub(0.23).max(p.y.abs().sub(0.045))
  const cue = wings.min(radius.sub(0.08)).smoothstep(-0.025, 0.025).oneMinus()
  const rim = radius.sub(1).abs().smoothstep(0, 0.07).oneMinus().mul(0.35)
  const ball = mix(dial, vec3(1.9), cue).add(rim)

  // Left, a moving horizon bar with a fixed zero index. Right, ten
  // segments fill from the bottom with commanded engine power.
  const x = positionLocal.x.abs().sub(144).abs()
  const y = positionLocal.y
  const bank = x.lessThan(78).and(y.abs().lessThan(36))
  const index = y.abs().lessThan(2).and(x.greaterThan(52))
  const bar = y.sub(levels.x.mul(32)).abs().lessThan(3).and(x.lessThan(50))
  const left = index.or(bar).select(color(0xbbeaff), color(0x183344))
  const fraction = y.add(36).div(72)
  const power = fraction.lessThan(levels.y).select(color(0x74e1ce), color(0x203948))
  const right = fraction.mul(10).fract().greaterThan(0.2).select(power, color(0x071521))
  const banks = bank.select(positionLocal.x.greaterThan(0).select(right, left), color(0x071521))
  const material = new MeshBasicNodeMaterial()
  material.colorNode = mix(ball, banks, radius.smoothstep(1, 1.06)).div(exposure)
  const mesh = new Mesh(new PlaneGeometry(484, 100), material)
  mesh.name = 'approach instruments'
  return {
    mesh,
    up: up.value,
    update(vertical: number, throttle: number) {
      // Preserve resolution near zero while still showing the sign in entry.
      levels.value.set(vertical / (2 + Math.abs(vertical)), throttle)
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
