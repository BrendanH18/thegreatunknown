import {
  BufferAttribute,
  Float32BufferAttribute,
  Int16BufferAttribute,
  type BufferGeometry,
} from 'three/webgpu'
import { arrayLayout } from './skiff'

// Panels emit neighbouring triangles together. Share corners only after
// flat normals and per-face UVs are final. A short lookback covers a box
// face and its cap triangles without a string table or a tolerance weld.
function indexPanels(geometry: BufferGeometry, count: number) {
  const attributes = Object.entries(geometry.attributes)
  const index = count < 65536 ? new Uint16Array(count) : new Uint32Array(count)
  function equal(a: number, b: number) {
    for (const [, { array, itemSize }] of attributes) {
      for (let k = 0; k < itemSize; k++) {
        if (array[a * itemSize + k] !== array[b * itemSize + k]) return false
      }
    }
    return true
  }
  let used = 0
  for (let i = 0; i < count; i++) {
    let j = used - 1
    const start = Math.max(0, used - 12)
    while (j >= start && !equal(i, j)) j--
    if (j < start) {
      j = used++
      // Compact into the already-read prefix. Unread corners stay intact.
      if (j !== i) {
        for (const [, { array, itemSize }] of attributes)
          array.copyWithin(j * itemSize, i * itemSize, (i + 1) * itemSize)
      }
    }
    index[i] = j
  }
  for (const [name, { array, itemSize, normalized }] of attributes)
    geometry.setAttribute(
      name,
      new BufferAttribute(array.slice(0, used * itemSize), itemSize, normalized),
    )
  geometry.setIndex(new BufferAttribute(index, 1))
}

// WebGPU requires four-byte vertex strides. Four signed normalized shorts
// hold a unit normal or a finish, including the circuit and ±4 emission.
function packPanels(geometry: BufferGeometry) {
  const n = geometry.getAttribute('normal')
  const f = geometry.getAttribute('finish')
  const normals = new Int16BufferAttribute(n.count * 4, 4, true)
  const finishes = new Int16BufferAttribute(f.count * 4, 4, true)
  for (let i = 0; i < n.count; i++) {
    normals.setXYZW(i, n.getX(i), n.getY(i), n.getZ(i), 0)
    finishes.setXYZW(i, f.getX(i), f.getY(i), f.getZ(i) / 4, f.getW(i))
  }
  geometry.setAttribute('normal', normals)
  geometry.setAttribute('finish', finishes)
}

// The skiff batch is flat and unindexed. Project each face in local metres,
// preserving continuity across coplanar triangles and around the two tanks.
// Use the authoring scale (mm) for the cabin, before FOV compensation.
export function dressPanels(geometry: BufferGeometry, cabin = false) {
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  const finish = geometry.getAttribute('finish')
  const coords = new Float32BufferAttribute(p.count * 2, 2)
  const plates = new Float32BufferAttribute(p.count, 1)
  for (let i = 0; i < p.count; i += 3) {
    const metal = finish.getX(i)
    const rough = finish.getY(i)
    const light = finish.getZ(i)
    // Keep optics, navigation lights and rubber seals polished or matte.
    const clean = rough < 0.2 || Math.abs(light) > 1 || (cabin && metal < 0.06)
    const blanket = !cabin && Math.abs(metal - 0.64) < 0.001
    const cells = finish.getW(i) > 0.5 && Math.abs(n.getY(i)) > 0.7
    const ceramic = !cabin && (light < 0 || Math.abs(metal - 0.33) < 0.001)
    const plate = clean ? -1 : blanket ? 2 : ceramic ? 3 : metal > 0.45 || cabin ? 1 : 0
    const pitch = cabin ? 125 : blanket ? 0.72 : ceramic ? 0.96 : plate === 1 ? 0.48 : 1.6
    const nx = Math.abs(n.getX(i)),
      ny = Math.abs(n.getY(i)),
      nz = Math.abs(n.getZ(i))
    const end = nz > Math.max(nx, ny)
    const side = nx > ny
    const tank = p.getX(i) > 0 ? 4 : -4
    let start = 0
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j)
      let u = end ? x : z
      let v = end || side ? y : x
      if (blanket) {
        let turns = Math.atan2(y + 0.62, x - tank) / (2 * Math.PI)
        if (j === i) start = turns
        turns += Math.round(start - turns)
        u = turns * 8 * pitch
        v = z + 0.78
      }
      if (cells) {
        // Keep this affine across each triangle pair. Correct the taper
        // after interpolation so the wires never kink at a diagonal.
        const wing = arrayLayout
        const span = Math.abs(x) - wing.root
        coords.setXY(j, (span - wing.inset) / wing.pitch, z - wing.start - wing.sweep * span)
      } else coords.setXY(j, u / pitch, v / pitch)
      plates.setX(j, plate)
    }
  }
  geometry.setAttribute('uv', coords)
  geometry.setAttribute('craftPlate', plates)
  indexPanels(geometry, p.count)
  packPanels(geometry)
}
