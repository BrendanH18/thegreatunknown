import {
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  type Material,
} from 'three/webgpu'
import type { SampleKind } from '../core/contracts'
import { FieldPart, ore, signal, stone } from './fieldGeometry'

const basalt = 0x494959
const oxide = 0xa45e39
const quartz = 0xf5deb4
const ink = 0x202734
const ivory = signal + 0xfff5d9
const amber = signal + 0xff902a

/** Distinct silhouettes as well as colours, even in the helmet beam. */
export function specimen(kind: SampleKind, material: Material) {
  const p = new FieldPart()
  function shard(
    colour: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt: number,
  ) {
    const rock = new IcosahedronGeometry(1)
      .rotateY(x + 0.2)
      .scale(w, h, d)
      .rotateZ(tilt)
    p.add(rock, colour < stone ? stone + colour : colour, x, y, z)
  }
  switch (kind) {
    case 'vein':
      // Pale inclusions break through two tilted faces of dark bedrock.
      shard(basalt, -0.24, 0.105, 0, 0.51, 0.38, 0.46, -0.31)
      shard(0x656371, 0.27, 0.13, -0.03, 0.46, 0.31, 0.38, 0.32)
      for (let i = -2; i <= 2; i++) {
        const h = 0.35 - Math.abs(i) * 0.047
        shard(i % 2 ? quartz : 0xc1daee, 0.145 * i, h, 0.128, 0.126, h, 0.12, -i * 0.18)
      }
      break
    case 'fragment':
      p.add(
        new DodecahedronGeometry(1).scale(0.49, 0.41, 0.42).rotateZ(0.48),
        ore + 0x574336,
        0,
        0.24,
        0,
      )
      shard(ore + 0xb2714c, 0.276, 0.226, 0.226, 0.17, 0.3, 0.14, -0.33)
      shard(basalt, -0.45, 0.07, 0.19, 0.22, 0.17, 0.23, 0.14)
      shard(oxide, 0.47, 0.06, 0.24, 0.17, 0.13, 0.1, -0.4)
      break
    case 'core':
      // Exposed polygonal columns with separate weathering caps.
      for (let i = 0; i < 7; i++) {
        const x = i ? 0.285 * Math.cos((i * Math.PI) / 3) : 0
        const z = i ? 0.285 * Math.sin((i * Math.PI) / 3) : 0
        const h = i ? 0.23 + ((i * 3) % 5) * 0.085 : 0.68
        const column = new CylinderGeometry(0.152, 0.166, h + 0.16, 6)
        const shape = column.toNonIndexed()
        column.dispose()
        shape.computeVertexNormals()
        p.add(shape, stone + (i % 2 ? 0x485c64 : 0x687d83), x, (h - 0.16) / 2, z)
        p.add(new CylinderGeometry(0.137, 0.152, 0.04, 6), stone + 0xb8c4b1, x, h + 0.02, z)
      }
      break
    case 'ridge':
      for (let i = 0; i < 5; i++) {
        const layer = new DodecahedronGeometry(1)
          .scale(0.89 - 0.081 * i, 0.126, 0.38 - i * 0.03)
          .rotateZ(0.29)
        p.add(layer, stone + (i % 2 ? 0xdca572 : oxide), i * 0.016 - 0.06, i * 0.112, 0)
      }
      shard(oxide, 0.53, 0.1, 0.18, 0.27, 0.29, 0.19, -0.6)
      break
  }
  return p.mesh('Field site · ' + kind, material)
}

// An optical cue until collection. Only the pilot can leave equipment.
export function hint(material: Material) {
  const p = new FieldPart()
  for (const side of [-1, 1]) {
    p.box(signal + 0x0b1119, side * 0.21, 0, 0, 0.68, 0.295, 0.032, side * 0.65)
    p.box(amber, side * 0.21, 0, 0.034, 0.54, 0.136, 0.022, side * 0.65)
  }
  return p.mesh('Survey cue', material)
}

export function beacon(material: Material) {
  const p = new FieldPart()
  p.ring(ink, 0.56, 0.031, 1.29)
  p.ring(0xf5ead2, 0.921, 0.034, 0.28)
  p.ring(0xf05714, 1.064, 0.039, 0.127)
  p.ring(ink, 1.177, 0.074, 0.119)
  p.ring(ivory, 1.184, 0.076, 0.027)
  p.orb(ivory, 0, 1.239, 0, 0.046, 0.036, 0.046)
  return p.mesh('Sample stake', material)
}

// A single focus pin, facing the eye. The heavy silhouette, hollow and
// solid centres and check mark survive a monochrome view or dark terrain.
export function pin(state: 'site' | 'ready' | 'logged' | 'ship' | 'board', material: Material) {
  const p = new FieldPart()
  const diamond = Math.PI / 4
  const plate = signal + 0x0b1119
  p.box(plate, 0, 0, 0, 0.75, 0.75, 0.025, diamond)
  p.box(ivory, 0, 0, 0.018, 0.663, 0.663, 0.015, diamond)
  p.box(plate, 0, 0, 0.035, 0.541, 0.541, 0.023, diamond)
  if (state === 'logged') {
    p.box(ivory, -0.105, -0.053, 0.058, 0.207, 0.077, 0.014, -diamond)
    p.box(ivory, 0.067, 0.007, 0.059, 0.349, 0.077, 0.014, diamond)
  } else if (state === 'ship' || state === 'board') {
    for (const s of [-1, 1]) {
      p.box(ivory, s * 0.09, 0.042, 0.054, 0.068, 0.32, 0.013, s * 0.56)
    }
    p.box(
      state === 'board' ? amber : ivory,
      0,
      -0.092,
      0.054,
      state === 'board' ? 0.156 : 0.065,
      0.138,
      0.013,
    )
  } else {
    const size = state === 'ready' ? 0.28 : 0.166
    p.box(amber, 0, 0, 0.055, size, size, 0.014, diamond)
    if (state === 'site') p.box(plate, 0, 0, 0.074, 0.089, 0.089, 0.015, diamond)
  }
  return p.mesh('Guide · ' + state, material)
}
