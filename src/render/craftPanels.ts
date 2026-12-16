import { Float32BufferAttribute, type BufferGeometry } from 'three/webgpu'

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
    const clean = rough < 0.2 || light > 1 || (cabin && metal < 0.06)
    const blanket = !cabin && Math.abs(metal - 0.64) < 0.001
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
      coords.setXY(j, u / pitch, v / pitch)
      plates.setX(j, plate)
    }
  }
  geometry.setAttribute('uv', coords)
  geometry.setAttribute('craftPlate', plates)
}
