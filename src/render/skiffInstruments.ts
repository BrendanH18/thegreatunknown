import { InstancedMesh, Matrix4, Vector3, type MeshStandardNodeMaterial } from 'three/webgpu'
import type { Payload } from '../core/contracts'
import { dressPanels } from './craftPanels'
import { finish, Panels, type Point } from './skiff'

type Paint = ReturnType<typeof finish>
type Section = (depth: number, radius: number) => Point[]
type Station = [depth: number, radius: number, paint: Paint]

const porcelain = finish(0xe6e4d9, 0.12, 0.41)
const alloy = finish(0xcad4df, 0.78, 0.26)
const gold = finish(0xffb557, 0.69, 0.29)
const reflector = finish(0xdce4ea, 0.5, 0.29)
const rim = finish(0xffa53f, 0.53, 0.31, 0.18)
const slate = finish(0x455269, 0.51, 0.38)
const rubber = finish(0x162031, 0.03, 0.67)
const baffle = finish(0x111b28, 0.21, 0.17)
// Reserve the maximum emission channel for switched status lamps.
const pilot = finish(0x72ffcc, 0, 0.15, 4)
const carrier = finish(0xff922b, 0, 0.18, 4)

// Each station gives the finish of the strip arriving there. Reversing
// the direction of travel turns the lip back into a hollow barrel or bowl.
function lathe(batch: Panels, section: Section, path: Station[]) {
  let previous: Point[] | undefined
  for (const [d, r, paint] of path) {
    const ring = section(d, r)
    if (previous) batch.round(paint, previous, ring)
    previous = ring
  }
}

function rod(batch: Panels, a: Point, b: Point, radius: number, paint: Paint) {
  const axis = new Vector3(...b).sub(new Vector3(...a)).normalize()
  const right = new Vector3(0, 1, 0).cross(axis).normalize()
  const up = new Vector3().crossVectors(axis, right)
  const end = (p: Point) =>
    Array.from({ length: 6 }, (_, i): Point => {
      const t = (i * Math.PI) / 3
      return new Vector3(...p)
        .addScaledVector(right, radius * Math.cos(t))
        .addScaledVector(up, radius * Math.sin(t))
        .toArray()
    })
  batch.solid(paint, end(a), end(b))
}

// A right-handed frame on the starboard saddle. The aperture normal
// points out and up, with u running forward and v up the instrument.
const saddle = -0.78
function head(elevation: number, height: number) {
  const c = Math.cos(elevation)
  const s = Math.sin(elevation)
  function point(u: number, v: number, d: number): Point {
    return [4 + c * d - s * v, height + s * d + c * v, saddle - u]
  }
  function circle(u: number, v: number, count: number): Section {
    return (d, r) =>
      Array.from({ length: count }, (_, i) => {
        const t = (i * 2 * Math.PI) / count
        return point(u + r * Math.cos(t), v + r * Math.sin(t), d)
      })
  }
  return { point, circle }
}

function spectrometer(batch: Panels) {
  const { point, circle } = head(0.34, 1.4)
  function caseEnd(d: number, inset: number) {
    const w = 1.1 - inset
    const h = 0.63 - inset
    const bevel = 0.19
    return [
      point(-w, -h + bevel, d),
      point(-w + bevel, -h, d),
      point(w - bevel, -h, d),
      point(w, -h + bevel, d),
      point(w, h - bevel, d),
      point(w - bevel, h, d),
      point(-w + bevel, h, d),
      point(-w, h - bevel, d),
    ]
  }
  batch.solid(slate, caseEnd(-0.62, 0.12), caseEnd(-0.47, 0.03))
  batch.solid(porcelain, caseEnd(-0.46, 0), caseEnd(0.18, 0))
  batch.solid(rubber, caseEnd(-0.5, 0.05), caseEnd(0.37, 0.05))
  batch.strip(pilot, caseEnd(0.19, 0.025), caseEnd(0.27, 0.025))
  batch.solid(alloy, caseEnd(0.3, 0), caseEnd(0.41, 0.03))
  batch.solid(slate, caseEnd(0.4, 0.09), caseEnd(0.43, 0.09))
  // Transverse heat sink fins bridge the electronics pack.
  for (let i = -2; i <= 2; i++) {
    const cap = (u: number) => [
      point(u, 0.61, -0.41),
      point(u, 0.72, -0.39),
      point(u, 0.72, 0.06),
      point(u, 0.61, 0.11),
    ]
    batch.solid(slate, cap(i * 0.24 - 0.055), cap(i * 0.24 + 0.055))
  }
  for (const primary of [true, false]) {
    const u = primary ? 0.38 : -0.59
    const aperture = circle(u, 0, primary ? 24 : 16)
    const r = primary ? 0.53 : 0.355
    const glass = finish(primary ? 0x155950 : 0x25377b, 0.48, 0.09, 0.23)
    const coating = finish(primary ? 0x5af6bd : 0x6999ff, 0.18, 0.12, 1.4)
    lathe(batch, aperture, [
      [0.42, r, rubber],
      [0.55, r, rubber],
      [0.62, r * 0.96, gold],
      [0.76, r * 0.96, slate],
      [0.79, r * 0.85, alloy],
      [0.65, r * 0.82, rubber],
      [0.62, r * 0.66, coating],
      [0.67, r * 0.47, glass],
      [0.68, r * 0.42, baffle],
    ])
    // The science channel carries the slit. Leave the reference lens clear.
    const end = aperture(0.68, r * 0.42)
    const centre = point(u, 0, 0.68)
    for (let i = 0; i < end.length; i++)
      batch.triangle(primary ? baffle : glass, centre, end[i]!, end[(i + 1) % end.length]!)
    if (!primary) continue
    const slit = (x: number, y: number) => point(u + r * x, r * y, 0.685)
    batch.triangle(pilot, slit(-0.06, -0.34), slit(0.06, -0.34), slit(0.06, 0.34))
    batch.triangle(pilot, slit(-0.06, -0.34), slit(0.06, 0.34), slit(-0.06, 0.34))
  }
}

