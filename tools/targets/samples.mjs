/* global navigator, GPUTextureUsage, document */
// Run in a separate browser context. An unsupported request can be
// rounded up by WebGL or reported asynchronously by WebGPU.
export async function measureSamples(mode) {
  if (mode === 'webgpu') {
    const adapter = await navigator.gpu.requestAdapter()
    const device = await adapter.requestDevice()
    const supported = []
    const attempts = []
    for (const sampleCount of [1, 2, 4]) {
      device.pushErrorScope('validation')
      for (const format of ['rgba16float', 'depth24plus']) {
        const t = device.createTexture({
          size: [4, 4],
          sampleCount,
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        })
        t.destroy()
      }
      const error = await device.popErrorScope()
      attempts.push({ sampleCount, error: error?.message })
      if (!error) supported.push(sampleCount)
    }
    device.destroy()
    return { supported, attempts }
  }
  const gl = document.createElement('canvas').getContext('webgl2')
  gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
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
  return { supported, colour, depth }
}
