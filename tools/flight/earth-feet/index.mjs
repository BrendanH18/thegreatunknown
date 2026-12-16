import {
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { finish } from '../../../src/render/skiff'
import { createSkiffDisplay } from '../return-skiff/index.mjs'
import { createGateRelief } from '../../worlds/gate-relief/index.mjs'
import { createSolarDisplay } from '../../worlds/solar-shadow/index.mjs'
export { skiffEye } from '../return-skiff/index.mjs'

// One static indexed batch in the pressure hull's coordinate system.
// Borrow the hull shader, including its illumination and exposure correction.
export function landingGear(material) {
  const parts = []
  const enamel = finish(0xe5e3d9)
  const alloy = finish(0xb8c4ca, 0.62, 0.31)
  const boot = finish(0x35414c, 0.16, 0.65)
  const joint = finish(0x75818b, 0.46, 0.43)
  function part(g, [color, metal, rough]) {
    g.deleteAttribute('uv')
    for (const [name, value] of [
      ['color', color.toArray()],
      ['finish', [metal, rough, 0]],
      ['seam', [1, 1]],
    ]) {
      const attribute = new Float32BufferAttribute(
        g.attributes.position.count * value.length,
        value.length,
      )
      for (let i = 0; i < attribute.count; i++) attribute.set(value, i * value.length)
      g.setAttribute(name, attribute)
    }
    parts.push(g)
  }
  function tube(a, b, radius, paint) {
    const axis = b.clone().sub(a)
    const g = new CylinderGeometry(radius, radius, axis.length(), 10)
    g.rotateX(Math.PI / 2)
    g.lookAt(axis)
    g.translate(...a.clone().lerp(b, 0.5).toArray())
    part(g, paint)
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      // The main leg starts inside the aft pearl belt. The diagonal
      // braces into the corresponding engine pod, outside its nozzle.
      const pivot = new Vector3(x * 1.05, 0.24 + y * 0.86, 3.65)
      const foot = new Vector3(x * 3, y * 3, 7.75)
      const at = (t) => pivot.clone().lerp(foot, t)
      tube(pivot, at(0.13), 0.24, joint)
      tube(at(0.12), at(0.67), 0.155, enamel)
      tube(new Vector3(x * 3.74, -0.62 + y * 0.83, 3.06), at(0.62), 0.09, alloy)
      tube(at(0.59), at(0.68), 0.195, boot)
      tube(at(0.67), at(0.93), 0.105, alloy)
      tube(at(0.89), at(0.98), 0.16, joint)
      // Rotate a pole onto +Z so even the tessellated sole reaches 8 m.
      part(new SphereGeometry(0.25, 20, 16).rotateX(Math.PI / 2).translate(...foot.toArray()), boot)
    }
  const geometry = mergeGeometries(parts)
  const mesh = new Mesh(geometry, material)
  mesh.name = 'earth landing gear'
  mesh.castShadow = true
  return mesh
}

export function createFootDisplay(scene) {
  // I154 owns the legacy R8 caster. For a depth-aware receiver the
  // caller wraps this factory in createGroundDisplay exactly once.
  const solar = scene.cut.solar
  const base =
    solar && !solar.map.depthTexture
      ? createSolarDisplay(scene)
      : createSkiffDisplay(scene, createGateRelief)
  const root = scene.main.getObjectByName('survey craft')
  const gear = landingGear(root.children[0].material)
  const g = gear.geometry
  const bytes = Object.values(g.attributes).reduce(
    (n, a) => n + a.array.byteLength,
    g.index.array.byteLength,
  )
  root.add(gear)
  function dispose() {
    if (!gear.parent) return
    scene.life.signal.removeEventListener('abort', dispose)
    root.remove(gear)
    g.dispose()
    base.dispose()
  }
  scene.life.signal.addEventListener('abort', dispose, { once: true })
  return {
    ...base,
    dispose,
    stats: () => ({ ...base.stats(), gearBytes: gear.parent ? bytes : 0 }),
  }
}
