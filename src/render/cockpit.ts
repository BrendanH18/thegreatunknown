import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Quaternion,
  type Vector3,
  type MeshStandardNodeMaterial,
  type PerspectiveCamera,
} from 'three/webgpu'
import { uv, vec3 } from 'three/tsl'
import { cabinMaterial, type CabinLight } from '../../shaders/vehicle/cabin'
import type { Session, Vec3 } from '../core/contracts'
import { instruments } from './instruments'
import { dressPanels } from './craftPanels'
import { Panels, finish, type Point } from './skiff'

const graphite = finish(0x242e39, 0.28, 0.34, 0.11)
const gasket = finish(0x0e141b)
const metal = finish(0x94a8b4, 0.8, 0.29)
const steel = finish(0x495763, 0.54, 0.36, 0.18)
const ivory = finish(0xe1ded1, 0.1, 0.38, 0.08)
const orange = finish(0xff6618, 0.25, 0.32, 0.2)
const lamp = finish(0xb4dcff, 0, 0.5, 1.3)

// Cross-sections in millimetres. The upper binnacle leaves a clear strip
// below boresight for the limb at the actual insertion attitude.
function binnacle() {
  const frame = new Panels()
  function rim(w: number, h: number, z: number, c: number): Point[] {
    return [
      [-w + c, -h, z],
      [w - c, -h, z],
      [w, -h + c, z],
      [w, h - c, z],
      [w - c, h, z],
      [-w + c, h, z],
      [-w, h - c, z],
      [-w, -h + c, z],
    ]
  }
  frame.solid(steel, rim(284, 83, -116, 39), rim(280, 78, -26, 26))
  frame.strip(ivory, rim(280, 78, -26, 26), rim(269, 71, -5, 18))
  frame.strip(metal, rim(269, 71, -5, 18), rim(266, 68, 0, 17))
  frame.strip(graphite, rim(266, 68, 0, 17), rim(248, 55, 3, 7))
  frame.strip(gasket, rim(248, 55, 3, 7), rim(241, 49, -5, 3))
  for (const s of [-1, 1]) {
    const x = 170 * s
    frame.box(gasket, x, 330, -88, 37, 253, 27)
    frame.box(graphite, x, 330, -60, 32, 253, 6)
    frame.box(metal, x - 21, 330, -53, 2, 253, 1)
    frame.box(ivory, x, 101, -61, 39, 22, 12)
    frame.box(graphite, x, 101, -48, 30, 14, 2)
    for (let i = -2; i <= 2; i++) frame.box(metal, x + 11 * i, 101, -45, 2, 9, 1)
    frame.box(gasket, 110 * s, -64, 2, 47, 3, 1)
    frame.box(lamp, 110 * s, -64, 3, 42, 1, 1)
    for (const y of [-39, 39]) {
      frame.box(metal, 256 * s, y, 3, 4, 4, 1)
      frame.box(gasket, 256 * s, y, 4, 2, 1, 1)
    }
    for (let j = -2; j <= 2; j++) frame.box(gasket, 256 * s, j * 9, 3, 5, 2, 1)
  }
  frame.box(orange, -187, -64, 2, 19, 3, 1)
  frame.box(graphite, 0, 342, -115, 155, 256, 15)
  frame.box(steel, 0, 91, -89, 132, 5, 11)
  for (let i = -11; i <= 11; i++) frame.box(gasket, i * 10, 116, -98, 3, 14, 3)
  return frame
}

