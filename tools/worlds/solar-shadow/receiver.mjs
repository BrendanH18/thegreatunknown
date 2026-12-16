import {
  DoubleSide,
  MeshBasicNodeMaterial,
  Mesh,
  InstancedMesh,
  OrthographicCamera,
  RedFormat,
  RenderTarget,
  Scene,
  Vector3,
  Quaternion,
} from 'three/webgpu'
import { If, Loop, uniform, float, vec2, vec3, texture } from 'three/tsl'

// All three opaque components fit a 10.60 m sphere. Reserve border for
// the finite Sun. The local gate study ends well before orbital range.
export const width = 24,
  size = 768,
  limit = 200
const samples = 48
const v = () => new Vector3()
export function solarReceiver() {
  const map = new RenderTarget(size, size, { depthBuffer: false, format: RedFormat })
  const x = uniform(v()),
    y = uniform(v()),
    z = uniform(v()),
    origin = uniform(v())
  const spread = uniform(0)
  // Separate switch for the probe's fully blocked direct-light control.
  const beam = uniform(1)
  function visibility(point) {
    const delta = point.sub(origin)
    const p = vec2(delta.dot(x), delta.dot(y).negate())
    const distance = delta.dot(z).negate()
    const transmission = float(1).toVar()
    const radius = distance.mul(spread)
    If(
      spread
        .greaterThan(0)
        .and(distance.greaterThan(10.6))
        .and(distance.lessThan(limit))
        .and(p.x.abs().max(p.y.abs()).lessThan(float(10.7).add(radius))),
      () => {
        // Integrate the projected disc with equal-area spiral strata.
        // The blocker lies at the craft centre for penumbra width only.
        const covered = float(0).toVar()
        Loop(samples, ({ i }) => {
          const a = float(i).mul(Math.PI * (3 - Math.sqrt(5)))
          const offset = vec2(a.cos(), a.sin())
            .mul(float(i).add(0.5).div(samples).sqrt())
            .mul(radius)
          const uv = p.add(offset).div(width).add(0.5)
          covered.addAssign(texture(map.texture, uv).level(float(0)).r)
        })
        transmission.assign(covered.div(samples).oneMinus())
      },
    )
    return transmission.mul(beam)
  }
  let disposed = false
  return {
    map,
    x,
    y,
    z,
    origin,
    spread,
    beam,
    visibility,
    dispose() {
      if (!disposed) {
        disposed = true
        map.dispose()
      }
    },
  }
}

// Render a union, never writing camera depth or borrowing the plume.
// The three position buffers stay with the owner. Rod instances have a
// private transform buffer so their teardown never retires a shared one.
export function projector(scene, root) {
  const { renderer, frame, sun, cut } = scene
  const { map, x, y, z, origin, spread } = cut.solar
  const half = width / 2
  const cam = new OrthographicCamera(-half, half, half, -half, 1, 48)
  const casters = new Scene(),
    material = new MeshBasicNodeMaterial({ side: DoubleSide, depthTest: false, depthWrite: false })
  material.colorNode = vec3(1)
  const [body, trim, rods] = root.children
  const hull = new Mesh(body.geometry, material),
    detail = new Mesh(trim.geometry, material)
  const frameMesh = new InstancedMesh(rods.geometry, material, rods.count)
  frameMesh.instanceMatrix.copy(rods.instanceMatrix)
  casters.add(hull, detail, frameMesh)
  const up = v(),
    u = v(),
    w = v(),
    light = v(),
    inverse = new Quaternion()
  const stats = {
    draws: 0,
    active: false,
    retired: false,
    bytes: size * size,
    instanceBytes: rods.count * 64,
    halfAngle: 0,
    elevation: 0,
  }
  function project(s, enabled) {
    const pos = s.ship.position
    const d = light.copy(frame.primary.position).add(pos).negate().length()
    light.normalize()
    if (light.distanceTo(s.sun) > 1e-9) throw Error('Sun and accepted sample disagree')
    const mu = up.copy(pos).normalize().dot(light)
    stats.halfAngle = Math.asin(sun.radius / d)
    stats.elevation = Math.asin(mu)
    spread.value = 0
    stats.active = false
    if (!enabled || mu <= 0 || s.clearance <= 10.6 || s.clearance >= limit || !cut.root.visible)
      return
    u.crossVectors(up, light)
    if (u.lengthSq() < 1e-10) u.set(1, 0, 0).applyQuaternion(root.quaternion).projectOnPlane(light)
    if (u.lengthSq() < 1e-10) u.set(0, 1, 0).applyQuaternion(root.quaternion).projectOnPlane(light)
    u.normalize()
    w.crossVectors(light, u)
    cam.position.copy(light).multiplyScalar(24)
    cam.up.copy(w)
    cam.lookAt(0, 0, 0)
    casters.quaternion.copy(root.quaternion)
    detail.visible = trim.visible
    frameMesh.visible = rods.visible
    if (renderer.getRenderTarget()) throw Error('Busy shadow target')
    renderer.setRenderTarget(map)
    try {
      renderer.render(casters, cam)
    } finally {
      renderer.setRenderTarget(null)
    }
    // C2205 point is interpolated eye-relative in body-fixed metres.
    inverse.copy(s.bodyRotation).invert()
    x.value.copy(u).applyQuaternion(inverse)
    y.value.copy(w).applyQuaternion(inverse)
    z.value.copy(light).applyQuaternion(inverse)
    origin.value.copy(pos).sub(frame.observer.position).applyQuaternion(inverse)
    spread.value = Math.tan(stats.halfAngle)
    stats.draws++
    stats.active = true
  }
  return {
    stats,
    project,
    dispose() {
      if (stats.retired) return
      stats.retired = true
      stats.active = false
      casters.clear()
      frameMesh.dispose()
      material.dispose()
      cut.solar.dispose()
    },
  }
}
