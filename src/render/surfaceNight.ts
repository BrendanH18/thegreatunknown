import {
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
  type Object3D,
  Quaternion,
  type Node,
  Vector3,
} from 'three/webgpu'
import { mix } from 'three/tsl'
import { returns, survey } from '../../shaders/render/surfaceNight'
import type { Vec3 } from '../core/contracts'
import type { Patch } from '../planet/ground/contact'
import { createTerrainView } from '../planet/ground/view'
import type { createVehicle } from './vehicle'

type Site = Pick<Patch, 'height' | 'radius' | 'east' | 'north' | 'up'>
type Attach = NonNullable<Parameters<typeof createVehicle>[1]>

// Same collider order as W4 contact.ts. The skiff lacks modeled landing
// legs. Larger open collars locate the quarter-metre collider proxies.
// All marks use ordinary opaque depth and the ship's actual rigid transform.
function markers() {
  const ink = new MeshBasicMaterial({ color: 0xffac36 })
  const pads = new InstancedMesh(new SphereGeometry(0.25, 12, 8), ink, 4)
  const collars = new InstancedMesh(new TorusGeometry(0.56, 0.064, 6, 24), ink, 4)
  // Dashes along each centre-to-origin vector at one metre intervals.
  // Leave a gap to the proxy to distinguish this scale from landing legs.
  const ticks = new InstancedMesh(new CylinderGeometry(0.042, 0.042, 0.35, 6), ink, 32)
  ticks.name = 'Pad range ticks'
  pads.name = 'Pad centres'
  collars.name = 'Pad locators'
  const matrix = new Matrix4()
  const axis = new Vector3(0, 1, 0),
    direction = new Vector3(),
    point = new Vector3(),
    rotation = new Quaternion()
  let i = 0
  for (const x of [-3, 3])
    for (const y of [-3, 3]) {
      matrix.makeTranslation(x, y, 7.75)
      pads.setMatrixAt(i, matrix)
      collars.setMatrixAt(i, matrix)
      direction.set(-x, -y, -7.75).normalize()
      rotation.setFromUnitVectors(axis, direction)
      for (let j = 0; j < 8; j++) {
        point.set(x, y, 7.75).addScaledVector(direction, j + 1)
        ticks.setMatrixAt(i * 8 + j, matrix.makeRotationFromQuaternion(rotation).setPosition(point))
      }
      i++
    }
  return { pads, collars, ticks, ink }
}

// One instrument per private renderer. The adapter owns its meshes and
// materials. Terrain retains ownership of every W5 material and mask.
export function createSurfaceNight(patch: Site) {
  const grid = survey(patch)
  let select: ((active: boolean) => void) | undefined
  const vehicle: Attach = (root, body, detail, frame) => {
    if (select) throw Error('Instrument already attached')
    const optical = { body: body.material, detail: detail.material, frame: frame.material }
    const { hull, rods } = returns()
    const { pads, collars, ticks, ink } = markers()
    root.add(pads, collars, ticks)
    select = (active) => {
      body.material = active ? hull : optical.body
      detail.material = active ? hull : optical.detail
      frame.material = active ? rods : optical.frame
      pads.visible = collars.visible = ticks.visible = active
    }
    select(grid.enabled.value === 1)
    return () => {
      select?.(false)
      select = undefined
      root.remove(pads, collars, ticks)
      for (const mesh of [pads, collars, ticks]) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      ink.dispose()
      hull.dispose()
      rods.dispose()
    }
  }

  // W5 copies the base colour into the transition pair at each swap.
  // Track nodes, so a recycled material cannot wrap the survey twice.
  const adapted = new WeakSet<object>()
  function paint(node: Object3D) {
    if (!(node instanceof Mesh) || !node.geometry.hasAttribute('bed')) return
    const m = node.material
    if (
      !(m instanceof MeshBasicNodeMaterial) ||
      !m.colorWrite ||
      !m.colorNode ||
      adapted.has(m.colorNode)
    )
      return
    // W5 ground and orbitalApproach both supply RGB, including masked swaps.
    const colour = mix(m.colorNode as Node<'vec3'>, grid.sensor, grid.enabled)
    adapted.add(colour)
    m.colorNode = colour
  }
  const setup: typeof createTerrainView = (...args) => {
    const terrain = createTerrainView(...args)
    return {
      ...terrain,
      update(sample) {
        terrain.update(sample)
        terrain.root.traverseVisible(paint)
      },
    }
  }
  return {
    vehicle,
    setup,
    stats: () => ({ attached: !!select, active: grid.enabled.value === 1 }),
    set(active: boolean) {
      if (active === (grid.enabled.value === 1)) return
      grid.enabled.value = active ? 1 : 0
      select?.(active)
    },
    position(eye: Vec3, spin: Quaternion) {
      grid.east.value.copy(patch.east).applyQuaternion(spin)
      grid.north.value.copy(patch.north).applyQuaternion(spin)
      grid.arm.value
        .copy(patch.up)
        .multiplyScalar(-patch.radius - patch.height)
        .applyQuaternion(spin)
        .add(eye)
    },
  }
}