function surround() {
  const frame = new Panels()
  for (const s of [-1, 1]) {
    // Bent canopy bows with inner seals, exposed rails and service collars.
    function section(x: number, y: number, z: number, w: number): Point[] {
      return [
        [s * x - w, y, z - 55],
        [s * x + w, y, z - 55],
        [s * x + w, y, z],
        [s * x - w, y, z],
      ]
    }
    function rail(x: number, z: number, w: number, paint: ReturnType<typeof finish>) {
      const a = section(480 + x, -600, z + 145, w)
      const b = section(438 + x, 209, z, w)
      const c = section(263 + x, 489, z, w)
      frame.solid(paint, b, a)
      frame.solid(paint, c, b)
    }
    rail(0, -1015, 29, steel)
    rail(-30, -1021, 5, gasket)
    rail(-6, -1006, 11, ivory)
    rail(-17, -1002, 2, metal)
    rail(11, -996, 5, graphite)
    rail(18, -995, 1, metal)
    rail(24, -995, 2, gasket)
    // Sleeves overlap the joint in the glazing seal.
    const x = s * 437
    frame.box(gasket, x, 210, -997, 41, 39, 15)
    frame.box(steel, x, 210, -979, 39, 34, 5)
    frame.box(graphite, x, 210, -973, 35, 31, 2)
    for (const dx of [-23, 23])
      for (const y of [190, 230]) {
        frame.box(metal, x + dx, y, -970, 3, 4, 2)
        frame.box(gasket, x + dx, y, -967, 1, 2, 1)
      }
    frame.box(gasket, x, 171, -988, 32, 5, 10)
    frame.box(lamp, x, 171, -977, 21, 1, 2)
    for (let i = 0; i < 7; i++) frame.box(gasket, x, 188 + i * 7, -969, 13, 2, 2)
    for (let i = 0; i < 4; i++) {
      const y = 70 - i * 180
      const u = s * (438 + ((209 - y) * 42) / 809)
      const z = -1006 + ((209 - y) * 145) / 809
      frame.box(graphite, u, y, z, 24, 7, 4)
      frame.box(metal, u, y, z + 5, 20, 1, 2)
      frame.box(gasket, u - 7 * s, y, z + 8, 3, 4, 1)
    }
    if (s < 0) {
      frame.box(orange, -437, 209, -961, 8, 36, 5)
      frame.box(gasket, -437, 232, -955, 6, 8, 2)
      for (let i = 0; i < 4; i++) frame.box(graphite, -437, 185 + i * 5, -956, 6, 1, 2)
    }
  }
  frame.box(graphite, 0, 511, -1020, 1200, 90, 31)
  frame.box(steel, 0, 433, -987, 1200, 8, 3)
  frame.box(gasket, 0, 429, -981, 1200, 2, 2)
  frame.box(metal, 0, 444, -988, 1200, 3, 1)
  frame.box(gasket, 0, 488, -972, 1200, 40, 14)
  for (const s of [-1, 1]) {
    for (const x of [85, 204, 330, 480]) {
      frame.box(metal, x * s, 436, -977, 4, 4, 2)
      frame.box(graphite, x * s, 436, -974, 2, 2, 1)
    }
    frame.box(gasket, 245 * s, 435, -981, 19, 7, 6)
    frame.box(orange, 245 * s, 435, -973, 13, 2, 1)
  }
  return frame
}

// One draw for the two raked edge reflections and the upper pane. Leave
// the clear middle and the panel below it out of the blend pass entirely.
function glazing() {
  const geometry = new BufferGeometry()
  const xy = [
    -1, -1, -0.76, -1, 0.76, -1, 1, -1, -1, 0.58, -0.4124, 0.58, 0.4124, 0.58, 1, 0.58, -1, 1, 1, 1,
  ]
  const positions = []
  for (let i = 0; i < xy.length; i += 2) positions.push(655 * xy[i]!, 655 * xy[i + 1]!, 0)
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute(
    'uv',
    new Float32BufferAttribute(
      xy.map((v) => 0.5 + 0.5 * v),
      2,
    ),
  )
  geometry.setIndex([0, 1, 4, 1, 5, 4, 2, 3, 6, 3, 7, 6, 4, 5, 8, 5, 6, 8, 6, 7, 9, 6, 9, 8])
  return geometry
}

