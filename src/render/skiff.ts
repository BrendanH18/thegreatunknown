import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Uint16BufferAttribute,
  Vector3,
  type Material,
  type MeshStandardNodeMaterial,
} from 'three/webgpu'

export type Point = [x: number, y: number, z: number]
// The final channel distinguishes the two electrically active surfaces.
type Finish = [color: Color, metal: number, rough: number, light: number, circuit: number]
export function finish(hex: number, metal = 0.04, rough = 0.47, light = 0, circuit = 0): Finish {
  return [new Color(hex), metal, rough, light, circuit]
}
const ivory = finish(0xf7f2de, 0.08, 0.44)
const pearl = finish(0xc3cdd6, 0.27, 0.35)
const orange = finish(0xff6815, 0.14, 0.33)
const carbon = finish(0x1a222b)
const tile = finish(0x364757, 0.33, 0.37)
const glass = finish(0x1f4865, 0.49, 0.12)
const alloy = finish(0xd2dde4, 0.77, 0.27)
const iron = finish(0x788498, 0.65, 0.39)
const brass = finish(0xf29544, 0.72, 0.31)
const ceramic = finish(0x6a6982, 0.48, 0.56, -0.7)
const annealed = finish(0xc37951, 0.7, 0.26, -1.4)
const cobalt = finish(0x40577c, 0.67, 0.25)
const foil = finish(0xffbc4e, 0.64, 0.32)
const lamp = finish(0xbdedff, 0, 0.5, 4)
const amber = finish(0xff951c, 0, 0.5, 3)
const photovoltaic = finish(0x121b29, 0.38, 0.16, 0, 1)
const port = finish(0xff7020, 0, 0.5, 1.2, -1)
const starboard = finish(0x66ccff, 0, 0.5, 1.2, -1)

export const stockPaint = { ivory, pearl, orange, carbon } as const

// Flat-cut panels in one batch per detail level. Stations are transverse
// sections ordered counterclockwise from aft. Duplicate the section at
// a change of finish so paint boundaries stay sharp under interpolation.
export class Panels {
  constructor(private readonly rolled = false) {}
  positions: number[] = []
  colors: number[] = []
  finishes: number[] = []
  edges: number[] = []
  private readonly rounds: [number, number, number][] = []

  triangle(
    [color, metal, rough, light, circuit]: Finish,
    a: Point,
    b: Point,
    c: Point,
    da = 1,
    db = 1,
    dc = 1,
    span = 2,
  ) {
    this.positions.push(...a, ...b, ...c)
    this.edges.push(da, span - da, db, span - db, dc, span - dc)
    for (let i = 0; i < 3; i++) {
      this.colors.push(
        Math.round(color.r * 65535),
        Math.round(color.g * 65535),
        Math.round(color.b * 65535),
        65535,
      )
      this.finishes.push(metal, rough, light, circuit)
    }
  }

  // Turned metal has continuous normals around each ring. Leave the lips
  // and abrupt changes of slope sharp across strips.
  round(paint: Finish, a: Point[], b: Point[], softness = 1) {
    this.rounds.push([this.positions.length / 3, a.length, softness])
    this.strip(paint, a, b)
  }

  strip(paint: Finish, a: Point[], b: Point[]) {
    a.forEach((p, i) => {
      const j = (i + 1) % a.length
      // Interpolate physical distance to each panel edge for the gasket.
      const [x, y, z] = b[i]!
      const d = Math.hypot(x - p[0], y - p[1], z - p[2])
      if (d > 0.25 && (paint === ivory || paint === pearl || paint === orange || paint === tile)) {
        this.triangle(paint, p, a[j]!, b[i]!, 0, 0, d, d)
        this.triangle(paint, b[i]!, a[j]!, b[j]!, d, 0, d, d)
      } else {
        this.triangle(paint, p, a[j]!, b[i]!)
        this.triangle(paint, b[i]!, a[j]!, b[j]!)
      }
    })
  }

  solid(paint: Finish, a: Point[], b: Point[]) {
    // The eight-sided pressure shells are rolled plate. Preserve each
    // chine but soften the transition towards it. Boxes remain flat.
    if (this.rolled && a.length === 8) this.round(paint, a, b, paint === glass ? 0.81 : 0.53)
    else this.strip(paint, a, b)
    for (let i = 2; i < a.length; i++) {
      this.triangle(paint, a[0]!, a[i]!, a[i - 1]!)
      this.triangle(paint, b[0]!, b[i - 1]!, b[i]!)
    }
  }