function relay(batch: Panels) {
  const { point, circle } = head(0.52, 1.69)
  const dish = circle(0, 0, 24)
  // The rear shell returns around a rolled gold rim. A paraboloid with
  // focus at 0.87 m places its 1.08 m edge 0.335 m ahead of the vertex.
  lathe(batch, dish, [
    [-0.11, 0.19, slate],
    [-0.035, 0.46, slate],
    [0.11, 0.78, alloy],
    [0.25, 1.1, slate],
    [0.335, 1.1, rim],
    [0.35, 1.03, rim],
    [0.29, 1.01, slate],
    [0.165, 0.76, reflector],
    [0.058, 0.45, reflector],
    [0.01, 0.18, reflector],
  ])
  const hub = circle(0, 0, 12)
  batch.solid(slate, hub(-0.39, 0.35), hub(0.015, 0.23))
  batch.solid(gold, hub(-0.4, 0.26), hub(-0.38, 0.29))
  for (let i = 0; i < 3; i++) {
    const t = (i * 2 * Math.PI) / 3
    const at = (r: number, d: number) => point(r * Math.sin(t), r * Math.cos(t), d)
    rod(batch, at(0.94, 0.235), at(0.1, 0.94), 0.031, slate)
    rod(batch, at(0.22, -0.24), at(1.06, 0.24), 0.048, alloy)
  }
  batch.solid(slate, hub(0.83, 0.175), hub(1.01, 0.13))
  batch.solid(carrier, hub(1, 0.145), hub(1.13, 0.145))
  batch.solid(gold, hub(1.12, 0.16), hub(1.17, 0.12))
  batch.solid(carrier, hub(1.16, 0.08), hub(1.19, 0.075))
}

/** Two heads on the middle tank straps, one draw and one borrowed finish atlas. */
export function instrument(
  payload: Exclude<Payload, 'standard'>,
  material: MeshStandardNodeMaterial,
  live: boolean,
) {
  const batch = new Panels()
  batch.box(slate, 4, 0.39, saddle, 0.43, 0.085, 0.42)
  batch.box(alloy, 3.79, 0.74, saddle, 0.16, 0.29, 0.26)
  if (payload === 'relay') {
    batch.box(slate, 3.77, 1.24, saddle, 0.145, 0.26, 0.195)
    batch.box(carrier, 3.77, 1.08, saddle, 0.155, 0.045, 0.205)
    relay(batch)
  } else spectrometer(batch)
  const { geometry } = batch.mesh(material)
  if (live) dressPanels(geometry)
  const mesh = new InstancedMesh(geometry, material, 2)
  // Turn the same physical part about the middle strap, preserving winding.
  mesh.setMatrixAt(1, new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, 2 * saddle))
  mesh.name = payload
  mesh.castShadow = true
  // The case band and feed are status lamps. Leave the optical coatings
  // and rim steady. Change the shared vertex data only on transitions.
  const surface = geometry.getAttribute('finish')
  const scale = live ? 4 : 1
  const lamps: number[] = []
  for (let i = 0; i < surface.count; i++) if (surface.getZ(i) * scale === 4) lamps.push(i)
  let lit: boolean | undefined
  return {
    mesh,
    indicate(active: boolean) {
      if (lit === active) return
      lit = active
      for (const i of lamps) surface.setZ(i, (active ? 3.6 : 0.35) / scale)
      surface.needsUpdate = true
    },
  }
}