export function createCockpit(material: MeshStandardNodeMaterial, lighting?: CabinLight) {
  const display = instruments()
  const trim = lighting && cabinMaterial(lighting)
  const seat = cockpitFrame(trim ?? material, display, !!lighting)
  return {
    ...seat,
    dispose() {
      seat.dispose()
      trim?.dispose()
    },
    update(session: Session, camera: PerspectiveCamera, down: Readonly<Vec3>, cssHeight: number) {
      seat.update(session.flight.ship.attitude, camera, down, cssHeight)
      display.update(session)
    },
    stats: () => ({
      ...seat.stats(),
      cockpitTextureBytes: 1_398_108, // 1024 × 256 RGBA8, 11 mips through 1 × 1
      ...display.stats(),
    }),
  }
}

export function cockpitFrame(
  material: MeshStandardNodeMaterial | MeshBasicNodeMaterial,
  display: { mesh: Mesh; up: Vector3; dispose(): void },
  detailed = false,
) {
  const root = new Group()
  root.name = 'pilot seat'
  root.visible = false
  const pod = new Group()
  const frame = surround().mesh(material)
  const housing = binnacle().mesh(material)
  if (detailed) {
    dressPanels(frame.geometry, true)
    dressPanels(housing.geometry, true)
  }
  display.mesh.position.z = -4
  pod.rotation.x = 0.17
  pod.add(housing, display.mesh)
  // Grazing cabin-light reflection at the two side panes and upper gasket.
  const glass = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const p = uv().sub(0.5).mul(2)
  const bevel = p.x.abs().add(p.y.mul(0.22))
  const edge = bevel.sub(0.85).abs()
  const glint = bevel.sub(0.78).abs().mul(-220).exp().mul(p.y.smoothstep(-0.52, 0.43))
  glass.opacityNode = edge
    .mul(-19)
    .exp()
    .mul(0.12)
    .add(p.y.smoothstep(0.58, 1).mul(0.045))
    .add(glint.mul(0.21))
    .mul(p.x.abs().max(p.y.abs()).smoothstep(0.91, 1).oneMinus())
  glass.colorNode = vec3(0.32, 0.48, 0.71)
  const pane = new Mesh(glazing(), glass)
  pane.name = 'Canopy reflections'
  pane.position.z = -1300
  root.add(pod, frame, pane)
  let geometryBytes = 0
  for (const { geometry } of [frame, housing, display.mesh, pane]) {
    geometryBytes += geometry.index?.array.byteLength ?? 0
    for (const attr of Object.values(geometry.attributes)) geometryBytes += attr.array.byteLength
  }
  const inverse = new Quaternion()
  return {
    root,
    pod,
    housing,
    update(
      attitude: Session['flight']['ship']['attitude'],
      camera: PerspectiveCamera,
      down: Readonly<Vec3>,
      cssHeight: number,
    ) {
      const { aspect, fov } = camera
      const scale = Math.tan((fov * Math.PI) / 360) / Math.tan((51 * Math.PI) / 360)
      root.quaternion.copy(attitude)
      root.scale.set(scale * 0.001, scale * 0.001, 0.001)
      // Maintain text size independently of render scale. Slide clear of
      // the mission on short landscape screens and below it on tablets.
      frame.scale.x = pane.scale.x = aspect
      const compact = cssHeight <= 510 && aspect > 1.4
      const desktop = Math.min(1, Math.max(0, (cssHeight * aspect - 1100) / 300))
      pod.position.set(compact ? aspect * 154 : 0, compact ? 171 : 135 + 125 * desktop, -1000)
      const size = compact ? Math.min(1.48, aspect * 0.68) : Math.min(1, aspect * 1.52)
      pod.scale.set(size, size, 1)
      display.up.copy(down).negate().applyQuaternion(inverse.copy(root.quaternion).invert())
    },
    stats: () => ({
      cockpit: root.visible,
      cockpitGeometryBytes: geometryBytes,
      cockpitUpX: display.up.x,
      cockpitUpY: display.up.y,
      cockpitUpZ: display.up.z,
    }),
    dispose() {
      root.removeFromParent()
      frame.geometry.dispose()
      housing.geometry.dispose()
      pane.geometry.dispose()
      glass.dispose()
      display.dispose()
    },
  }
}
