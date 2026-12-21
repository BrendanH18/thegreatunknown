import type { BufferGeometry } from 'three/webgpu'
import type { Finish } from '../core/contracts'
import { finish, stockPaint } from './skiff'

const paints = {
  ivory: stockPaint,
  cobalt: {
    ivory: finish(0x2356ae, 0.25, 0.28),
    pearl: finish(0x99b9ce, 0.39, 0.34),
    orange: finish(0xf1f4ed, 0.06, 0.47),
    carbon: finish(0xf1f4ed),
  },
  vermilion: {
    ivory: finish(0xda4025, 0.1, 0.38),
    pearl: finish(0x63252a, 0.27, 0.31),
    orange: finish(0xffcf81, 0.32, 0.33),
    carbon: finish(0xfff3dc),
  },
  graphite: {
    ivory: finish(0x434e5f, 0.43, 0.31),
    pearl: finish(0xa3acb6, 0.42, 0.26),
    orange: finish(0xecd07b, 0.4, 0.32),
    carbon: finish(0xecd07b),
  },
} satisfies Record<Finish, typeof stockPaint>

// Locate the original enamel after indexing. Record just the vertex numbers
// so refits remain reversible without keeping a second copy of either mesh.
export function paintPanels(geometry: BufferGeometry) {
  const dye = geometry.getAttribute('color')
  const surface = geometry.getAttribute('finish')
  const p = geometry.getAttribute('position')
  const slots = (['ivory', 'pearl', 'orange', 'carbon'] as const).map((key) => {
    const [colour] = stockPaint[key]
    // Panels write linear RGB as normalized unsigned shorts.
    const r = Math.round(colour.r * 65535)
    const g = Math.round(colour.g * 65535)
    const b = Math.round(colour.b * 65535)
    const vertices: number[] = []
    for (let i = 0; i < dye.count; i++) {
      const j = i * dye.itemSize
      if (dye.array[j] !== r || dye.array[j + 1] !== g || dye.array[j + 2] !== b) continue
      // Reverse only the 07 stencil over the dorsal cowling. The other
      // carbon surfaces are functional seals, engine throats and bezels.
      if (key === 'carbon' && (p.getZ(i) < 2 || p.getY(i) < 1.8 || Math.abs(p.getX(i)) > 0.5))
        continue
      vertices.push(i)
    }
    return { key, vertices: Uint16Array.from(vertices) }
  })
  return (name: Finish) => {
    for (const { key, vertices } of slots) {
      const [colour, metal, rough] = paints[name][key]
      for (const i of vertices) {
        dye.setXYZ(i, colour.r, colour.g, colour.b)
        surface.setXY(i, metal, rough)
      }
    }
    dye.needsUpdate = true
    surface.needsUpdate = true
  }
}
