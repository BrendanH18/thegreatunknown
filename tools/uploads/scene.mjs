/* global window, document, performance, requestAnimationFrame, createImageBitmap, OffscreenCanvas,
   fetch, Response, DecompressionStream, GPUBufferUsage, GPUMapMode */
import * as T from 'three/webgpu'
import { texture, vec3 } from 'three/tsl'
import { createResidency, limits } from '../../src/core/runtime/residency'
import { transfers } from '../../src/render/uploads/transfer'

function check(value, where) {
  if (!value) throw new Error(where)
}

async function decode(name, width, format) {
  const height = width / 2
  const red = format === 'r8'
  const path = name === 'cloud' ? 'cloud.webp' : name + '-' + width + (red ? '.bin' : '.webp')
  const response = await fetch('/worlds/earth/' + path)
  check(response.ok, path)
  const levels = []
  if (red) {
    const data = new Uint8Array(
      await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    )
    check(data.length === width * height, path)
    const flipped = new Uint8Array(data.length)
    for (let y = 0; y < height; y++)
      flipped.set(data.subarray(y * width, (y + 1) * width), (height - 1 - y) * width)
    levels.push(flipped)
    for (let w = width / 2; w >= 1; w /= 2) {
      const prev = levels.at(-1)
      const next = new Uint8Array(w * Math.max(1, w / 2))
      for (let i = 0; i < next.length; i++) {
        const j = 2 * i + 2 * w * Math.floor(i / w)
        next[i] =
          w === 1
            ? (prev[0] + prev[1]) / 2
            : (prev[j] + prev[j + 1] + prev[j + 2 * w] + prev[j + 2 * w + 1]) / 4
      }
      levels.push(next)
    }
  } else {
    const bitmap = await createImageBitmap(await response.blob())
    check(bitmap.width === width && bitmap.height === height, path)
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    for (let w = width; w >= 1; w /= 2) {
      const h = Math.max(1, w / 2)
      ctx.setTransform(1, 0, 0, -1, 0, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      levels.push(new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer))
    }
    bitmap.close()
    canvas.width = 0
  }
  return { format, width, height, levels }
}

function complete({ width, height, format, levels }) {
  const type = format === 'r8' ? T.RedFormat : T.RGBAFormat
  const map = new T.DataTexture(levels[0], width, height, type)
  if (format === 'srgb') map.colorSpace = T.SRGBColorSpace
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.mipmaps = levels.map((data, i) => ({
    width: width >> i,
    height: Math.max(1, height >> i),
    data,
  }))
  map.needsUpdate = true
  return map
}

