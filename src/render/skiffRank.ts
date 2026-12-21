import { InstancedMesh, Matrix4, Vector3, type MeshStandardNodeMaterial } from 'three/webgpu'
import { ranks } from '../core/missions'
import { dressPanels } from './craftPanels'
import { finish, Panels, type Point } from './skiff'

/** One stencil on the bridge roof and aft fairings, repeated beside the
 * engine stripes. Local +Y points forward on each of the five panels. */
export function skiffRank(material: MeshStandardNodeMaterial, live: boolean) {
  const batch = new Panels()
  const ink = finish(0x0b192e, 0.08, 0.55)
  const gold = finish(0xffb738, 0.2, 0.38)
  const white = finish(0xfff9e4, 0.09, 0.44)
  function shield(paint: typeof ink, w: number, h: number, z: number) {
    const a: Point = [-w, -h, z]
    const b: Point = [0, -h + 0.14, z]
    const c: Point = [w, -h, z]
    const d: Point = [w, h - 0.14, z]
    const e: Point = [0, h, z]
    const f: Point = [-w, h - 0.14, z]
    batch.triangle(paint, a, b, f)
    batch.triangle(paint, b, c, d)
    batch.triangle(paint, b, d, e)
    batch.triangle(paint, b, e, f)
  }
  shield(gold, 0.5, 0.65, 0)
  shield(ink, 0.463, 0.61, 0.003)
  // Split compass points into light and gold facets.
  const centre: Point = [0, 0.34, 0.006]
  for (const s of [-1, 1]) {
    const tip: Point = [0.37 * s, 0.34, 0.006]
    const pole: Point = [0, 0.34 + s * 0.2, 0.006]
    const a: Point = [0.086 * s, 0.34 + s * 0.074, 0.006]
    const b: Point = [-0.086 * s, 0.34 + s * 0.074, 0.006]
    batch.triangle(white, centre, tip, a)
    batch.triangle(gold, centre, a, pole)
    batch.triangle(white, centre, pole, b)
    batch.triangle(gold, centre, b, [-tip[0], tip[1], tip[2]])
  }
  // Packing preserves triangle order. A promotion just extends the draw
  // range, even when the clock and ship-space shadow stay frozen.
  const ends = [0]
  for (let i = 1; i < ranks.length; i++) {
    const y = 0.095 - 0.115 * (i - 1)
    const paint = i <= 3 ? white : gold
    const left: Point = [-0.36, y - 0.11, 0.006]
    const peak: Point = [0, y, 0.006]
    const right: Point = [0.36, y - 0.11, 0.006]
    const a: Point = [-0.36, y - 0.178, 0.006]
    const b: Point = [0, y - 0.068, 0.006]
    const c: Point = [0.36, y - 0.178, 0.006]
    batch.triangle(paint, a, b, left)
    batch.triangle(paint, left, b, peak)
    batch.triangle(paint, b, c, peak)
    batch.triangle(paint, peak, c, right)
    ends.push(batch.positions.length / 3)
  }
  const { geometry } = batch.mesh(material)
  if (live) {
    dressPanels(geometry)
    // Smooth enamel. Don't stamp an extra panel joint through each star.
    geometry.getAttribute('craftPlate').array.fill(-1)
  }
  const mesh = new InstancedMesh(geometry, material, 5)
  mesh.name = 'Flight insignia'
  // Follow the taper of the pressure shell between z = -4.07 and -2.6.
  const roof = new Matrix4().makeRotationX(-Math.PI / 2 - Math.atan(0.11 / 1.47))
  roof.scale(new Vector3(1.26, 1, 1))
  mesh.setMatrixAt(0, roof.setPosition(0, 1.671, -3.335))
  for (const s of [-1, 1]) {
    // The aft panels taper from 1.75 to 1.64 m before the rear truss.
    const side = new Matrix4().makeRotationY(s * (Math.PI / 2 - Math.atan(0.11 / 3.11)))
    side.multiply(new Matrix4().makeRotationZ((-s * Math.PI) / 2)).scale(new Vector3(0.8, 1.09, 1))
    mesh.setMatrixAt(s < 0 ? 1 : 2, side.setPosition(s * 1.728, 0.57, 1.1))
    const pod = new Matrix4().makeRotationX(-Math.PI / 2).scale(new Vector3(0.57, 0.57, 1))
    mesh.setMatrixAt(s < 0 ? 3 : 4, pod.setPosition(s * 4 + 0.26, 0.526, 2.27))
  }
  return {
    mesh,
    select(rank: (typeof ranks)[number]) {
      const count = ends[ranks.indexOf(rank)]!
      geometry.setDrawRange(0, count)
      mesh.visible = count > 0
    },
  }
}
