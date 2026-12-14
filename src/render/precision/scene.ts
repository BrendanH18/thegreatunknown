import {
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from 'three/webgpu'
import { normalLocal, normalView, positionViewDirection, uniform, uv, vec3 } from 'three/tsl'
import type { Body, Vec3 } from '../../core/contracts'
import { createRenderer } from '../index'
import { altitudes, markers, radius, sample } from './route'

// Synthetic survey target. All vertices of local features live near their
// own origins. Three composes the full hierarchy in double precision.
function fixture(body: Body) {
  const root = new Group()
  const light = uniform(new Vector3())
  function panel(size: number, color: number, x: number, y: number, z: number) {
    const mesh = new Mesh(new PlaneGeometry(size, size), new MeshBasicNodeMaterial({ color }))
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  if (body.id === 'plate') {
    panel(1, 0xff7500, 0, 0, 0)
    // Draw a contrasting plate 1 mm behind the face *last* to catch z fighting.
    panel(1, 0x0022ff, 0, 0, -0.001).renderOrder = 10
    panel(0.88, 0x263446, 0, 0, 0.001)
    panel(0.47, 0xffffff, 0, 0, 0.002).rotation.z = Math.PI / 4
    panel(0.36, 0x263446, 0, 0, 0.003).rotation.z = Math.PI / 4
    panel(0.07, 0xff7500, 0, 0, 0.004)
  } else {
    const material = new MeshBasicNodeMaterial()
    const day = normalLocal.dot(light).max(0)
    const rim = normalView.dot(positionViewDirection).clamp().oneMinus().pow(4)
    const grid = normalLocal.mul(8).fract().sub(0.5).abs()
    const line = grid.x.min(grid.y).smoothstep(0, 0.022).oneMinus()
    const water = vec3(0.01, 0.09, 0.26).mul(day.add(0.06))
    material.colorNode = water.add(vec3(0.04, 0.42, 1).mul(rim.add(line.mul(0.16))))
    root.add(new Mesh(new SphereGeometry(body.radius, 128, 96), material))
    if (body.id === 'earth') {
      const tile = panel(24, 0x153a64, 0, 0, radius + 0.15)
      const cell = uv().mul(24).add(0.5).fract().sub(0.5).abs()
      const rule = cell.x.min(cell.y).smoothstep(0, 0.025).oneMinus()
      tile.material.colorNode = vec3(0.008, 0.048, 0.11).add(vec3(0.02, 0.08, 0.14).mul(rule))
      for (const [x, y, width, elevation] of markers) {
        const z = Math.sqrt(radius ** 2 - x ** 2 - y ** 2) + elevation
        const mark = panel(width, 0x00ff36, x, y, z)
        mark.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), mark.position.clone().normalize())
      }
    }
  }
  return {
    root,
    update(_: Readonly<Vec3>, sun: Readonly<Vec3>) {
      light.value.copy(sun)
    },
    stats: () => ({}),
    dispose() {
      for (const child of root.children) {
        if (child instanceof Mesh) {
          child.geometry.dispose()
          child.material.dispose()
        }
      }
    },
  }
}

const renderer = await createRenderer(document.querySelector('canvas')!, fixture)
const output = document.querySelector('output')!
renderer.resize(960, 540, 1)
void renderer.lost.then((reason) => {
  throw new Error(reason)
})
const route = altitudes.concat(altitudes.slice(0, -1).reverse())
let index = 0
function next() {
  const h = route[index++]
  if (!h) {
    renderer.dispose()
    output.textContent = 'done'
    return
  }
  const { session, pose } = sample(h)
  // Keep the camera and all oracle targets untouched. Photograph from
  // 30 m ahead of the craft, with its entire exterior behind the eye.
  // The tile origin is one radius along the pole and we look down it.
  const ship = {
    ...session.flight.ship,
    frameId: session.flight.primary.frame.id,
    position: new Vector3()
      .copy(session.flight.primary.body.pole)
      .multiplyScalar(radius + 30)
      .add(session.flight.ship.position),
  }
  renderer.draw({ ...session, view: 'photo', flight: { ...session.flight, ship } }, pose, 1 / 60)
  output.textContent = JSON.stringify({ h, index, frame: pose.frame.id, ...renderer.stats() })
}
document.querySelector('button')!.onclick = next
next()