  box(paint: Finish, x: number, y: number, z: number, w: number, h: number, d: number) {
    function face(v: number): Point[] {
      return [
        [x - w, y - h, v],
        [x + w, y - h, v],
        [x + w, y + h, v],
        [x - w, y + h, v],
      ]
    }
    this.solid(paint, face(z - d), face(z + d))
  }

  mesh<M extends Material>(material: M) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new Uint16BufferAttribute(this.colors, 4, true))
    geometry.setAttribute('finish', new Float32BufferAttribute(this.finishes, 4))
    geometry.setAttribute('seam', new Float32BufferAttribute(this.edges, 2))
    geometry.computeVertexNormals()
    const n = geometry.getAttribute('normal')
    const a = new Vector3(),
      b = new Vector3(),
      shade = new Vector3()
    for (const [start, count, softness] of this.rounds) {
      // Vertices 0,2,3 are on the left rim of each quad. 1,4,5 are on
      // the right. Read the two original face normals at the shared edge.
      for (let i = 0; i < count; i++) {
        const left = start + ((i + count - 1) % count) * 6
        const right = start + i * 6
        a.fromBufferAttribute(n, left + 1)
        b.fromBufferAttribute(n, right)
        shade.lerpVectors(a, b, 0.5 * softness).normalize()
        for (const j of [left + 1, left + 4, left + 5]) n.setXYZ(j, shade.x, shade.y, shade.z)
        shade.lerpVectors(b, a, 0.5 * softness).normalize()
        for (const j of [right, right + 2, right + 3]) n.setXYZ(j, shade.x, shade.y, shade.z)
      }
    }
    return new Mesh(geometry, material)
  }
}

export const bells = [
  [0, 0.24, 5.7, 1.03],
  [-4, -0.62, 4.72, 0.77],
  [4, -0.62, 4.72, 0.77],
] as const

export const workLights = [
  [0, 1.67, 3.42],
  [4, 0.4, 3.46],
] as const

// Shared by the physical spars, flat unwrapping and printed conductors.
export const arrayLayout = {
  root: 4.81,
  start: -0.34,
  sweep: 0.82,
  chord: 3.53,
  taper: 0.31,
  pitch: 0.84,
  inset: 0.17,
}

