import type { Queries, TimingSource } from './source'

// TS 6 lib.dom has the flag types but omits the browser constant namespaces.
declare const GPUBufferUsage: Record<
  'QUERY_RESOLVE' | 'COPY_SRC' | 'COPY_DST' | 'MAP_READ',
  GPUBufferUsageFlags
>
declare const GPUMapMode: { READ: GPUMapModeFlags }

// r187 calls this hook on the real scene, shadow and output passes. Use
// both edges of each pass because recording order need not be queue order.
interface PassBackend {
  device: GPUDevice
  initTimestampQuery(type: string, id: string, descriptor: GPURenderPassDescriptor): void
}

const maxPasses = 32
const capacity = 8
const bytes = maxPasses * 16

export function gpuQueries(backend: TimingSource['backend']): Queries | undefined {
  const native = backend as PassBackend
  const { device } = native
  if (!device.features.has('timestamp-query') || typeof native.initTimestampQuery !== 'function')
    return
  const previous = Object.getOwnPropertyDescriptor(native, 'initTimestampQuery')
  const set = device.createQuerySet({ type: 'timestamp', count: maxPasses * 2 })
  let resolve: GPUBuffer
  const buffers: GPUBuffer[] = []
  const results: (number | undefined)[] = []
  const writes: GPURenderPassTimestampWrites[] = []
  let count = 0
  let retired = false
  function stamp(
    _type: string,
    _id: string,
    descriptor: { timestampWrites?: GPURenderPassTimestampWrites | undefined },
  ) {
    // Excess passes invalidate the whole sample. Never publish a partial span.
    descriptor.timestampWrites = writes[count++]
  }
  function restore() {
    if (native.initTimestampQuery !== stamp) return
    if (previous) Object.defineProperty(native, 'initTimestampQuery', previous)
    else Reflect.deleteProperty(native, 'initTimestampQuery')
  }
  function dispose() {
    retired = true
    restore()
    for (const buffer of buffers) buffer.destroy()
    resolve?.destroy()
    set.destroy()
  }
  try {
    for (let i = 0; i < maxPasses; i++)
      writes.push({
        querySet: set,
        beginningOfPassWriteIndex: 2 * i,
        endOfPassWriteIndex: 2 * i + 1,
      })
    resolve = device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    })
    for (let i = 0; i < capacity; i++)
      buffers.push(
        device.createBuffer({
          size: bytes,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        }),
      )
  } catch (error) {
    dispose()
    throw error
  }

  // Only staging buffers need a ring. Resolves and copies are ordered on
  // the same device queue as the scene, before reuse of the timestamp set.
  async function readback(slot: number, size: number) {
    const buffer = buffers[slot]!
    let elapsed = -1
    try {
      await buffer.mapAsync(GPUMapMode.READ, 0, size)
      if (retired) return
      const stamps = new BigUint64Array(buffer.getMappedRange(0, size))
      let start = stamps[0]!
      let end = stamps[1]!
      for (let i = 0; i < stamps.length; i += 2) {
        const a = stamps[i]!
        const b = stamps[i + 1]!
        if (!a || b < a) return
        if (a < start) start = a
        if (b > end) end = b
      }
      elapsed = Number(end - start)
    } catch {
      // Device loss, mapping failure or disposal leaves a missing sample.
    } finally {
      if (!retired) {
        if (buffer.mapState === 'mapped') buffer.unmap()
        results[slot] = elapsed
      }
    }
  }

  return {
    capacity,
    begin() {
      count = 0
      native.initTimestampQuery = stamp
      return true
    },
    end(slot) {
      restore()
      results[slot] = -1
      if (!count || count > maxPasses) return
      const size = count * 16
      const encoder = device.createCommandEncoder()
      encoder.resolveQuerySet(set, 0, count * 2, resolve, 0)
      encoder.copyBufferToBuffer(resolve, 0, buffers[slot]!, 0, size)
      device.queue.submit([encoder.finish()])
      results[slot] = undefined
      void readback(slot, size)
    },
    poll: (slot) => results[slot],
    dispose,
  }
}
