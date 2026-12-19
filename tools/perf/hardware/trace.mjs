import { adapterVendor } from './proof.mjs'

// This function is injected by Playwright before the production entry runs.
// The original API calls and promises retain their return values.
export function observe() {
  const w = globalThis
  const trace = {
    stage: 'opening',
    times: [],
    adapters: [],
    uploads: [],
    targets: [],
    pipelines: [],
    inputs: [],
    hidden: false,
    submits: 0,
    overflow: false,
  }
  w.flightTrace = trace
  const now = () => w.performance.now()
  const push = (list, value) => {
    if (list.length < 8192) list.push(value)
    else trace.overflow = true
  }
  function hook(type, name, before) {
    const p = w[type]?.prototype
    const fn = p?.[name]
    if (!fn) return
    p[name] = function (...args) {
      before(this, args)
      return Reflect.apply(fn, this, args)
    }
  }
  // Attribute uploads and work to their actual owner even during warm-up,
  // when the prepared canvas does not yet have an ID. Never create a
  // probe context on a different canvas to infer this one's renderer.
  let gl,
    surface,
    queue,
    mixed = false
  function bind(context) {
    if (gl && gl !== context) mixed = true
    gl = context
  }
  // High can choose different antialiasing paths at the same viewport.
  // Record the actual allocation calls without adding a readback or
  // retaining the textures. Only the scene allocates full-size HDR.
  hook('GPUDevice', 'createTexture', (_, [d]) => {
    if (d.format !== 'rgba16float' && d.format !== 'rg11b10ufloat') return
    if (!(d.usage & w.GPUTextureUsage.RENDER_ATTACHMENT)) return
    push(trace.targets, {
      width: d.size.width ?? d.size[0],
      height: d.size.height ?? d.size[1],
      format: d.format,
      samples: d.sampleCount ?? 1,
    })
  })
  for (const method of ['texStorage2D', 'renderbufferStorageMultisample'])
    hook('WebGL2RenderingContext', method, (context, [, count, type, width, height]) => {
      if (type !== context.RGBA16F && type !== context.R11F_G11F_B10F) return
      const format = type === context.RGBA16F ? 'rgba16float' : 'rg11b10ufloat'
      const samples = method === 'texStorage2D' ? 1 : count
      push(trace.targets, { width, height, format, samples })
    })
  for (const name of [
    'drawArrays',
    'drawElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
    'drawRangeElements',
  ])
    hook('WebGL2RenderingContext', name, (context) => {
      bind(context)
      trace.submits++
    })
  hook('WebGL2RenderingContext', 'linkProgram', () =>
    push(trace.pipelines, { at: now(), stage: trace.stage }),
  )
  for (const name of ['texImage2D', 'texSubImage2D'])
    hook('WebGL2RenderingContext', name, (context, args) => {
      bind(context)
      const sub = name === 'texSubImage2D'
      const source = args.length < 9 ? args.at(-1) : null
      const width = source ? source.width : args[sub ? 4 : 3]
      const height = source ? source.height : args[sub ? 5 : 4]
      const format = args[source ? (sub ? 4 : 3) : 6]
      const type = args[source ? (sub ? 5 : 4) : 7]
      if (!width || !height || args.at(-1) === null) return
      const bpp =
        type === context.UNSIGNED_BYTE &&
        (format === context.RED ? 1 : format === context.RGBA ? 4 : null)
      push(trace.uploads, {
        at: now(),
        stage: trace.stage,
        name,
        width,
        height,
        layers: 1,
        format,
        type,
        mip: args[1],
        y: sub ? args[3] : 0,
        bytes: bpp ? bpp * width * height : null,
      })
    })
  hook('GPUCanvasContext', 'configure', (context, [descriptor]) => {
    if (surface && surface !== context) mixed = true
    surface = context
    if (queue && queue !== descriptor.device.queue) mixed = true
    queue = descriptor.device.queue
  })
  w.flightCanvas = () => {
    const canvas = w.document.getElementById('space')
    const backend = canvas.dataset.backend
    const context = backend === 'webgl2' ? gl : surface
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      backend,
      sameCanvas:
        !!context &&
        context.canvas === canvas &&
        canvas.isConnected &&
        w.document.querySelectorAll('canvas').length === 1 &&
        canvas.getContext(backend) === context,
      live: gl ? !gl.isContextLost() : !!surface,
      mixed: mixed || !!(gl && (surface || queue)),
      vendor: ext && gl.getParameter(ext.UNMASKED_VENDOR_WEBGL),
      renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
    }
  }
  hook('GPUAdapter', 'requestDevice', (adapter) => {
    const { vendor, architecture, description, isFallbackAdapter } = adapter.info
    push(trace.adapters, { vendor, architecture, description, isFallbackAdapter })
  })
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync'])
    hook('GPUDevice', name, () => push(trace.pipelines, { at: now(), stage: trace.stage }))
  hook('GPUQueue', 'submit', (owner) => {
    if (queue && owner !== queue) mixed = true
    queue = owner
    trace.submits++
  })
  for (const name of ['copyExternalImageToTexture', 'writeTexture']) {
    hook('GPUQueue', name, (owner, args) => {
      if (queue && owner !== queue) mixed = true
      queue = owner
      const external = name === 'copyExternalImageToTexture'
      const dst = args[external ? 1 : 0]
      const size = args[external ? 2 : 3]
      const width = size.width ?? size[0]
      const height = size.height ?? size[1] ?? 1
      const layers = size.depthOrArrayLayers ?? size[2] ?? 1
      const format = dst.texture.format
      const bpp = { r8unorm: 1, rgba8unorm: 4, 'rgba8unorm-srgb': 4 }[format]
      push(trace.uploads, {
        at: now(),
        stage: trace.stage,
        name,
        width,
        height,
        layers,
        format,
        mip: dst.mipLevel ?? 0,
        y: dst.origin?.[1] ?? dst.origin?.y ?? 0,
        bytes: bpp ? width * height * layers * bpp : null,
      })
    })
  }
  // Change stage on the real key edge, not on a preceding automation call.
  // The mutation time is the HUD acknowledgement, not presentation time.
  for (const name of ['keydown', 'keyup'])
    w.addEventListener(
      name,
      (event) => {
        if (trace.finished || event.code !== 'Space') return
        const down = name === 'keydown'
        const stage = ['first', 'coast', 'second', 'cut'][trace.inputs.length]
        trace.stage = stage
        const entry = { stage, down, trusted: event.isTrusted, at: now(), stamp: event.timeStamp }
        push(trace.inputs, entry)
        const hud = w.document.querySelector('.thrust')
        const observer = new w.MutationObserver(() => {
          if (hud.textContent === (down ? '100%' : '0%')) {
            entry.hud = now()
            observer.disconnect()
          }
        })
        observer.observe(hud, { childList: true, characterData: true, subtree: true })
      },
      true,
    )
  trace.hidden = w.document.hidden
  w.document.addEventListener('visibilitychange', () => {
    if (w.document.hidden) trace.hidden = true
  })
  function sample(ms) {
    if (trace.finished) return
    if (w.document.body?.dataset.flight === 'active')
      push(trace.times, { ms, at: now(), stage: trace.stage, submits: trace.submits })
    w.requestAnimationFrame(sample)
  }
  w.requestAnimationFrame(sample)
}

