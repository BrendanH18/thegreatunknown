import { RedFormat, UnsignedByteType, type DataTexture, type WebGPURenderer } from 'three/webgpu'
import type { CoastMaps } from '../../planet/coast'

// Same pinned Three r187 backend as C1102. Use its own mip generator so
// rounding, filtering and level count agree with the intact C1805 upload.
interface Backend {
  device?: GPUDevice
  gl?: WebGL2RenderingContext
  state?: {
    bindTexture(target: number, texture: WebGLTexture): void
    pixelStorei(name: number, value: number): void
  }
  textureUtils?: { _passUtils: object | null }
  get(map: DataTexture): {
    texture?: GPUTexture
    textureGPU?: WebGLTexture
    glInternalFormat?: number
  }
  generateMipmaps(map: DataTexture): void
}

function source(map: DataTexture, width: number, height: number, mips: boolean) {
  const data = map.image.data
  if (
    !(data instanceof Uint8Array) ||
    data.byteLength !== width * height ||
    map.width !== width ||
    map.height !== height ||
    map.format !== RedFormat ||
    map.type !== UnsignedByteType ||
    map.flipY ||
    map.premultiplyAlpha ||
    map.generateMipmaps !== mips ||
    map.mipmaps.length ||
    !map.source.dataReady ||
    !map.mipmapsAutoUpdate ||
    !map.version
  )
    throw Error('Invalid coast source')
  return { map, data, width, height, mips, version: map.version }
}

export function coastTransfer(renderer: WebGPURenderer, maps: CoastMaps) {
  const backend = renderer.backend as unknown as Backend
  const { device, gl, state } = backend
  if (
    typeof backend.generateMipmaps !== 'function' ||
    (device ? backend.textureUtils?._passUtils === undefined : !gl || !state)
  )
    throw Error('Unsupported coast backend')
  const sources = [source(maps.bits, 1024, 4096, false), source(maps.area, 2048, 1024, true)]
  let index = 0,
    y = 0
  // WebGPUTexturePassUtils writes one flip uniform on first construction.
  const setup = () => (device && backend.textureUtils!._passUtils === null ? 4 : 0)
  function plan(allowance: number) {
    const item = sources[index]
    if (!item || !Number.isSafeInteger(allowance) || allowance < item.width) return
    const { map, width, height, data, mips, version } = item
    const remaining = height - y
    let count = Math.min(remaining, Math.floor(allowance / width))
    const extra = mips ? setup() : 0
    if (count === remaining && count * width + extra > allowance) count--
    if (!count) return
    const start = y
    const charge = count * width + (count === remaining ? extra : 0)
    function submit() {
      if (
        sources[index] !== item ||
        y !== start ||
        map.version !== version ||
        map.image.data !== data ||
        data.byteLength !== width * height
      )
        throw Error('Stale coast upload')
      if (!start) {
        // Allocate the original texture and chain without uploading base data
        // or deriving levels from uninitialized memory. No asynchronous gap.
        map.source.dataReady = false
        map.mipmapsAutoUpdate = false
        try {
          renderer.initTexture(map)
        } finally {
          map.source.dataReady = true
          map.mipmapsAutoUpdate = true
        }
      }
      const { texture, textureGPU, glInternalFormat } = backend.get(map)
      const slice = data.subarray(start * width, (start + count) * width)
      const levels = mips ? 12 : 1
      if (device) {
        if (
          !texture ||
          texture.format !== 'r8unorm' ||
          texture.width !== width ||
          texture.height !== height ||
          texture.mipLevelCount !== levels
        )
          throw Error('Invalid coast storage')
        device.queue.writeTexture({ texture, origin: [0, start] }, slice, { bytesPerRow: width }, [
          width,
          count,
        ])
      } else if (gl && state) {
        if (!textureGPU || glInternalFormat !== gl.R8) throw Error('Invalid coast storage')
        state.bindTexture(gl.TEXTURE_2D, textureGPU)
        if (!start && gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_IMMUTABLE_LEVELS) !== levels)
          throw Error('Invalid coast levels')
        state.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        for (const field of [
          gl.UNPACK_FLIP_Y_WEBGL,
          gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,
          gl.UNPACK_ROW_LENGTH,
          gl.UNPACK_SKIP_PIXELS,
          gl.UNPACK_SKIP_ROWS,
        ])
          state.pixelStorei(field, 0)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, start, width, count, gl.RED, gl.UNSIGNED_BYTE, slice)
      }
      y += count
      if (y === height) {
        if (mips) backend.generateMipmaps(map)
        y = 0
        index++
      }
    }
    return { bytes: charge, submit }
  }
  return {
    plan,
    get nextBytes() {
      const item = sources[index]
      if (!item) return 0
      return item.width + (item.mips && y === item.height - 1 ? setup() : 0)
    },
  }
}
