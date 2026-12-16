import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  Vector3,
} from 'three/webgpu'
import { uniform } from 'three/tsl'
import {
  scatteringMaterial,
  filteredScatteringMaterial,
  type Maps,
} from '../../../shaders/planet/scattering'
import {
  directTable,
  diffuseTable,
  width,
  rows,
  diffuseWidth,
  diffuseRows,
  profile,
  type Profile,
} from './tables'
import type { Body, Vec3 } from '../../core/contracts'

export interface Packed {
  direct: Uint16Array<ArrayBuffer>
  diffuse: Uint16Array<ArrayBuffer>
}
function lut(values: Uint16Array<ArrayBuffer>, w: number, h: number) {
  const map = new DataTexture(values, w, h, RGBAFormat, HalfFloatType)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

// Private full-screen experiment. Borrow the orbital maps. Body-frame
// equatorial observer looking toward +Z. The date-line fixture rotates
// the texture frame by π around the pole, preserving the lighting angles.
export function scattering(body: Body, maps?: Maps) {
  const p = profile(body)
  const data = directTable(p)
  const initial = diffuseTable(p, data)
  return create(
    p,
    {
      direct: Uint16Array.from(data, DataUtils.toHalfFloat),
      diffuse: Uint16Array.from(diffuseTable(p, data, initial), DataUtils.toHalfFloat),
    },
    scatteringMaterial,
    maps,
  )
}

export function preparedScattering(p: Profile, data: Packed, maps?: Maps) {
  return create(p, data, filteredScatteringMaterial, maps)
}

function create(p: Profile, data: Packed, shader: typeof scatteringMaterial, maps?: Maps) {
  const direct = lut(data.direct, width, rows)
  const diffuse = lut(data.diffuse, diffuseWidth, diffuseRows)
  const altitude = uniform(0)
  const forward = uniform(new Vector3()),
    right = uniform(new Vector3()),
    up = uniform(new Vector3())
  const sun = uniform(new Vector3())
  const meridian = uniform(1)
  const material = shader(p, direct, diffuse, altitude, forward, right, up, sun, meridian, maps)
  const geometry = new PlaneGeometry(2, 2)
  const root = new Mesh(geometry, material)
  let disposed = false
  return {
    root,
    direct,
    diffuse,
    update(
      height: number,
      pitch: number,
      fov: number,
      aspect: number,
      light: Vec3,
      dateLine = false,
    ) {
      const scale = Math.tan((fov * Math.PI) / 360)
      meridian.value = dateLine ? -1 : 1
      altitude.value = height
      forward.value.set(Math.sin(pitch), 0, Math.cos(pitch))
      right.value.set(0, aspect * scale, 0)
      up.value.set(Math.cos(pitch), 0, -Math.sin(pitch)).multiplyScalar(scale)
      sun.value.copy(light).normalize()
    },
    stats: () => ({
      textureBytes: disposed ? 0 : 8 * (width * rows + diffuseWidth * diffuseRows),
      geometryBytes: disposed ? 0 : 4 * 8 * 4 + 6 * 2,
      altitude: altitude.value,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      geometry.dispose()
      material.dispose()
      direct.dispose()
      diffuse.dispose()
    },
  }
}
