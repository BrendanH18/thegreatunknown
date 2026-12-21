import {
  BufferGeometry,
  Euler,
  Float32BufferAttribute,
  Int8BufferAttribute,
  Int16BufferAttribute,
  Matrix4,
  Quaternion,
  Uint8BufferAttribute,
  Vector3,
} from 'three/webgpu'

export type Point = [x: number, y: number, z: number]
export const turn = Math.PI * 2
const zAxis = new Vector3(0, 0, 1)
const capacity = 40_000

// The high byte selects the finish or electrical circuit. Keep the sRGB
// paint in the other three bytes, including the varied colour of lit rooms.
export const metal = 0x1000000
export const cell = 0x2000000
export const lamp = 0x3000000
export const seal = 0x4000000
export const gaps = 0x5000000
export const approach = 0x6000000
export const foil = 0x7000000

/** Batch the entire station into one opaque draw. Put sub-metre fittings
 * at the end of the index so a distant pass can skip them without swapping
 * buffers. All coordinates are in metres relative to the collar. */
export class Hull {
  private vertices = 0
  private positions = new Float32Array(capacity * 3)
  private normals = new Int8Array(capacity * 4)
  private paint = new Uint8Array(capacity * 4)
  private uv = new Int16Array(capacity * 2)
  private main: number[] = []
  private detail: number[] = []
  private contact: number[] = []
  private indices = this.main
  private frame = new Matrix4()
  private point = new Vector3()
  private normal = new Vector3()

  trim(build: () => void) {
    const previous = this.indices
    this.indices = this.detail
    build()
    this.indices = previous
  }

  captured(build: () => void) {
    this.indices = this.contact
    build()
    this.indices = this.main
  }

  // Local +Z is the cylinder axis. Roll first places a radial component
  // around the hub, pitch and yaw aim its working face in that frame.
  at(x: number, y: number, z: number, roll: number, build: () => void, pitch = 0, yaw = 0) {
    const frame = this.frame
    const local = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, roll, 'ZXY'))
    this.frame = local.setPosition(x, y, z).premultiply(frame)
    build()
    this.frame = frame
  }

  private vertex(
    paint: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
  ) {
    if (this.vertices >= capacity) throw new RangeError('Station vertex budget exceeded')
    const p = this.point.set(x, y, z).applyMatrix4(this.frame)
    const n = this.normal.set(nx, ny, nz).transformDirection(this.frame)
    const i = this.vertices++
    this.positions[i * 3] = p.x
    this.positions[i * 3 + 1] = p.y
    this.positions[i * 3 + 2] = p.z
    this.normals[i * 4] = Math.round(n.x * 127)
    this.normals[i * 4 + 1] = Math.round(n.y * 127)
    this.normals[i * 4 + 2] = Math.round(n.z * 127)
    this.paint[i * 4] = paint >>> 16
    this.paint[i * 4 + 1] = paint >>> 8
    this.paint[i * 4 + 2] = paint
    this.paint[i * 4 + 3] = paint >>> 24
    this.uv[i * 2] = Math.round(u * 128)
    this.uv[i * 2 + 1] = Math.round(v * 128)
  }

  box(
    paint: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ) {
    const half = [width / 2, height / 2, depth / 2]
    const p: Point = [0, 0, 0]
    const n: Point = [0, 0, 0]
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3
      const k = (i + 2) % 3
      for (let side = -1; side <= 1; side += 2) {
        const a = this.vertices
        p[i] = half[i]! * side
        n[i] = side
        for (let f = 0; f < 4; f++) {
          p[j] = (f & 1 ? 1 : -1) * half[j]! * side
          p[k] = (f & 2 ? 1 : -1) * half[k]!
          this.vertex(paint, x + p[0], y + p[1], z + p[2], ...n, p[j]!, p[k]!)
        }
        this.indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
      }
      n[i] = 0
    }
  }

  // A single turned strip. Successive strips can meet in a sharp chine,
  // step inward around a lip or return down the inside of a hollow shell.
  band(
    paint: number,
    z: number,
    r: number,
    end: number,
    radius: number,
    count = 32,
    start = 0,
    arc = turn,
  ) {
    const slope = end - z
    const d = Math.hypot(slope, r - radius)
    for (let i = 0; i <= count; i++) {
      const angle = start + (arc * i) / count
      const x = Math.cos(angle)
      const y = Math.sin(angle)
      const u = (angle - start) * (r + radius) * 0.5
      const a = this.vertices
      this.vertex(paint, r * x, r * y, z, slope * x, slope * y, r - radius, u, 0)
      this.vertex(paint, radius * x, radius * y, end, slope * x, slope * y, r - radius, u, d)
      // Publish a segment only once both ends exist, even if the next pair overflows.
      if (!i) continue
      if (r) this.indices.push(a - 2, a, a - 1)
      if (radius) this.indices.push(a - 1, a, a + 1)
    }
  }

  drum(paint: number, z: number, end: number, r: number, sides = 16) {
    this.band(paint, z, 0, z, r, sides)
    this.band(paint, z, r, end, r, sides)
    this.band(paint, end, r, end, 0, sides)
  }

  rod(paint: number, a: Point, b: Point, r: number) {
    const axis = new Vector3(...b).sub(this.point.set(...a))
    const length = axis.length()
    const frame = this.frame
    const rotation = new Quaternion().setFromUnitVectors(zAxis, axis.normalize())
    this.frame = new Matrix4()
      .makeRotationFromQuaternion(rotation)
      .setPosition(...a)
      .premultiply(frame)
    this.band(paint, 0, r, length, r, r < 0.16 ? 4 : 6)
    this.frame = frame
  }

  stroke(
    paint: number,
    x: number,
    y: number,
    endX: number,
    endY: number,
    z: number,
    width: number,
  ) {
    const scale = width / (2 * Math.hypot(endX - x, endY - y))
    const dx = (endX - x) * scale
    const dy = (endY - y) * scale
    const a = this.vertices
    const cap = dx && dy ? 0.4 : 1
    this.vertex(paint, x - cap * dx + dy, y - cap * dy - dx, z, 0, 0, 1, 0, 0)
    this.vertex(paint, endX + cap * dx + dy, endY + cap * dy - dx, z, 0, 0, 1, 1, 0)
    this.vertex(paint, x - cap * dx - dy, y - cap * dy + dx, z, 0, 0, 1, 0, 1)
    this.vertex(paint, endX + cap * dx - dy, endY + cap * dy + dx, z, 0, 0, 1, 1, 1)
    this.indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }

  finish() {
    const n = this.vertices
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(this.positions.subarray(0, n * 3), 3),
    )
    // Four-byte aligned normal and two signed fixed-point metre coordinates.
    // Reserve floats for the model positions so a narrow light can sit flush.
    geometry.setAttribute(
      'normal',
      new Int8BufferAttribute(this.normals.subarray(0, n * 4), 4, true),
    )
    geometry.setAttribute('paint', new Uint8BufferAttribute(this.paint.subarray(0, n * 4), 4, true))
    geometry.setAttribute('uv', new Int16BufferAttribute(this.uv.subarray(0, n * 2), 2, true))
    geometry.setIndex(this.main.concat(this.detail, this.contact))
    const full = this.main.length + this.detail.length
    return { geometry, distant: this.main.length, full, berthed: full + this.contact.length }
  }
}