export function skiff(material: MeshStandardNodeMaterial) {
  const hull = new Panels(true)
  const trim = new Panels(true)
  const rods: Matrix4[] = []
  function tube(a: Point, b: Point, radius: number) {
    const start = new Vector3(...a)
    const axis = new Vector3(...b).sub(start)
    const scale = new Vector3(radius, axis.length(), radius)
    const centre = start.addScaledVector(axis, 0.5)
    const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize())
    rods.push(new Matrix4().compose(centre, rotation, scale))
  }

  // One continuous pressure hull under independently replaceable fairings.
  function shell(x: number, y: number, z: number, w: number, h: number): Point[] {
    const a = w * 0.61,
      b = h * 0.58
    return [
      [x - w, y - b, z],
      [x - a, y - h, z],
      [x + a, y - h, z],
      [x + w, y - b, z],
      [x + w, y + b, z],
      [x + a, y + h, z],
      [x - a, y + h, z],
      [x - w, y + b, z],
    ]
  }
  const deck = (z: number, w: number, h: number, y = 0.24) => shell(0, y, z, w, h)
  hull.solid(iron, deck(-7.5, 0.65, 0.45), deck(4.2, 1.18, 1))
  hull.solid(pearl, deck(-7.6, 0.64, 0.43), deck(-6.85, 0.96, 0.76))
  hull.solid(ivory, deck(-6.82, 0.97, 0.78), deck(-5.4, 1.21, 1.1))
  hull.solid(glass, deck(-5.38, 1.21, 1.1), deck(-4.1, 1.39, 1.36))
  hull.solid(ivory, deck(-4.07, 1.4, 1.37), deck(-2.6, 1.54, 1.48))
  hull.solid(orange, deck(-2.55, 1.53, 1.48), deck(-2.13, 1.55, 1.49))
  hull.solid(ivory, deck(-2.11, 1.55, 1.49), deck(0.15, 1.57, 1.45))
  hull.solid(tile, deck(0.18, 1.53, 1.39), deck(4.1, 1.42, 1.31))
  hull.solid(pearl, deck(3.48, 1.53, 1.38), deck(3.94, 1.5, 1.36))
  hull.solid(ivory, deck(0.28, 0.88, 0.45, 1.52), deck(3.38, 0.69, 0.37, 1.44))
  trim.box(carbon, 0, 1.904, 1.18, 0.4, 0.07, 0.75)
  for (let i = 0; i < 7; i++) trim.box(iron, 0, 1.99, 0.57 + i * 0.2, 0.36, 0.028, 0.053)
  trim.box(carbon, 0, 1.67, 3.39, 0.42, 0.08, 0.025)
  trim.box(lamp, ...workLights[0], 0.29, 0.033, 0.01)
  trim.box(glass, 0, 0.3, -7.62, 0.48, 0.19, 0.05)
  trim.box(iron, 0, 1.16, -6.4, 0.36, 0.13, 0.33)
  trim.box(carbon, 0, 1.29, -6.4, 0.27, 0.025, 0.23)
  trim.box(amber, 0, 1.3, -6.62, 0.18, 0.025, 0.026)
  // Painted registration 07 follows the slope of the dorsal cowling.
  function stencil(x0: number, x1: number, z0: number, z1: number, slant = 0) {
    const p = (x: number, z: number): Point => [x, 1.99 - (0.16 * z) / 3.1, z]
    const a = p(x0, z0),
      b = p(x0 + slant, z1),
      c = p(x1 + slant, z1),
      d = p(x1, z0)
    trim.triangle(carbon, a, b, c)
    trim.triangle(carbon, a, c, d)
  }
  stencil(-0.397, -0.038, 2.18, 2.33)
  stencil(-0.397, -0.26, 2.33, 2.87)
  stencil(-0.175, -0.038, 2.33, 2.87)
  stencil(-0.397, -0.038, 2.87, 3.02)
  stencil(0.038, 0.41, 2.18, 2.33)
  stencil(0.25, 0.41, 2.33, 3.02, -0.19)
  // Recessed top hatch, pull tabs and an asymmetric survey stripe.
  hull.solid(carbon, deck(-1.84, 0.64, 0.11, 1.68), deck(-0.34, 0.64, 0.11, 1.68))
  trim.box(pearl, 0, 1.78, -1.09, 0.49, 0.028, 0.64)
  trim.box(tile, 0, 1.81, -1.08, 0.29, 0.02, 0.44)
  trim.box(orange, 0, 1.84, -0.79, 0.18, 0.025, 0.05)
  trim.box(orange, -0.74, 1.724, -1.01, 0.11, 0.015, 1.05)
  trim.box(carbon, -0.74, 1.74, -0.56, 0.08, 0.014, 0.05)
  trim.box(iron, 0.68, 1.76, -0.89, 0.21, 0.07, 0.68)
  trim.box(iron, 0.64, 2.83, -0.98, 0.29, 0.15, 0.19)
  // Offset survey mast, instrument head and two ranging aerials.
  tube([0.64, 1.64, -1.3], [0.64, 2.88, -0.91], 0.087)
  tube([0.64, 1.68, -0.34], [0.64, 2.64, -0.99], 0.056)
  hull.box(ivory, 0.64, 2.82, -0.98, 0.26, 0.19, 0.43)
  trim.box(glass, 0.64, 2.82, -1.42, 0.21, 0.14, 0.04)
  trim.box(amber, 0.64, 2.82, -0.53, 0.12, 0.046, 0.022)
  for (const s of [-1, 1]) {
    tube([s * 0.6, 0.24, -7.2], [s * 0.6, 0.24, -8.6], 0.036)
    hull.solid(ivory, shell(s * 1.22, 0.64, 0.29, 0.53, 0.9), shell(s * 1.27, 0.4, 3.4, 0.37, 0.74))
    trim.box(carbon, s * 1.25, 0.48, 4.11, 0.14, 0.44, 0.09)
    for (const y of [0.38, 0.64]) trim.box(lamp, s * 1.26, y, 4.21, 0.063, 0.078, 0.025)
    trim.box(iron, s * 1.54, 0.24, -1, 0.05, 0.52, 0.68)
    trim.box(pearl, s * 1.59, 0.24, -1, 0.03, 0.46, 0.61)
    trim.box(tile, s * 1.63, 0.24, -1.22, 0.02, 0.33, 0.23)
    for (let i = 0; i < 3; i++)
      trim.box(orange, s * 1.63, 0.48 - i * 0.16, -0.69, 0.016, 0.045, 0.14)
    // Split rail around the canopy. Fair it into the shoulder.
    tube([s * 0.75, 1.3, -5.5], [s * 0.89, 1.64, -3.94], 0.067)
    tube([s * 1.37, 0.12, -4.32], [s * 1.22, 0.13, -5.37], 0.047)
    trim.box(iron, s * 1.16, 1.28, 1.37, 0.14, 0.11, 1.03)
    for (let i = 0; i < 5; i++) trim.box(pearl, s * 1.16, 1.4, 0.65 + i * 0.29, 0.13, 0.048, 0.064)

    const x = s * 4,
      y = -0.62
    const pod = (z: number, w: number, h = w) => shell(x, y, z, w, h)
    hull.solid(iron, pod(-3.51, 0.59), pod(3.5, 0.85))
    hull.solid(pearl, pod(-3.7, 0.55), pod(-3.25, 0.87))
    trim.solid(iron, pod(-3.78, 0.43), pod(-3.69, 0.48))
    trim.solid(carbon, pod(-3.79, 0.37), pod(-3.77, 0.4))
    for (const side of [-1, 1]) {
      trim.box(brass, x + side * 0.165, y, -3.8, 0.12, 0.18, 0.03)
      trim.box(tile, x + side * 0.165, y, -3.83, 0.089, 0.146, 0.02)
    }
    trim.box(lamp, x, y + 0.29, -3.8, 0.145, 0.032, 0.02)
    hull.solid(ivory, pod(-3.22, 0.89), pod(-2.04, 1.01))
    hull.solid(tile, pod(0.43, 0.98), pod(3.57, 0.94))
    hull.solid(ivory, pod(0.55, 1.07, 1.14), pod(1.77, 1.07, 1.14))
    hull.solid(s < 0 ? orange : ivory, pod(1.82, 1.07, 1.14), pod(2.73, 1.07, 1.14))
    hull.solid(pearl, pod(2.78, 1.07, 1.14), pod(3.41, 0.99, 1.01))
    trim.box(tile, x, 0.365, 3.18, 0.41, 0.128, 0.27)
    trim.box(iron, x, 0.47, 3.18, 0.28, 0.046, 0.2)
    trim.box(lamp, x, workLights[1][1], workLights[1][2], 0.25, 0.046, 0.02)
    trim.box(tile, x, 0.32, -2.49, 0.4, 0.075, 0.39)
    for (const dx of [-0.18, 0.18]) trim.box(alloy, x + dx, 0.38, -2.46, 0.092, 0.058, 0.25)
    // Fuel feed and saddle clamps.
    for (const dx of [-0.53, 0.53]) {
      tube([x + dx, 0.16, -2.32], [x + dx, 0.16, 0.66], 0.057)
      for (const z of [-1.94, -0.78, 0.38]) trim.box(iron, x + dx, 0.17, z, 0.08, 0.09, 0.05)
    }
    trim.box(carbon, x, 0.53, 1.23, 0.44, 0.025, 0.38)
    for (let i = 0; i < 5; i++) trim.box(iron, x, 0.57, 0.95 + i * 0.14, 0.39, 0.021, 0.032)
    for (const dx of [-0.36, -0.16])
      trim.box(s < 0 ? ivory : orange, x + dx, 0.524, 2.26, 0.055, 0.008, 0.35)

    // Pleated insulation blanket, cinched at the tank straps.
    function fold(i: number) {
      return Array.from({ length: 24 }, (_, j): Point => {
        const t = (Math.PI * (j + (i % 2) * 0.37)) / 12
        const r = 0.93 + 0.035 * Math.sin(71 * i + 29 * j)
        return [x + r * Math.cos(t), y + r * Math.sin(t), -2.1 + i * 0.3375]
      })
    }
    for (let i = 0; i < 8; i++) hull.strip(foil, fold(i), fold(i + 1))
    for (const z of [-1.94, -0.78, 0.38])
      hull.solid(alloy, pod(z - 0.074, 0.99), pod(z + 0.074, 0.99))

    // Two triangulated load paths with clear space between the girders.
    for (const z of [-2.48, 2.16]) {
      for (const side of [-1, 1]) {
        tube([1.32 * s, 0.25 + side * 0.46, z], [3.28 * s, y + side * 0.46, z + 0.62], 0.108)
        tube([1.54 * s, 0.25 + side * 0.39, z], [3.02 * s, y - side * 0.39, z + 0.62], 0.064)
      }
      hull.box(iron, 1.66 * s, 0.11, z + 0.06, 0.18, 0.59, 0.28)
      hull.box(pearl, 2.99 * s, y, z + 0.6, 0.14, 0.59, 0.29)
    }
    tube([1.36 * s, 0.23, -2.25], [3.24 * s, y, 2.73], 0.074)
    tube([1.36 * s, -0.27, 2.12], [3.24 * s, y - 0.42, -1.9], 0.074)

    // Swept radiator banks with glazed solar cells. The busbars are
    // filtered in the material, where subpixel wires retain their coverage.
    function vane(
      batch: Panels,
      paint: Finish,
      a: number,
      b: number,
      lo: number,
      hi: number,
      h: number,
      bevel = 0,
    ) {
      function edge(v: number, halfHeight = h, offset = 0): Point[] {
        function p(u: number, t: number): Point {
          // Keep every layer planar despite the taper. Otherwise opposite
          // diagonals can cut through the cells on one of the mirrored wings.
          const wing = arrayLayout
          const chord = v * (wing.chord - wing.taper * u) + offset
          return [
            s * (wing.root + u),
            -0.09 + u * 0.46 - chord * 0.32 + t,
            wing.start + wing.sweep * u + chord,
          ]
        }
        const points = [p(a, -halfHeight), p(b, -halfHeight), p(b, halfHeight), p(a, halfHeight)]
        return s > 0 ? points : points.reverse()
      }
      // A chamfered leading spar catches the low sun.
      const ridge = edge(lo, h, bevel)
      if (bevel) batch.solid(alloy, edge(lo, 0.035), ridge)
      batch.solid(paint, ridge, edge(hi))
    }
    vane(hull, iron, 0, 3.68, 0, 1, 0.068)
    for (let j = 0; j < 4; j++) {
      const a = j * arrayLayout.pitch + arrayLayout.inset
      vane(hull, photovoltaic, a, a + 0.79, 0.055, 0.938, 0.086)
    }
    vane(hull, ivory, 0, 3.72, -0.105, 0.045, 0.215, 0.25)
    vane(hull, alloy, 0, 3.72, 0.945, 1.019, 0.107)
    vane(hull, s < 0 ? orange : ivory, 3.48, 3.77, -0.16, 1.08, 0.18)
    vane(trim, iron, 3.43, 3.815, 0.47, 0.61, 0.205)
    vane(trim, carbon, 3.45, 3.8, 0.88, 1.215, 0.202)
    vane(trim, orange, 0.17, 0.54, -0.07, 0.054, 0.23)
    vane(trim, s < 0 ? port : starboard, 3.495, 3.755, 1.176, 1.235, 0.125)
  }

  // A turned double wall with a recessed throat, cooling hoops and lip.
  for (const [x, y, z, r] of bells) {
    function ring(d: number, radius: number) {
      return Array.from({ length: 32 }, (_, i): Point => {
        const a = (i * Math.PI) / 16
        return [x + r * radius * Math.cos(a), y + r * radius * Math.sin(a), z + d * r]
      })
    }
    hull.solid(iron, ring(-1.7, 1.15), ring(-1.31, 1.12))
    hull.solid(brass, ring(-1.32, 0.86), ring(-1.01, 0.71))
    hull.round(iron, ring(-1.02, 0.71), ring(-0.34, 0.97))
    hull.round(cobalt, ring(-0.34, 0.97), ring(-0.045, 1))
    hull.round(alloy, ring(-0.045, 1), ring(0, 0.955))
    hull.round(annealed, ring(0, 0.955), ring(0, 0.91))
    hull.round(alloy, ring(0, 0.91), ring(-0.11, 0.87))
    hull.round(ceramic, ring(-0.11, 0.87), ring(-0.53, 0.67))
    hull.round(tile, ring(-0.53, 0.67), ring(-1, 0.42))
    for (const d of [-0.26, -0.57]) {
      const radius = 0.91 + d * 0.48
      trim.round(d > -0.5 ? iron : annealed, ring(d, radius), ring(d - 0.067, radius - 0.031))
    }
    for (let i = 0; i < 12; i++) {
      const t = (Math.PI * i) / 6
      const u = x + r * Math.cos(t),
        v = y + r * Math.sin(t)
      trim.box(i % 3 === 0 ? orange : alloy, u, v, z - r * 1.33, 0.074 * r, 0.074 * r, 0.11 * r)
      trim.box(carbon, u, v, z - r * 1.21, 0.038 * r, 0.038 * r, 0.015 * r)
    }
    hull.solid(carbon, ring(-1, 0.43), ring(-0.95, 0.42))
    for (let i = 0; i < 4; i++) {
      const d = -1 + i * 0.27,
        size = Math.min(1.008, 1.13 + d * 0.4)
      trim.round(i === 0 || i === 3 ? brass : alloy, ring(d, size), ring(d + 0.072, size + 0.019))
    }
  }
  const frame = new InstancedMesh(
    new CylinderGeometry(1, 1, 1, 10),
    new MeshStandardMaterial({ color: 0xc4ccd2, metalness: 0.54, roughness: 0.33 }),
    rods.length,
  )
  rods.forEach((m, i) => frame.setMatrixAt(i, m))
  return { body: hull.mesh(material), detail: trim.mesh(material), frame }
}
