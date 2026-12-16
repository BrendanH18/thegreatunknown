import type { DataTexture, WebGPURenderer } from 'three/webgpu'
import type { Body } from '../../core/contracts'
import { createMapDecoder } from '../../core/images/decoder'
import { positive } from '../../core/runtime/resource'
import { limits } from '../../core/runtime/residency'
import { coastLease } from '../../planet/coast'
import { validEarthMaps } from '../../planet/earthMaps'
import type { EarthBake } from '../../planet/earthBake'
import { maskBytes } from '../../planet/ground/earth'
import { createSkyQueue } from '../../planet/scattering/queue'
import { width as directWidth, rows as directRows } from '../../planet/scattering/tables'
import type { SunsetMaps } from '../../planet/sunset'
import { earthStream } from './earth'
import { coastTransfer } from './coastTransfer'
import { checkEarth, earthLoanCost, type Width } from './earthLoansBudget'

interface Options {
  mapInput?: Parameters<typeof createMapDecoder>[0]
  loadCoast: Parameters<typeof coastLease>[0]
  cpuBytes: number
  textureBytes: number
  uploadBytes: number
  coastTransfer?: 'rows'
}

interface Backend {
  device?: GPUDevice
  gl?: WebGL2RenderingContext
}

type Warm = (renderer: WebGPURenderer, signal: AbortSignal) => Promise<void>
const owners = new WeakSet<WebGPURenderer>()

// One synchronous submission. Pop scopes before unrelated draws can enter.
async function upload(renderer: WebGPURenderer, submit: () => void) {
  const { device, gl } = renderer.backend as Backend
  device?.pushErrorScope('internal')
  device?.pushErrorScope('out-of-memory')
  device?.pushErrorScope('validation')
  let error: GPUError | null | undefined
  try {
    submit()
    if (gl && (gl.isContextLost() || gl.getError() !== gl.NO_ERROR))
      throw Error('Earth texture upload failed')
  } finally {
    if (device) {
      const errors = await Promise.all([
        device.popErrorScope(),
        device.popErrorScope(),
        device.popErrorScope(),
      ])
      error = errors.find(Boolean)
    }
  }
  if (error) throw Error(error.message)
}

