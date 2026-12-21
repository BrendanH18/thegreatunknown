import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Mesh,
  SphereGeometry,
  TubeGeometry,
  Uint8BufferAttribute,
  Vector2,
  Vector3,
  type Material,
} from 'three/webgpu'

type Point = [number, number, number]

// RGB paint and one byte of surface information. Keep all the fittings of
// a rigid part in the same indexed draw, including the electric circuits.
export const metal = 0x1000000
export const glass = 0x2000000
export const lamp = 0x3000000
export const signal = 0x4000000
export const stone = 0x5000000
export const ore = 0x6000000

export class FieldPart {
  private position: number[] = []
  private normal: number[] = []
  private paint: number[] = []
  private indices: number[] = []

  add(shape: BufferGeometry, colour: number, x: number, y: number, z: number) {
    const start = this.position.length / 3
    const p = shape.getAttribute('position')
    const n = shape.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      this.position.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z)
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i))
      this.paint.push((colour >>> 16) & 255, (colour >>> 8) & 255, colour & 255, colour >>> 24)
    }
    if (shape.index) {
      for (let i = 0; i < shape.index.count; i++) this.indices.push(start + shape.index.getX(i))
    } else for (let i = 0; i < p.count; i++) this.indices.push(start + i)
    shape.dispose()
  }

  box(colour: number, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    this.add(new BoxGeometry(w, h, d).rotateZ(angle), colour, x, y, z)
  }

  // Roll the edges of the pack, instrument cases and boot soles around
  // a smaller box. Preserve planar faces and a flat sole at the datum.
  shell(
    colour: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    radius: number,
  ) {
    const shape = new BoxGeometry(w, h, d, 3, 3, 3)
    const p = shape.getAttribute('position')
    const n = shape.getAttribute('normal')
    const point = new Vector3()
    const edge = new Vector3()
    const inner = new Vector3(w, h, d).multiplyScalar(0.5).subScalar(radius)
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i)
      edge
        .set(
          Math.abs(point.x) > w * 0.4 ? Math.sign(point.x) : 0,
          Math.abs(point.y) > h * 0.4 ? Math.sign(point.y) : 0,
          Math.abs(point.z) > d * 0.4 ? Math.sign(point.z) : 0,
        )
        .normalize()
      point
        .set(Math.sign(point.x), Math.sign(point.y), Math.sign(point.z))
        .multiply(inner)
        .addScaledVector(edge, radius)
      p.setXYZ(i, point.x, point.y, point.z)
      n.setXYZ(i, edge.x, edge.y, edge.z)
    }
    this.add(shape, colour, x, y, z)
  }

  orb(
    colour: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    segments = 12,
  ) {
    this.add(
      new SphereGeometry(1, segments, Math.floor(segments * 0.67)).scale(w, h, d),
      colour,
      x,
      y,
      z,
    )
  }

  ring(colour: number, y: number, radius: number, height: number, depth = radius) {
    this.add(
      new CylinderGeometry(radius, radius, height, 16).scale(1, 1, depth / radius),
      colour,
      0,
      y,
      0,
    )
  }

  sleeve(colour: number, profile: [number, number][], depth = 1) {
    const curve = profile.map(([y, r]) => new Vector2(r, y))
    this.add(new LatheGeometry(curve, 16).scale(1, 1, depth), colour, 0, 0, 0)
  }

  pipe(colour: number, radius: number, ...points: Point[]) {
    const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
    this.add(new TubeGeometry(path, points.length * 3, radius, 7), colour, 0, 0, 0)
  }

  mesh<M extends Material>(name: string, material: M) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('paint', new Uint8BufferAttribute(this.paint, 4, true))
    geometry.setIndex(this.indices)
    const mesh = new Mesh(geometry, material)
    mesh.name = name
    return mesh
  }
}
