import type { EarthLayer, PackedImage } from '../contracts'

// Only these encoded files may reach a codec. Pinning the content also
// bounds the native decoder's allocation before it reports image dimensions.
export const maps = {
  cloud: {
    width: 2048,
    format: 'rgba8',
    bytes: 379556,
    sha256: '55eb59b2f0f17c459e3a8efce27d21e3ba296792bb6e0cc9900b41b7c46522bb',
  },
  'day-4096': {
    width: 4096,
    format: 'srgb',
    bytes: 446838,
    sha256: '0cea319d88d3ac2e49dd2fc2d0e8b74e5e28e0fd902d72261dcaf817bc5e68fa',
  },
  'day-8192': {
    width: 8192,
    format: 'srgb',
    bytes: 1782234,
    sha256: 'a36960c3a3e2d0ccb6e4a529b637a272fb52257294126a46dd8c3de6dff4efd4',
  },
  'lights-4096': {
    width: 4096,
    format: 'r8',
    bytes: 295929,
    sha256: '8b240f161077ed2895745eadc844ffecb107258aaaa591956e0137f456d93455',
  },
  'lights-8192': {
    width: 8192,
    format: 'r8',
    bytes: 911601,
    sha256: 'eeabbc0f84c5271245c7aef17a70dfb1664ac283d9f658abe7bef031059108c6',
  },
} as const satisfies Record<
  EarthLayer,
  { width: number; format: PackedImage['format']; bytes: number; sha256: string }
>

export function allowed(layer: unknown): layer is EarthLayer {
  return typeof layer === 'string' && Object.hasOwn(maps, layer)
}

// Only the compact set has a preview. Validate on both sides of the
// worker boundary before queueing or reading any encoded bytes.
export function firstMip(layer: EarthLayer, resolution: unknown) {
  if (resolution === undefined) return 0
  if (resolution !== 'mip-tail' || maps[layer].width === 8192)
    throw new RangeError('Invalid Earth map resolution')
  return 2
}