export function createEarthLoans(renderer: WebGPURenderer, options: Options) {
  const { loadCoast, cpuBytes, textureBytes, uploadBytes } = options
  const rows = options.coastTransfer === 'rows'
  if (options.coastTransfer !== undefined && !rows) throw RangeError('Invalid coast transfer')
  const ceiling = rows ? Math.min(uploadBytes, limits.low.upload) : uploadBytes
  for (const limit of [cpuBytes, textureBytes, uploadBytes]) positive(limit)
  if (owners.has(renderer)) throw Error('Earth loans already owned')
  const backend = renderer.backend as Backend
  const { device, gl } = backend
  const max = device?.limits.maxTextureDimension2D ?? Number(gl?.getParameter(gl.MAX_TEXTURE_SIZE))
  const decoder = createMapDecoder(options.mapInput)
  const stream = earthStream(renderer, decoder, max, () => {
    lost = true
    void dispose()
  })
  owners.add(renderer)
  let pending: ReturnType<typeof stage> | undefined
  let current: typeof pending
  let hidden = false,
    lost = false,
    generation = 0,
    frame = -1,
    written = 0,
    peak = 0
  let peakCpu = 0,
    peakTextures = 0,
    denied = 0
  let closing: Promise<void> | undefined
  const draining = new Set<Promise<void>>()
  let retiringCpu = 0,
    retiringTextures = 0
  function checkDevice() {
    if (
      lost ||
      renderer.backend !== backend ||
      backend.device !== device ||
      backend.gl !== gl ||
      gl?.isContextLost()
    )
      throw Error('Invalid Earth device')
  }

  function stage(
    body: Body,
    width: Width,
    cost: ReturnType<typeof earthLoanCost>,
    detail?: EarthBake,
  ) {
    const id = ++generation
    const life = new AbortController()
    const { signal } = life
    const images = stream.acquire(width === 4096)
    const mask = coastLease(async (request) => {
      await Promise.resolve()
      check()
      return loadCoast(request)
    })
    const queue = createSkyQueue()
    const waiting: DataTexture[] = []
    let shoreline: ReturnType<typeof coastTransfer> | undefined
    let checking: Promise<void> | undefined
    let warming: Promise<void> | undefined
    let retired: Promise<void> | undefined
    let warmed = false
    let finish!: () => void, fail!: (error: unknown) => void
    const uploaded = new Promise<void>((resolve, reject) => {
      finish = resolve
      fail = reject
    })

    function check() {
      signal.throwIfAborted()
      if (hidden || closing || pending?.id !== id) throw Error('Stale Earth generation')
      try {
        checkDevice()
        checkEarth(body)
      } catch (error) {
        void retire(error)
        throw error
      }
    }

    function retire(reason: unknown = new DOMException('Earth retired', 'AbortError')) {
      if (retired) return retired
      const staging = pending?.id === id
      if (staging) pending = undefined
      if (current?.id === id) current = undefined
      const cpu = staging ? cost.cpuBytes - (current?.cost.residentCpu ?? 0) : cost.residentCpu
      const textures = staging
        ? cost.textureBytes - (current?.cost.residentTextures ?? 0)
        : current
          ? current.cost.textureBytes - current.cost.residentTextures
          : cost.residentTextures
      retiringCpu += cpu
      retiringTextures += textures
      // Register the drain before abort callbacks can try to re-enter.
      retired = Promise.resolve().then(async () => {
        if (warming) await Promise.allSettled([warming])
        images.release()
        mask.dispose()
        await Promise.all([queue.dispose(), checking, stream.settled])
      })
      draining.add(retired)
      void retired.then(() => {
        draining.delete(retired!)
        retiringCpu -= cpu
        retiringTextures -= textures
      })
      waiting.length = 0
      shoreline = undefined
      life.abort(reason)
      fail(reason)
      return retired
    }

    const extra = Promise.all([
      mask.ready,
      queue.replace(body, undefined, async () => {}, signal, detail),
    ]).then(([, sky]) => {
      check()
      const coast = mask.maps()!
      if (rows) shoreline = coastTransfer(renderer, coast)
      else waiting.push(coast.bits, coast.area)
      waiting.push(sky.direct, sky.diffuse)
      return { coast, tables: { direct: sky.direct, diffuse: sky.diffuse } }
    })
    // All three inputs cross a single barrier. No consumer can observe a
    // complete subset of an otherwise failed or superseded generation.
    const complete = Promise.all([images.ready, extra, uploaded])
      .then(([earth, other]): SunsetMaps => {
        check()
        if (!validEarthMaps(earth, width)) throw Error('Invalid Earth chain')
        return { earth, ...other }
      })
      .catch((error: unknown) => {
        void retire(error)
        throw error
      })
    const input = Object.freeze({
      earth: complete.then((maps) => maps.earth),
      coast: complete.then((maps) => maps.coast),
      tables: complete.then((maps) => maps.tables),
    })
    const ready = complete.then(() => {})
    for (const promise of [...Object.values(input), ready]) void promise.catch(() => {})

    function pump(index: number, allowance: number) {
      check()
      if (checking || stream.stats().mapTransferBusy) return 0
      const map = waiting[0]
      if (!map) return stream.pump(index, 'high', allowance)
      const partial = !!shoreline?.nextBytes
      const slice = partial ? shoreline?.plan(allowance) : undefined
      if (partial && !slice) return 0
      const bytes = slice?.bytes ?? map.image.data?.byteLength
      if (!bytes) throw Error('Missing Earth source')
      if (bytes > allowance) return 0
      checking = upload(renderer, slice?.submit ?? (() => renderer.initTexture(map)))
        .then(() => {
          if (signal.aborted) return
          check()
          if (!slice) waiting.shift()
          if (!waiting.length) finish()
        })
        .catch((error: unknown) => {
          void retire(error)
        })
        .finally(() => {
          checking = undefined
        })
      return bytes
    }

    function warm(draw: Warm) {
      check()
      if (warming) throw Error('Earth warm already started')
      warming = ready
        .then(async () => {
          check()
          await draw(renderer, signal)
          check()
          warmed = true
        })
        .catch((error: unknown) => {
          void retire(error)
          throw error
        })
      return warming
    }

    function commit() {
      check()
      if (!warmed) throw Error('Missing Earth warm draw')
      const old = current
      current = pending
      pending = undefined
      return old?.retire() ?? Promise.resolve()
    }

    const loan = Object.freeze({
      generation: id,
      width,
      input,
      lifetime: signal,
      ready,
      warm,
      commit,
      cancel() {
        if (current?.id === id) throw Error('Cannot cancel incumbent')
        return retire()
      },
    })
    return {
      id,
      cost,
      loan,
      retire,
      pump,
      nextBytes: () => shoreline?.nextBytes || waiting[0]?.image.data?.byteLength || 0,
    }
  }

  function prepare(body: Body, width: Width, detail?: EarthBake) {
    checkDevice()
    checkEarth(body)
    if (closing || hidden || pending || draining.size) throw Error('Earth loans unavailable')
    const cost = earthLoanCost(width, current?.loan.width)
    // The default still needs a whole mask. In row mode the largest
    // indivisible upload is C1505's direct RGBA16F table.
    if (
      width > max ||
      ceiling < (rows ? directWidth * directRows * 8 : maskBytes) ||
      cost.cpuBytes > cpuBytes ||
      cost.textureBytes > textureBytes
    ) {
      denied++
      throw RangeError('Earth loan budget refused')
    }
    peakCpu = Math.max(peakCpu, cost.cpuBytes)
    peakTextures = Math.max(peakTextures, cost.textureBytes)
    pending = stage(body, width, cost, detail)
    return pending.loan
  }

  function pump(index: number, allowance = uploadBytes) {
    if (
      hidden ||
      closing ||
      !pending ||
      !Number.isSafeInteger(index) ||
      index <= frame ||
      !Number.isSafeInteger(allowance) ||
      allowance < 1
    )
      return 0
    frame = index
    try {
      const bytes = pending.pump(index, Math.min(allowance, ceiling))
      written += bytes
      peak = Math.max(peak, bytes)
      return bytes
    } catch (error) {
      void pending?.retire(error)
      throw error
    }
  }

  function suspend(value: boolean) {
    hidden = value
    return hidden && pending ? pending.retire() : Promise.resolve()
  }

  function dispose() {
    if (!closing) {
      closing = Promise.resolve().then(async () => {
        await Promise.all(draining)
        stream.dispose()
        decoder.dispose()
        owners.delete(renderer)
      })
      void pending?.retire()
      void current?.retire()
    }
    return closing
  }

  return {
    prepare,
    pump,
    suspend,
    dispose,
    stats: () => ({
      ...stream.stats(),
      decoder: decoder.stats(),
      frame,
      hidden,
      lost,
      disposed: !!closing,
      pending: pending?.id,
      current: current?.id,
      draining: draining.size,
      nextBytes: pending?.nextBytes() ?? 0,
      written,
      peak,
      peakCpu,
      peakTextures,
      denied,
      cpuBytes: retiringCpu + (pending?.cost.cpuBytes ?? current?.cost.residentCpu ?? 0),
      textureBytes:
        retiringTextures + (pending?.cost.textureBytes ?? current?.cost.residentTextures ?? 0),
    }),
  }
}
