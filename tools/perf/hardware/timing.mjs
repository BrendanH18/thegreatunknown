// Injected on the ordinary root only. The opt-in device lab owns its own
// renderer timer. Bracket the flight's animation callback including offscreen
// work. Keep only callbacks that actually issued draws to the flight canvas.
export function installTiming() {
  const w = globalThis
  const raf = w.requestAnimationFrame.bind(w)
  const pending = []
  const free = []
  const timer = { source: 'unavailable', samples: [], attempts: 0, missing: 0, disjoint: false }
  let gl,
    ext,
    stop = false,
    last = -1
  // Installed before the draw observer. Timestamp resolves are never
  // counted as product submissions. Stamps go on the real render passes.
  const submit = w.GPUQueue?.prototype.submit
  const resources = []
  let device,
    set,
    resolve,
    passes = 0,
    stamping = false
  function gpu(canvas) {
    device = canvas.getContext('webgpu')?.getConfiguration()?.device
    if (!device?.features.has('timestamp-query')) return retire('unsupported')
    const flags = w.GPUBufferUsage
    set = device.createQuerySet({ type: 'timestamp', count: 64 })
    resources.push(set)
    resolve = device.createBuffer({ size: 512, usage: flags.QUERY_RESOLVE | flags.COPY_SRC })
    resources.push(resolve)
    for (let i = 0; i < 16; i++) {
      const buffer = device.createBuffer({ size: 512, usage: flags.MAP_READ | flags.COPY_DST })
      free.push(buffer)
      resources.push(buffer)
    }
    for (const method of ['beginRenderPass', 'beginComputePass']) {
      const proto = w.GPUCommandEncoder.prototype
      const previous = proto[method]
      proto[method] = function (descriptor) {
        if (!stamping || stop) return previous.call(this, descriptor)
        if (descriptor?.timestampWrites || passes >= 32) {
          passes = 33
          return previous.call(this, descriptor)
        }
        const index = 2 * passes++
        return previous.call(this, {
          ...descriptor,
          timestampWrites: {
            querySet: set,
            beginningOfPassWriteIndex: index,
            endOfPassWriteIndex: index + 1,
          },
        })
      }
    }
    timer.source = 'timestamp-query'
  }
  async function resolvePasses(buffer, frame, count) {
    try {
      const size = count * 16
      const encoder = device.createCommandEncoder()
      encoder.resolveQuerySet(set, 0, count * 2, resolve, 0)
      encoder.copyBufferToBuffer(resolve, 0, buffer, 0, size)
      submit.call(device.queue, [encoder.finish()])
      await buffer.mapAsync(w.GPUMapMode.READ, 0, size)
      if (stop) return
      const stamps = new BigUint64Array(buffer.getMappedRange(0, size))
      let first = stamps[0],
        end = stamps[1]
      for (let i = 0; i < stamps.length; i += 2) {
        if (!stamps[i] || stamps[i + 1] < stamps[i]) return
        if (first > stamps[i]) first = stamps[i]
        if (end < stamps[i + 1]) end = stamps[i + 1]
      }
      const ns = Number(end - first)
      if (Number.isSafeInteger(ns) && ns > 0)
        timer.samples.push({ gpuFrame: frame, gpuMs: ns / 1e6, gpuDisjoint: false })
    } catch {
      if (!stop) retire('readback')
    } finally {
      if (!stop) {
        if (buffer.mapState === 'mapped') buffer.unmap()
        free.push(buffer)
      }
    }
  }
  function retire(reason) {
    stop = true
    timer.reason = reason
    for (const resource of resources) resource.destroy()
    if (gl) {
      for (const { query } of pending) gl.deleteQuery(query)
      for (const query of free) gl.deleteQuery(query)
    }
    pending.length = free.length = 0
  }
  function begin(canvas) {
    if (canvas.dataset.backend !== 'webgl2') {
      return gpu(canvas)
    }
    gl = canvas.getContext('webgl2')
    ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext || !(gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT) > 0)) {
      retire('unsupported')
      return
    }
    for (let i = 0; i < 32; i++) {
      const q = gl.createQuery()
      if (!q) return retire('allocation')
      free.push(q)
    }
    timer.source = 'EXT_disjoint_timer_query_webgl2'
  }
  function poll() {
    if (gl.isContextLost()) return retire('lost')
    const item = pending[0]
    const ready = item && gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      timer.disjoint = true
      return retire('disjoint')
    }
    if (!ready) return
    pending.shift()
    free.push(item.query)
    const ns = gl.getQueryParameter(item.query, gl.QUERY_RESULT)
    if (Number.isSafeInteger(ns) && ns > 0)
      timer.samples.push({ gpuFrame: item.frame, gpuMs: ns / 1e6, gpuDisjoint: false })
  }
  w.endTiming = () => {
    if (!stop) retire('end')
    timer.samples.sort((a, b) => a.gpuFrame - b.gpuFrame)
    timer.missing = timer.attempts - timer.samples.length
    return timer
  }
  w.requestAnimationFrame = (fn) =>
    raf(function (ms) {
      const trace = w.flightTrace
      if (stop || !trace || trace.finished || trace.times.at(-1)?.ms !== ms)
        return fn.call(this, ms)
      const frame = trace.times.length - 1
      const draws = trace.submits
      let query
      try {
        if (!gl && !device) begin(w.document.getElementById('space'))
        if (!stop && gl) poll()
        passes = 0
        stamping = !stop && !!device && frame > last && free.length > 0
        if (
          !stop &&
          gl &&
          frame > last &&
          free.length &&
          gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) === null
        ) {
          query = free.pop()
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
        }
      } catch {
        retire('begin')
      }
      try {
        return fn.call(this, ms)
      } finally {
        const submitted = trace.submits > draws
        if (submitted) timer.attempts++
        if (stamping && submitted && passes > 0 && passes <= 32) {
          last = frame
          void resolvePasses(free.pop(), frame, passes)
        }
        stamping = false
        if (query) {
          try {
            if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) !== query) retire('ownership')
            else {
              gl.endQuery(ext.TIME_ELAPSED_EXT)
              if (submitted) {
                last = frame
                pending.push({ query, frame })
              } else free.push(query)
            }
          } catch {
            retire('end-error')
          }
        }
      }
    })
}

export function timingStats(timer, times) {
  const { source, samples, attempts, missing, disjoint, reason } = timer
  if (
    !Number.isSafeInteger(attempts) ||
    attempts < samples.length ||
    missing !== attempts - samples.length
  )
    throw Error('Inconsistent timer coverage')
  const ms = samples
    .map(({ gpuFrame, gpuMs, gpuDisjoint }, i) => {
      if (
        !Number.isSafeInteger(gpuFrame) ||
        !times[gpuFrame] ||
        (i && samples[i - 1].gpuFrame >= gpuFrame) ||
        gpuDisjoint !== false ||
        !(Number.isFinite(gpuMs) && gpuMs > 0)
      )
        throw Error('Invalid timer sample')
      return gpuMs
    })
    .sort((a, b) => a - b)
  const valid =
    ['EXT_disjoint_timer_query_webgl2', 'timestamp-query'].includes(source) &&
    disjoint === false &&
    reason === 'end'
  return {
    source,
    attempts,
    missing,
    disjoint,
    reason,
    count: ms.length,
    observedP95Ms: valid && ms.length ? ms[Math.ceil(ms.length * 0.95) - 1] : null,
  }
}
