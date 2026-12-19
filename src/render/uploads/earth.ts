import type { Texture, WebGPURenderer } from 'three/webgpu'
import type { EarthLayer, MapDecoder, Settings } from '../../core/contracts'
import { createResidency } from '../../core/runtime/residency'
import { image } from '../../core/runtime/resource'
import { transfers } from './transfer'

function descriptor(name: EarthLayer, skip: number) {
  const sourceWidth = name === 'cloud' ? 2048 : name.endsWith('4096') ? 4096 : 8192
  const width = sourceWidth >> skip
  const format = name === 'cloud' ? 'rgba8' : name.startsWith('day') ? 'srgb' : 'r8'
  const { bytes } = image('texture', {
    width,
    height: width / 2,
    format: format === 'srgb' ? 'rgba8' : format,
    mips: 'full',
  })
  return { width, sourceWidth, format, bytes }
}

// The viewport reserves entire chains (including undecoded layers) on
// acquisition. C902 gets only the space left by the assembled scene.
export function earthStream(
  gpu: WebGPURenderer,
  decoder: MapDecoder,
  max: number,
  lost: () => void,
) {
  const ledger = createResidency('high', 1, 1)
  const jobs = transfers(gpu, ledger, { lost })
  const managed = new WeakSet<Texture>()
  const layers = new Map<string, ReturnType<typeof createLayer>>()
  let settled = Promise.resolve()
  let reserved = 0,
    resident = 0,
    decoded = 0,
    peakDecoded = 0
  let failures = 0,
    reason = '',
    written = 0
  function createLayer(name: EarthLayer, key: string, skip: number) {
    const { width, sourceWidth, format, bytes } = descriptor(name, skip)
    const controller = new AbortController()
    const { signal } = controller
    reserved += bytes
    let resolve!: (map: Texture) => void, reject!: (reason: unknown) => void
    const ready = new Promise<Texture>((yes, no) => {
      resolve = yes
      reject = no
    })
    async function decode() {
      const source = await decoder.decode(name, signal)
      signal.throwIfAborted()
      if (
        source.width !== sourceWidth ||
        source.height !== sourceWidth / 2 ||
        source.format !== format
      )
        throw new Error('Unexpected Earth layer')
      const chain = skip
        ? { width, height: width / 2, format: source.format, levels: source.levels.slice(skip) }
        : source
      if (!jobs.request(key, [chain])) throw new Error('Earth storage refused')
      decoded += bytes
      peakDecoded = Math.max(peakDecoded, decoded)
      layer.pending = true
    }
    // Normally wait for synchronous scene admission. An explicitly
    // admitted opening may start the worker ahead of shader compilation.
    let started = false
    function start() {
      if (started || signal.aborted) return
      started = true
      void decode().catch(reject)
    }
    queueMicrotask(start)
    const layer = {
      start,
      ready,
      reject,
      bytes,
      remaining: bytes,
      refs: 0,
      pending: false,
      resident: false,
      publish() {
        // Re-sample the exact slot after error scopes have settled. A
        // cancelled request may already have a successor with the same name.
        if (signal.aborted) return
        const map = jobs.get(key)?.[0]
        if (!map || !layer.pending) return
        managed.add(map)
        decoded -= bytes
        reserved -= bytes
        resident += bytes
        layer.pending = false
        layer.resident = true
        resolve(map)
      },
      release() {
        if (--layer.refs) return
        layers.delete(key)
        controller.abort()
        reject(signal.reason)
        jobs.release(key)
        if (layer.pending) decoded -= bytes
        if (layer.resident) resident -= bytes
        else reserved -= bytes
      },
    }
    return layer
  }

  function hold(name: EarthLayer, preview: boolean) {
    const key = preview ? 'preview/' + name : name
    const layer = layers.get(key) ?? createLayer(name, key, preview ? 2 : 0)
    layers.set(key, layer)
    layer.refs++
    return layer
  }

  function acquire(compact: boolean, preview = false) {
    const width = compact ? 4096 : 8192
    if (width > max) {
      failures++
      reason = 'Earth map exceeds device limit'
      const ready = Promise.reject<never>(new RangeError(reason))
      void ready.catch(() => {})
      return { ready, release() {} }
    }
    if (!compact) ledger.configure('high', 1, 1)
    const set = [
      hold(`day-${width}`, preview),
      hold(`lights-${width}`, preview),
      hold('cloud', preview),
    ]
    let released = false
    function release() {
      if (released) return
      released = true
      for (const layer of set) layer.release()
    }
    const ready = Promise.all(set.map((layer) => layer.ready)).then(([day, lights, cloud]) => ({
      day: day!,
      lights: lights!,
      cloud: cloud!,
    }))
    // The factory can throw or retire before attaching its own handlers.
    void ready.catch((error: unknown) => {
      if (released) return
      failures++
      reason = String(error)
      release()
    })
    return { ready, release, startDay: set[0]!.start }
  }

  function pump(frame: number, preset: Settings['preset'], allowance: number, hidden = false) {
    if (!decoded || allowance <= 0 || jobs.stats().busy) return 0
    const slot = jobs.pendingSlot()
    if (!slot) return 0
    const layer = layers.get(slot)!
    // Keep the last 1x1 mip (one or four bytes) for a separate wake.
    // Even counted together with presentation, it fits inside headroom.
    // The writer only accepts whole rows, so withholding one byte suffices.
    if (hidden && reserved === layer.bytes && layer.remaining > 4)
      allowance = Math.min(allowance, layer.remaining - 1)
    if (!ledger.beginFrame(frame)) throw Error('Stale Earth upload opportunity')
    // C601 holds the larger storage class during a downgrade. The upload
    // allowance always comes from the requested (possibly lower) preset.
    ledger.configure(preset === 'ultra' ? 'ultra' : layers.has('day-8192') ? 'high' : preset, 1, 1)
    settled = jobs.flush(allowance).then(layer.publish, layer.reject)
    const bytes = ledger.stats().frameUpload
    layer.remaining -= bytes
    written += bytes
    if (hidden && !bytes) throw Error('Hidden Earth transfer failed')
    return bytes
  }

  return {
    acquire,
    get settled() {
      return settled
    },
    fullSupported: max >= 8192,
    pump,
    managed,
    get reserved() {
      return reserved
    },
    get resident() {
      return resident
    },
    get count() {
      return layers.size
    },
    stats: () => ({
      // Let a hidden flight wait for async GPU validation without
      // submitting more work ahead of the next row transfer.
      mapTransferBusy: jobs.stats().busy,
      mapLayers: layers.size,
      mapDecodedBytes: decoded,
      peakMapDecodedBytes: peakDecoded,
      mapResidentBytes: resident,
      mapReservedBytes: reserved,
      mapFailures: failures,
      lastMapError: reason,
      mapWrittenBytes: written,
    }),
    dispose() {
      jobs.dispose()
      ledger.dispose()
    },
  }
}

export type EarthStream = ReturnType<typeof earthStream>
