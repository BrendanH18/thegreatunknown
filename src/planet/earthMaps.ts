import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  NoColorSpace,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  type Texture,
  UnsignedByteType,
} from 'three/webgpu'
import type { EarthMaps } from '../core/contracts'

// A019's promise certifies GPU residency. W2 can discard CPU pixels and
// write levels into Three's allocated chain, leaving mipmaps[] empty.
function complete(map: Texture, width: number, layer: keyof EarthMaps<Texture>, maximum: number) {
  if (
    !map?.isTexture ||
    map.width !== width ||
    map.height !== width / 2 ||
    map.type !== UnsignedByteType ||
    map.format !== (layer === 'lights' ? RedFormat : RGBAFormat) ||
    (layer === 'day'
      ? map.colorSpace !== SRGBColorSpace
      : map.colorSpace !== NoColorSpace && map.colorSpace !== LinearSRGBColorSpace) ||
    map.flipY ||
    map.premultiplyAlpha ||
    map.wrapS !== RepeatWrapping ||
    map.wrapT !== ClampToEdgeWrapping ||
    map.minFilter !== LinearMipmapLinearFilter ||
    map.magFilter !== LinearFilter ||
    !Number.isInteger(map.anisotropy) ||
    map.anisotropy < 1 ||
    map.anisotropy > maximum
  )
    return false

  if (!map.mipmaps.length) return map.generateMipmaps
  return (
    map.mipmaps.length === 1 + Math.log2(width) &&
    map.mipmaps.every(
      (level, i) => level.width === width >> i && level.height === Math.max(1, width >> (i + 1)),
    )
  )
}

export function validEarthMaps(maps: EarthMaps<Texture>, width: 1024 | 4096 | 8192) {
  const maximum = width === 8192 ? 4 : 1
  return (
    complete(maps.day, width, 'day', maximum) &&
    complete(maps.lights, width, 'lights', maximum) &&
    complete(maps.cloud, width === 1024 ? 512 : 2048, 'cloud', maximum)
  )
}
