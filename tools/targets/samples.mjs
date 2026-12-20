/* global navigator, GPUTextureUsage, document */
// Run in a separate browser context. An unsupported request can be
// rounded up by WebGL or reported asynchronously by WebGPU.
export async function measureSamples(mode) {
  if (mode === 'webgpu') {
    const adapter = await navigator.gpu.requestAdapter()
    const requiredFeatures = adapter.features.has('rg11b10ufloat-renderable')
      ? ['rg11b10ufloat-renderable']
      : []
    const device = await adapter.requestDevice({ requiredFeatures })
    const attempts = []
    async function inspect(colour) {
      const supported = []
      for (const sampleCount of [1, 2, 4]) {
        device.pushErrorScope('validation')
        for (const format of [colour, 'depth24plus']) {
          const t = device.createTexture({
            size: [4, 4],
            sampleCount,
            format,
            usage: GPUTextureUsage.RENDER_ATTACHMENT,
          })
          t.destroy()
        }
        const error = await device.popErrorScope()
        attempts.push({ colour, sampleCount, error: error?.message })
        if (!error) supported.push(sampleCount)
      }
      return supported
    }
    const supported = await inspect('rgba16float')
    const packed = requiredFeatures.length ? await inspect('rg11b10ufloat') : []
    device.destroy()
    return { supported, packed, attempts }
  }
  const gl = document.createElement('canvas').getContext('webgl2')
  const floats = gl.getExtension('EXT_color_buffer_float')
  if (!floats) gl.getExtension('EXT_color_buffer_half_float')
  function inspect(format) {
    const counts = Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES))
    const buffer = gl.createRenderbuffer()
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 2, format, 4, 4)
    const allocatedForTwo = gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_SAMPLES)
    const error = gl.getError()
    gl.deleteRenderbuffer(buffer)
    return { counts, allocatedForTwo, error }
  }
  const colour = inspect(gl.RGBA16F)
  const depth = inspect(gl.DEPTH_COMPONENT24)
  const supported = [
    1,
    ...[2, 4].filter((n) => colour.counts.includes(n) && depth.counts.includes(n)),
  ]
  const rgb = floats && inspect(gl.R11F_G11F_B10F)
  const packed = [2, 4].filter((n) => rgb?.counts.includes(n) && depth.counts.includes(n))
  return { supported, colour, depth, packed, rgb }
}
