import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  REVISION,
  SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu'
import { limits, type createResidency, type Reservation } from '../../core/runtime/residency'
import { image } from '../../core/runtime/resource'

type Ledger = ReturnType<typeof createResidency>
export interface Source {
  format: 'r8' | 'rgba8' | 'srgb'
  width: number
  height: number
  levels: readonly Uint8Array<ArrayBuffer>[]
}

function plan({ format, width, height, levels }: Source, max: number) {
  if (!['r8', 'rgba8', 'srgb'].includes(format) || Math.max(width, height) > max)
    throw new RangeError('Unsupported texture')
  const key = image('texture', {
    format: format === 'srgb' ? 'rgba8' : format,
    width,
    height,
    mips: 'full',
  })
  const rows = []
  for (let level = 0; ; level++) {
    const data = levels[level]
    const stride = width * (format === 'r8' ? 1 : 4)
    if (!(data instanceof Uint8Array) || data.byteLength !== height * stride)
      throw new RangeError('Invalid packed mip')
    rows.push({ data, width, height, stride })
    if (width === 1 && height === 1) break
    width = Math.max(1, width >> 1)
    height = Math.max(1, height >> 1)
  }
  if (levels.length !== rows.length) throw new RangeError('Unexpected mip')
  return { key, format, rows }
}

// r187 private fields. Keep the GL state cache in sync with direct writes.
export interface Backend {
  isWebGPUBackend?: boolean
  isWebGLBackend?: boolean
  device?: GPUDevice
  gl?: WebGL2RenderingContext
  state?: {
    bindTexture(target: number, texture: WebGLTexture): void
    pixelStorei(name: number, value: number): void
  }
  get(map: DataTexture): {
    texture?: GPUTexture
    textureGPU?: WebGLTexture
    glInternalFormat?: number
  }
}

export function tightRows(gl: WebGL2RenderingContext, state: NonNullable<Backend['state']>) {
  state.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0)
  state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0)
  for (const field of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS])
    state.pixelStorei(field, 0)
}

function driver(renderer: WebGPURenderer) {
  const backend = renderer.backend as unknown as Backend
  const { device, gl, state } = backend
  if (
    REVISION !== '187' ||
    typeof backend.get !== 'function' ||
    !(
      (device &&
        backend.isWebGPUBackend &&
        typeof device.queue?.writeTexture === 'function' &&
        typeof device.pushErrorScope === 'function' &&
        typeof device.popErrorScope === 'function') ||
      (gl &&
        backend.isWebGLBackend &&
        typeof state?.bindTexture === 'function' &&
        typeof state.pixelStorei === 'function')
    )
  )
    throw new Error('Unsupported Three upload backend')
  const max = device?.limits.maxTextureDimension2D ?? Number(gl!.getParameter(gl!.MAX_TEXTURE_SIZE))
  function write(
    map: DataTexture,
    source: ReturnType<typeof plan>,
    level: number,
    y: number,
    count: number,
  ) {
    const { data, width, stride } = source.rows[level]!
    const { texture, textureGPU, glInternalFormat } = backend.get(map)
    const red = source.format === 'r8'
    const srgb = source.format === 'srgb'
    const bytes = data.subarray(y * stride, (y + count) * stride)
    if (device) {
      if (
        !texture ||
        texture.format !== (red ? 'r8unorm' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm') ||
        texture.mipLevelCount !== source.rows.length
      )
        throw new Error('Invalid GPU storage')
      // writeTexture accepts tight rows, unlike copyBufferToTexture.
      device.queue.writeTexture(
        { texture, mipLevel: level, origin: [0, y] },
        bytes,
        { bytesPerRow: stride },
        [width, count],
      )
    } else if (gl && state) {
      if (!textureGPU || glInternalFormat !== (red ? gl.R8 : srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8))
        throw new Error('Invalid GL storage')
      state.bindTexture(gl.TEXTURE_2D, textureGPU)
      tightRows(gl, state)
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        level,
        0,
        y,
        width,
        count,
        red ? gl.RED : gl.RGBA,
        gl.UNSIGNED_BYTE,
        bytes,
      )
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('GL upload failed')
    }
  }
  return { write, max, device, gl }
}

interface Batch {
  ticket: Reservation
  maps: DataTexture[]
}
interface Job extends Batch {
  sources: ReturnType<typeof plan>[]
  visible: boolean
  level: number
  y: number
}

