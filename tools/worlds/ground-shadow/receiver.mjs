import {
  DepthTexture,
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
import { If, Loop, uniform, float, vec2, vec3, texture, smoothstep } from 'three/tsl'

// Metres relative to the ship. Reserve space beyond every opaque vertex
// for the largest projected solar disc and the reconstruction filter.
const width = 24,
  size = 1024,
  limit = 200,
  bound = 10.6
const arm = 24,
  near = 1,
  far = 48
const v = () => new Vector3()

export function solarReceiver() {
  const map = new RenderTarget(size, size, {
    format: RedFormat,
    depthTexture: new DepthTexture(size, size),
  })
  const x = uniform(v()),
    y = uniform(v()),
    z = uniform(v()),
    origin = uniform(v())
  const spread = uniform(0),
    strength = uniform(0),
    beam = uniform(1)
  function visibility(point) {
    const delta = point.sub(origin)
    const p = vec2(delta.dot(x), delta.dot(y).negate())
    // Positive toward the Sun. The clear depth is farther than every
    // possible caster, but may still be nearer than a distant receiver.
    const receiver = delta.dot(z)
    const transmission = float(1).toVar()
    const search = float(bound).sub(receiver).mul(spread)
    If(
      strength
        .greaterThan(0)
        .and(receiver.lessThan(bound))
        .and(receiver.greaterThan(-limit))
        .and(
          p.x
            .abs()
            .max(p.y.abs())
            .lessThan(search.add(bound + width / size)),
        ),
      () => {
        const sum = float(0).toVar(),
          count = float(0).toVar()
        // PCSS. Average only sunward surfaces for a local filter radius.
        // Resolve order again per sample, never interpolate depth across
        // a silhouette, nor treat a blocker behind the receiver as opaque.
        function sample(n, radius, visit) {
          Loop(n, ({ i }) => {
            const a = float(i).mul(Math.PI * (3 - Math.sqrt(5)))
            const q = vec2(a.cos(), a.sin()).mul(float(i).add(0.5).div(n).sqrt()).mul(radius)
            const d = texture(map.depthTexture, p.add(q).div(width).add(0.5)).level(float(0)).r
            const gap = float(arm - near)
              .sub(d.mul(far - near))
              .sub(receiver)
            If(d.lessThan(1).and(gap.greaterThan(0)), () => visit(gap))
          })
        }
        sample(16, search, (gap) => {
          sum.addAssign(gap)
          count.addAssign(1)
        })
        const radius = sum
          .div(count.max(1))
          .mul(spread)
          .max((width / size) * 0.65)
          .toVar()
        const covered = float(0).toVar()
        sample(48, radius, () => {
          covered.addAssign(1)
        })
        const fade = smoothstep(-limit, -limit + 20, receiver)
        transmission.assign(covered.div(48).mul(strength).mul(fade).oneMinus())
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
    strength,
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

export function projector(scene, root) {
  const { renderer, frame, sun, cut } = scene
  const { map, x, y, z, origin, spread, strength } = cut.solar
  const half = width / 2
  const cam = new OrthographicCamera(-half, half, half, -half, near, far)
  const casters = new Scene(),
    material = new MeshBasicNodeMaterial({ side: DoubleSide })
  material.colorNode = vec3(1)
  // Borrow opaque geometry only. In particular the exhaust is a group
  // of additive meshes that must never participate, even during ignition.
  const sources = root.children.slice(0, 3)
  const gear = root.getObjectByName('earth landing gear')
  if (gear) {
    if (gear.parent !== root || gear.isInstancedMesh || gear.material.transparent)
      throw Error('Unexpected gear')
    sources.push(gear)
  }
  const copies = sources.map((source) => {
    if (!source.isMesh || !source.castShadow) throw Error('Unexpected opaque skiff')
    const copy = source.isInstancedMesh
      ? new InstancedMesh(source.geometry, material, source.count)
      : new Mesh(source.geometry, material)
    if (source.isInstancedMesh) copy.instanceMatrix.copy(source.instanceMatrix)
    casters.add(copy)
    return copy
  })
  const up = v(),
    u = v(),
    w = v(),
    light = v(),
    inverse = new Quaternion()
  const stats = {
    draws: 0,
    active: false,
    retired: false,
    gear: !!gear,
    bytes: size * size * 5,
    instanceBytes: copies.reduce((n, m) => n + (m.instanceMatrix?.array.byteLength ?? 0), 0),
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
    strength.value = 0
    stats.active = false
    if (!enabled || mu <= 0 || s.clearance >= limit || !cut.root.visible) return
    u.crossVectors(up, light)
    if (u.lengthSq() < 1e-10) u.set(1, 0, 0).applyQuaternion(root.quaternion).projectOnPlane(light)
    if (u.lengthSq() < 1e-10) u.set(0, 1, 0).applyQuaternion(root.quaternion).projectOnPlane(light)
    u.normalize()
    w.crossVectors(light, u)
    cam.position.copy(light).multiplyScalar(arm)
    cam.up.copy(w)
    cam.lookAt(0, 0, 0)
    casters.quaternion.copy(root.quaternion)
    for (let i = 0; i < sources.length; i++) {
      const m = sources[i],
        copy = copies[i]
      copy.visible = m.visible
      copy.position.copy(m.position)
      copy.quaternion.copy(m.quaternion)
      copy.scale.copy(m.scale)
    }
    if (renderer.getRenderTarget()) throw Error('Busy ground target')
    renderer.setRenderTarget(map)
    try {
      renderer.render(casters, cam)
    } finally {
      renderer.setRenderTarget(null)
    }
    inverse.copy(s.bodyRotation).invert()
    x.value.copy(u).applyQuaternion(inverse)
    y.value.copy(w).applyQuaternion(inverse)
    z.value.copy(light).applyQuaternion(inverse)
    origin.value.copy(pos).sub(frame.observer.position).applyQuaternion(inverse)
    spread.value = Math.tan(stats.halfAngle)
    strength.value = Math.min(1, (limit - s.clearance) / 20, stats.elevation / stats.halfAngle)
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
      for (const copy of copies) if (copy.isInstancedMesh) copy.dispose()
      material.dispose()
      cut.solar.dispose()
    },
  }
}
