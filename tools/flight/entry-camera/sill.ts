import type { MeshStandardNodeMaterial } from 'three/webgpu'
import { Panels, finish } from '../../../src/render/skiff'

// Liner inside the forward bulkhead. The opaque return cowling still
// draws above the seal. Units, rails and material follow the orbital seat.
export function sill(material: MeshStandardNodeMaterial) {
  const p = new Panels()
  const rubber = finish(0x090e14, 0.06, 0.74)
  const graphite = finish(0x253444, 0.27, 0.56, 0.11)
  const metal = finish(0x687a83, 0.56, 0.38)
  const enamel = finish(0xc6c8c0, 0.16, 0.47)
  p.box(graphite, 0, -327, -1015, 1250, 248, 32)
  p.box(rubber, 0, -89, -987, 1250, 14, 13)
  p.box(metal, 0, -105, -981, 1250, 2, 5)
  p.box(rubber, 0, -255, -949, 1250, 132, 25)
  p.box(graphite, 0, -257, -930, 1250, 125, 15)
  for (const s of [-1, 1]) {
    const x = 370 * s
    p.box(rubber, x, -203, -914, 62, 53, 9)
    for (let i = 0; i < 8; i++) p.box(metal, x, -162 - 12 * i, -905, 54, 2, 5)
    p.box(enamel, x, -289, -910, 55, 4, 6)
    p.box(metal, x, -303, -910, 55, 1, 6)
    p.box(rubber, 469 * s, -283, -914, 12, 152, 11)
    p.box(graphite, 469 * s, -283, -903, 8, 152, 4)
  }
  const mesh = p.mesh(material)
  mesh.name = 'forward sill'
  return mesh
}
