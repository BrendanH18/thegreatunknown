// Estimated storage only. Each token represents one physical allocation.
// Reuse the token for every view or reference to that allocation.
export interface Resource {
  readonly kind: 'texture' | 'geometry' | 'target'
  readonly bytes: number
}

const issued = new WeakSet<Resource>()

export function validateResource(resource: Resource) {
  if (!issued.has(resource)) throw new TypeError('Expected an allocation token')
}

export function positive(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Invalid resource size')
  return value
}

function allocation(kind: Resource['kind'], bytes: number): Resource {
  const resource = Object.freeze({ kind, bytes: positive(bytes) })
  issued.add(resource)
  return resource
}

export function geometry(bytes: number) {
  return allocation('geometry', bytes)
}

// [block edge in texels, bytes per block]
const formats = {
  r8: [1, 1],
  rg8: [1, 2],
  rgba8: [1, 4],
  rgba16f: [1, 8],
  rgba32f: [1, 16],
  depth32f: [1, 4],
  bc1: [4, 8],
  bc3: [4, 16],
} as const

export interface ImageStorage {
  format: keyof typeof formats
  width: number
  height: number
  /** Volume slices shrink with mip level. Array layers and cube faces do not. */
  depth?: number
  layers?: number
  mips?: number | 'full'
  samples?: number
}

/** Describe each colour, depth, resolve and history allocation separately. */
export function image(
  kind: 'texture' | 'target',
  { format, width, height, depth = 1, layers = 1, mips = 1, samples = 1 }: ImageStorage,
) {
  if (
    (kind !== 'texture' && kind !== 'target') ||
    typeof format !== 'string' ||
    !Object.hasOwn(formats, format)
  ) {
    throw new RangeError('Unknown image class or format')
  }
  const [edge, bytes] = formats[format]
  positive(width)
  positive(height)
  positive(depth)
  positive(layers)
  if (mips !== 'full') positive(mips)
  if (
    (edge > 1 && kind === 'target') ||
    (depth > 1 && layers > 1) ||
    ![1, 2, 4, 8].includes(samples) ||
    (samples > 1 && (kind !== 'target' || depth > 1 || mips !== 1))
  ) {
    throw new RangeError('Unsupported image layout')
  }

  let size = 0
  for (let level = 1; ; level++) {
    size += Math.ceil(width / edge) * Math.ceil(height / edge) * depth * bytes
    if (level === mips) break
    if (width === 1 && height === 1 && depth === 1) {
      if (mips !== 'full') throw new RangeError('Too many mip levels')
      break
    }
    width = Math.max(1, Math.floor(width / 2))
    height = Math.max(1, Math.floor(height / 2))
    depth = Math.max(1, Math.floor(depth / 2))
  }
  return allocation(kind, size * layers * samples)
}
