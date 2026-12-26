import type { Data3DTexture, Node } from 'three/webgpu'
import { float, smoothstep, texture3D, vec2 } from 'three/tsl'
import { latticeSide } from '../../src/planet/orbitalDetail'

type V = Node<'vec3'>

export function rotate(p: Node<'vec2'>, a: Node<'float'>) {
  const c = a.cos(),
    s = a.sin()
  return vec2(c.mul(p.x).sub(s.mul(p.y)), s.mul(p.x).add(c.mul(p.y)))
}

// Lattice-space coordinates. Trilinear interpolation of a periodic cube
// is seamless at the poles and meridian. Cubic interpolation in each
// coordinate removes kinks where a cloud or a ridge crosses a cell face.
// Explicit base level lets the caller branch after filtering for footprint.
export function field(map: Data3DTexture) {
  const sample = (p: V) => texture3D(map, p.add(0.5).div(latticeSide), float(0))
  function noise(p: V) {
    const t = p.fract()
    const phase = t.mul(t).mul(t.mul(-2).add(3))
    return sample(p.floor().add(phase)).sub(0.5).mul(2.1)
  }
  return { noise, cell: (p: V) => sample(p.floor()) }
}

export type Field = ReturnType<typeof field>

// The same granulation on the live photosphere and filtered instrument.
// The narrow cooler lanes approach their mean beyond a resolved cell.
export function granulation(field: Field, q: V, pixel: Node<'float'>) {
  const p = q.add(field.noise(q.mul(53)).xyz.mul(0.0049))
  const cell = (scale: number) => {
    const opacity = smoothstep(0.54, 1.88, pixel.mul(scale)).oneMinus()
    const layer = field.noise(p.mul(scale))
    const lanes = layer.w.abs().add(layer.x.mul(0.255)).add(layer.z.abs().mul(0.157))
    const contrast = smoothstep(0.082, 0.462, lanes).sub(0.55)
    return opacity.greaterThan(0).select(contrast.mul(opacity), float(0))
  }
  return cell(71).mul(0.286).add(cell(181).mul(0.371)).add(cell(410).mul(0.298))
}
