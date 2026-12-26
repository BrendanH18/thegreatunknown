import { DataTexture, HalfFloatType, LinearFilter, RGBAFormat } from 'three/webgpu'
import { width, rows, diffuseWidth, diffuseRows } from './tables'

export interface Packed {
  direct: Uint16Array<ArrayBuffer>
  diffuse: Uint16Array<ArrayBuffer>
}
export function lut(values: Uint16Array<ArrayBuffer>, w: number, h: number) {
  const map = new DataTexture(values, w, h, RGBAFormat, HalfFloatType)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export function preparedScattering(data: Packed) {
  const direct = lut(data.direct, width, rows)
  const diffuse = lut(data.diffuse, diffuseWidth, diffuseRows)
  let disposed = false
  return {
    direct,
    diffuse,
    stats: () => ({
      textureBytes: disposed ? 0 : 8 * (width * rows + diffuseWidth * diffuseRows),
    }),
    dispose() {
      if (disposed) return
      disposed = true
      direct.dispose()
      diffuse.dispose()
    },
  }
}
