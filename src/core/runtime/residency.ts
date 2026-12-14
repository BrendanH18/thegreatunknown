import type { Settings, Subsystem } from '../contracts'
import { positive, validateResource, type Resource } from './resource.ts'

type Preset = Settings['preset']
const MiB = 1024 * 1024

function budget(texture: number, geometry: number, target: number, upload: number) {
  return Object.freeze({
    texture: texture * MiB,
    geometry: geometry * MiB,
    target: target * MiB,
    total: (texture + geometry + target) * MiB,
    upload: upload * MiB,
  })
}

export const limits = Object.freeze({
  low: budget(80, 32, 48, 1),
  medium: budget(128, 48, 80, 2),
  high: budget(320, 80, 176, 4),
  ultra: budget(448, 128, 256, 6),
})

function totals() {
  return { texture: 0, geometry: 0, target: 0, total: 0 }
}

function add(counts: ReturnType<typeof totals>, resource: Resource, sign = 1) {
  counts[resource.kind] += sign * resource.bytes
  counts.total += sign * resource.bytes
}

interface References {
  held: number
  active: number
}

export interface Reservation {
  /** Charge each transfer before submitting it, including writes after commit. */
  upload(resource: Resource, bytes: number): boolean
  /** Publish the entire batch once W2 has prepared it. */
  commit(): boolean
  /** Cancel or retire only once the underlying work has been stopped or freed. */
  release(): void
}

interface Residency extends Subsystem {
  reserve(resources: readonly Resource[]): Reservation | undefined
  beginFrame(index: number): boolean
  configure(preset: Preset, width: number, height: number): boolean
}

function validate(preset: Preset, width: number, height: number) {
  if (typeof preset !== 'string' || !Object.hasOwn(limits, preset)) {
    throw new RangeError('Unknown graphics preset')
  }
  positive(width)
  positive(height)
}

/** Share a ledger across all overlapping contexts and asset generations. */
export function createResidency(preset: Preset, width: number, height: number) {
  validate(preset, width, height)
  const entries = new Map<Resource, References>()
  const live = totals()
  const active = totals()
  const peak = totals()
  let lifetimePeak = 0
  let frame = -1
  let frameUpload = 0
  let peakUpload = 0
  let startupUpload = 0
  let denied = 0
  let disposed = false

  function deny() {
    denied++
    return false
  }

  function fits(next: Preset, counts: typeof live) {
    const limit = limits[next]
    return (
      counts.texture <= limit.texture &&
      counts.geometry <= limit.geometry &&
      counts.target <= limit.target &&
      counts.total <= limit.total &&
      frameUpload <= limit.upload
    )
  }

  function reserve(resources: readonly Resource[]): Reservation | undefined {
    const batch = new Set(resources)
    if (disposed) return
    if (!batch.size) throw new RangeError('Empty reservation')
    const next = { ...live }
    for (const resource of batch) {
      validateResource(resource)
      if (!entries.has(resource)) add(next, resource)
    }
    if (!fits(preset, next)) {
      deny()
      return
    }

    for (const resource of batch) {
      const refs = entries.get(resource)
      if (refs) refs.held++
      else entries.set(resource, { held: 1, active: 0 })
    }
    Object.assign(live, next)
    peak.texture = Math.max(peak.texture, live.texture)
    peak.geometry = Math.max(peak.geometry, live.geometry)
    peak.target = Math.max(peak.target, live.target)
    peak.total = Math.max(peak.total, live.total)
    lifetimePeak = Math.max(lifetimePeak, live.total)

    let committed = false
    let released = false
    return {
      upload(resource, bytes) {
        if (released || disposed || !batch.has(resource)) return false
        if (positive(bytes) > resource.bytes) throw new RangeError('Oversized upload')
        if (frame < 0) startupUpload = positive(startupUpload + bytes)
        else {
          if (frameUpload + bytes > limits[preset].upload) return deny()
          frameUpload += bytes
          peakUpload = Math.max(peakUpload, frameUpload)
        }
        return true
      },
      commit() {
        if (released || disposed || committed) return false
        committed = true
        for (const resource of batch) {
          if (entries.get(resource)!.active++ === 0) add(active, resource)
        }
        return true
      },
      release() {
        if (released || disposed) return
        released = true
        for (const resource of batch) {
          const refs = entries.get(resource)!
          if (committed && --refs.active === 0) add(active, resource, -1)
          if (--refs.held === 0) {
            entries.delete(resource)
            add(live, resource, -1)
          }
        }
        batch.clear()
      },
    }
  }

  function stats() {
    return {
      preset,
      width,
      height,
      allocations: entries.size,
      active: active.total,
      activeTexture: active.texture,
      activeGeometry: active.geometry,
      activeTarget: active.target,
      reserved: live.total - active.total,
      reservedTexture: live.texture - active.texture,
      reservedGeometry: live.geometry - active.geometry,
      reservedTarget: live.target - active.target,
      total: live.total,
      peakTexture: peak.texture,
      peakGeometry: peak.geometry,
      peakTarget: peak.target,
      peak: peak.total,
      lifetimePeak,
      frame,
      frameUpload,
      peakUpload,
      startupUpload,
      denied,
      disposed,
    }
  }

  return {
    reserve,
    stats,
    // End startup permanently. Duplicate or stale callbacks cannot refill the budget.
    beginFrame(index: number) {
      if (disposed || !Number.isSafeInteger(index) || index <= frame) return false
      frame = index
      frameUpload = 0
      return true
    },
    // Sample stats before changing configuration. Keep the previous limits
    // through a downgrade until all overlapping generations fit the new ones.
    configure(next: Preset, w: number, h: number) {
      if (disposed) return false
      validate(next, w, h)
      if (!fits(next, live)) return deny()
      if (next !== preset || w !== width || h !== height) {
        preset = next
        width = w
        height = h
        Object.assign(peak, live)
        peakUpload = frameUpload
      }
      return true
    },
    dispose() {
      entries.clear()
      Object.assign(active, totals())
      Object.assign(live, totals())
      disposed = true
    },
  } satisfies Residency
}