export function hardware(adapters) {
  return (
    adapters.length > 0 &&
    adapters.every((a) => adapterVendor(a) === 'nvidia' && a.isFallbackAdapter === false)
  )
}

export function summarize(trace) {
  const report = {}
  for (const stage of ['opening', 'first', 'coast', 'second', 'cut']) {
    const gaps = []
    let submits = 0
    for (let i = 1; i < trace.times.length; i++) {
      const f = trace.times[i]
      if (f.stage !== stage) continue
      const prior = trace.times[i - 1]
      const dt = f.ms - prior.ms
      if (
        !Number.isFinite(dt) ||
        !(dt > 0) ||
        !Number.isSafeInteger(f.submits) ||
        f.submits < prior.submits
      )
        throw Error('Non-monotonic frame clock')
      gaps.push(dt)
      submits += f.submits - prior.submits
    }
    if (gaps.length < 4 || !submits) throw Error('Incomplete stage ' + stage)
    const first = gaps[0]
    gaps.sort((a, b) => a - b)
    const quantile = (q) => gaps[Math.ceil(gaps.length * q) - 1]
    report[stage] = {
      count: gaps.length,
      first,
      median: quantile(0.5),
      p95: quantile(0.95),
      max: quantile(1),
      over50: gaps.filter((ms) => ms > 50).length,
      submits,
      pipelines: trace.pipelines.filter((p) => p.stage === stage).length,
    }
  }
  return report
}