// Exhaustive comparison outside measured frames. Only buffer copies need 256-byte rows.
async function compare(backend, map, { width, height, format, levels }) {
  const { gl, device } = backend
  const { texture, textureGPU } = backend.get(map)
  const channels = format === 'r8' ? 1 : 4
  const fb = gl?.createFramebuffer()
  const old = gl?.getParameter(gl.READ_FRAMEBUFFER_BINDING)
  gl?.bindFramebuffer(gl.READ_FRAMEBUFFER, fb)
  for (const [mipLevel, data] of levels.entries()) {
    const w = Math.max(1, width >> mipLevel),
      h = Math.max(1, height >> mipLevel)
    const stride = w * channels
    const bytesPerRow = gl ? w * 4 : Math.ceil(stride / 256) * 256
    const rows = Math.min(h, Math.floor(4194304 / bytesPerRow))
    let pixels
    if (gl) {
      gl.framebufferTexture2D(
        gl.READ_FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        textureGPU,
        mipLevel,
      )
      check(
        gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
        'framebuffer',
      )
      pixels = new Uint8Array(rows * bytesPerRow)
    }
    const buffer = device?.createBuffer({
      size: rows * bytesPerRow,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    for (let y = 0; y < h; y += rows) {
      const n = Math.min(rows, h - y)
      if (gl) {
        gl.readPixels(0, y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        check(!gl.getError(), 'readPixels')
      } else {
        const encoder = device.createCommandEncoder()
        encoder.copyTextureToBuffer(
          { texture, mipLevel, origin: [0, y] },
          { buffer, bytesPerRow },
          [w, n],
        )
        device.queue.submit([encoder.finish()])
        await buffer.mapAsync(GPUMapMode.READ)
        pixels = new Uint8Array(buffer.getMappedRange())
      }
      const step = gl ? 4 / channels : 1
      for (let j = 0; j < n; j++)
        for (let x = 0; x < stride; x++)
          if (pixels[j * bytesPerRow + x * step] !== data[(j + y) * stride + x])
            throw new Error([format, mipLevel, y + j, x].join('/'))
      buffer?.unmap()
    }
    buffer?.destroy()
  }
  gl?.bindFramebuffer(gl.READ_FRAMEBUFFER, old)
  gl?.deleteFramebuffer(fb)
}

window.run = async (mode) => {
  const forceWebGL = mode !== 'webgpu'
  const canvas = document.querySelector('canvas')
  const renderer = new T.WebGPURenderer({ canvas, forceWebGL, antialias: false })
  renderer.setSize(768, 384)
  await renderer.init()
  const { backend } = renderer
  const { gl, device } = backend
  check(forceWebGL ? backend.isWebGLBackend : backend.isWebGPUBackend, 'backend')
  const max = gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? device.limits.maxTextureDimension2D
  const ledger = createResidency('low', canvas.width, canvas.height)
  const jobs = transfers(renderer, ledger)
  const start = performance.now()
  const cloud = await decode('cloud', 2048, 'rgba8')
  const earth = async (w) => [await decode('day', w, 'srgb'), await decode('lights', w, 'r8')]
  const low = await earth(4096)
  const high = await earth(8192)
  const cache = [cloud, ...low, ...high]
    .flatMap((s) => s.levels)
    .reduce((a, b) => a + b.byteLength, 0)
  const decodeMs = performance.now() - start
  const nodes = [...low, cloud].map((s) => texture(complete(s)))
  const material = new T.MeshBasicNodeMaterial()
  material.colorNode = nodes[0].rgb
    .mul(0.83)
    .add(nodes[1].r.mul(vec3(1, 0.55, 0.18)))
    .add(nodes[2].r.mul(0.24))
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  camera.position.z = 1
  const cold = performance.now()
  await renderer.compileAsync(quad, camera)
  const compileMs = performance.now() - cold
  const draw = (maps) => {
    nodes.forEach((node, i) => (node.value = maps[i]))
    renderer.render(quad, camera)
  }
  for (const [key, sources] of [
    ['low', low],
    ['high', high],
  ]) {
    const maps = key === 'low' ? nodes.map((n) => n.value) : [...sources, cloud].map(complete)
    draw(maps)
    await window.capture(key + '-bulk')
    maps.forEach((map) => map.dispose())
  }
  const baseline = renderer.info.memory.textures
  const frames = []
  let previous
  async function frame(label) {
    await new Promise(requestAnimationFrame)
    const now = performance.now()
    const gap = previous ? now - previous : 0
    previous = now
    ledger.beginFrame(frames.length)
    const calls = window.trace.calls
    const before = calls.length
    const pending = jobs.flush()
    const submit = performance.now() - now
    await pending
    const checked = performance.now() - now
    const maps = jobs.get('earth')
    if (maps && jobs.get('cloud')) draw([...maps, ...jobs.get('cloud')])
    const { frameUpload, preset, total, active } = ledger.stats()
    const writes = calls.slice(before)
    const bytes = writes.reduce((sum, c) => sum + c.bytes, 0)
    check(
      frameUpload === bytes && bytes <= limits[preset].upload,
      'budget ' + bytes + '/' + frameUpload,
    )
    const wall = performance.now() - now
    frames.push({ label, preset, bytes, writes, total, active, gap, submit, checked, wall })
  }
  async function promote(label, slot, sources) {
    const old = jobs.get(slot)
    check(jobs.request(slot, sources), label)
    previous = 0
    do {
      check(frames.length < 500 && jobs.get(slot) === old, 'unfinished')
      await frame(label)
    } while (jobs.get(slot) === old)
    if (slot === 'earth') await frame(label + '-draw')
    const maps = jobs.get(slot)
    if (!label.endsWith('1'))
      for (const [i, map] of maps.entries()) await compare(backend, map, sources[i])
    if (slot === 'earth') await window.capture(label)
    if (!jobs.stats().pending)
      check(renderer.info.memory.textures === baseline + ledger.stats().allocations, 'live')
  }
  window.trace.start()
  await promote('cloud', 'cloud', [cloud])
  await promote('low0', 'earth', low)
  check(!jobs.request('earth', high), 'Low admission')
  for (let i = 0; i < 2; i++) {
    check(ledger.configure('high', 768, 384), 'High')
    const old = jobs.get('earth')
    check(jobs.request('earth', high), 'cancel')
    previous = 0
    await frame('cancel')
    await frame('cancel')
    jobs.cancel('earth')
    check(jobs.get('earth') === old && !ledger.stats().reserved, 'cancel')
    await window.capture('cancel' + i)
    await promote('high' + i, 'earth', high)
    check(!ledger.configure('low', 768, 384), 'premature downgrade')
    await promote('return' + i, 'earth', low)
    check(ledger.configure('low', 768, 384), 'Low')
  }
  jobs.release('earth')
  jobs.release('cloud')
  check(!ledger.stats().total, 'eviction')
  const odd = { format: 'r8', width: 1025, height: 1025, levels: [] }
  for (let w = 1025; w; w >>= 1)
    odd.levels.push(Uint8Array.from({ length: w * w }, (_, i) => i % 251))
  check(jobs.request('background', [cloud], false), 'prefetch')
  await promote('odd', 'visible', [odd])
  check(!jobs.get('background') && frames.at(-2).writes[0].width === 1025, 'priority')
  previous = 0
  await frame('teardown')
  if (device) {
    device.destroy()
    await device.lost
  } else if (mode === 'webgl2') {
    renderer.onDeviceLost = (info) => check(info.api === 'WebGL', 'unexpected device loss')
    const lost = new Promise((resolve) =>
      canvas.addEventListener('webglcontextlost', resolve, { once: true }),
    )
    gl.getExtension('WEBGL_lose_context').loseContext()
    await lost
  }
  check(mode === 'webkit' || jobs.stats().disposed, 'loss')
  jobs.dispose()
  jobs.dispose()
  const release = jobs.stats()
  check(!release.ledger.total && renderer.info.memory.textures === baseline, 'release')
  material.dispose()
  quad.geometry.dispose()
  renderer.dispose()
  return {
    cache,
    decodeMs,
    compileMs,
    loss: mode !== 'webkit',
    frames,
    release,
    backend: device ? 'webgpu' : 'webgl2',
    max,
  }
}