function retire(batch?: Batch) {
  if (!batch) return
  for (const map of batch.maps) map.dispose()
  batch.ticket.release()
}

/** Borrow immutable packed chains until cancellation or promotion. One
 * ledger across all slots. The owner begins each frame before pumping. */
export function transfers(renderer: WebGPURenderer, ledger: Ledger, earth?: { lost(): void }) {
  const { write, max, device, gl } = driver(renderer)
  const active = new Map<string, Batch>()
  const pending = new Map<string, Job>()
  let disposed = false
  let busy = false

  function cancel(slot: string) {
    const job = pending.get(slot)
    pending.delete(slot)
    if (job) job.sources.length = 0
    retire(job)
  }
  function release(slot: string) {
    cancel(slot)
    retire(active.get(slot))
    active.delete(slot)
  }
  function dispose() {
    disposed = true
    for (const slot of pending.keys()) cancel(slot)
    for (const slot of active.keys()) release(slot)
    gl?.canvas.removeEventListener('webglcontextlost', lost)
  }
  function lost() {
    if (disposed) return
    earth?.lost()
    dispose()
  }
  gl?.canvas.addEventListener('webglcontextlost', lost)
  void device?.lost.then(lost)

  function request(slot: string, inputs: readonly Source[], visible = true) {
    if (disposed) throw new Error('Disposed')
    const sources = inputs.map((s) => plan(s, max))
    cancel(slot)
    const ticket = ledger.reserve(sources.map((s) => s.key))
    if (!ticket) return false
    pending.set(slot, { ticket, sources, visible, maps: [], level: 0, y: 0 })
    return true
  }

  function submit(job: Job, left: number) {
    while (job.sources.length) {
      const source = job.sources[0]!
      const { width, height, stride } = source.rows[job.level]!
      const count = Math.min(height - job.y, Math.floor(left / stride))
      if (!count) return
      if (!job.ticket.upload(source.key, count * stride)) throw new Error('Transfer refused')
      if (!job.y && !job.level) {
        const map = new DataTexture(
          null,
          width,
          height,
          source.format === 'r8' ? RedFormat : RGBAFormat,
        )
        job.maps.push(map)
        if (earth) {
          map.wrapS = RepeatWrapping
          map.anisotropy = width === 8192 ? 4 : 1
        }
        if (source.format === 'srgb') map.colorSpace = SRGBColorSpace
        map.magFilter = LinearFilter
        map.minFilter = LinearMipmapLinearFilter
        map.generateMipmaps = true
        map.mipmapsAutoUpdate = false
        map.source.dataReady = false
        map.needsUpdate = true
        renderer.initTexture(map)
      }
      write(job.maps.at(-1)!, source, job.level, job.y, count)
      left -= count * stride
      job.y += count
      if (job.y === height) {
        job.y = 0
        if (++job.level === source.rows.length) {
          job.level = 0
          job.sources.shift()
        }
      }
    }
  }

  function pendingSlot() {
    for (const [name, candidate] of pending) {
      if (candidate.visible) return name
    }
    return pending.keys().next().value
  }

  async function flush(allowance = Infinity) {
    if (busy || disposed || !pending.size) return
    const { frame, frameUpload, preset } = ledger.stats()
    if (frame < 0 || frameUpload >= limits[preset].upload) return
    const slot = pendingSlot()!
    const job = pending.get(slot)!
    busy = true
    try {
      // Pop before yielding so unrelated rendering cannot enter these scopes.
      device?.pushErrorScope('internal')
      device?.pushErrorScope('out-of-memory')
      device?.pushErrorScope('validation')
      let error: GPUError | null | undefined
      try {
        submit(job, Math.min(allowance, limits[preset].upload - frameUpload))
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
      if (error) throw new Error(error.message)
      if (pending.get(slot) !== job || job.sources.length) return
      if (!job.ticket.commit()) throw new Error('Revoked')
      pending.delete(slot)
      retire(active.get(slot))
      active.set(slot, { ticket: job.ticket, maps: job.maps })
    } catch (error) {
      if (pending.get(slot) !== job) return
      cancel(slot)
      throw error
    } finally {
      busy = false
    }
  }
  return {
    request,
    cancel,
    release,
    dispose,
    flush,
    pendingSlot,
    get: (slot: string): readonly DataTexture[] | undefined => active.get(slot)?.maps,
    stats: () => ({
      busy,
      disposed,
      active: active.size,
      pending: pending.size,
      ledger: ledger.stats(),
    }),
  }
}
