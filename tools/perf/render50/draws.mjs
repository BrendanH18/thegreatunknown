/* global document, window */
// Run after pnpm run build. Time GPU commands in ordinary flight. The
// forced readback fences frames, so use a separate run to measure FPS.
import { log } from 'node:console'
import { env } from 'node:process'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

function instrument({ warm, samples }) {
  const gl = (document.getElementById('space') ?? document.querySelector('canvas')).getContext(
    'webgl2',
  )
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!ext) throw Error('WebGL2 timer unavailable')
  const pixel = new Uint8Array(4)
  const queries = []
  const sources = new Map()
  let frame = -warm
  let current = gl.getParameter(gl.CURRENT_PROGRAM)
  const use = gl.useProgram.bind(gl)
  gl.useProgram = (program) => {
    current = program
    use(program)
  }
  for (const method of [
    'drawArrays',
    'drawElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
    'blitFramebuffer',
  ]) {
    const draw = gl[method].bind(gl)
    gl[method] = (...args) => {
      if (frame >= samples) return draw(...args)
      if (frame < 0) draw(...args)
      else {
        // Map promotion can retire an earlier program before readback.
        if (method !== 'blitFramebuffer' && !sources.has(current)) {
          const shaders = gl.getAttachedShaders(current)
          sources.set(current, shaders.map((s) => gl.getShaderSource(s)).join('\n'))
        }
        const query = gl.createQuery()
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
        draw(...args)
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        const count = method.startsWith('drawElements') ? args[1] : args[2]
        const vertices = count * (method.endsWith('Instanced') ? args.at(-1) : 1)
        if (method === 'blitFramebuffer') queries.push({ query, frame, vertices: 0 })
        else queries.push({ query, frame, vertices, program: current })
      }
      // The presentation pass draws a single triangle to the canvas.
      if (method !== 'drawArrays' || args[2] !== 3 || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING))
        return
      if (++frame >= 0) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    }
  }
  window.readProfile = () => {
    if (gl.isContextLost() || gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('GPU disjoint')
    if (frame < samples) return
    if (!queries.every(({ query }) => gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)))
      return
    const programs = new Map()
    for (const { query, frame, vertices, program } of queries) {
      if (!programs.has(program)) {
        const source = sources.get(program) ?? ''
        let label = 'program ' + programs.size
        if (!program) label = 'resolve'
        else if (source.includes('uniform sampler3D')) label = 'Milky Way'
        else if (
          source.includes('starRay') ||
          (source.includes('gl_VertexID') && source.includes('4096'))
        )
          label = 'stars'
        else if (
          source.includes('orbitP') ||
          (source.includes('gl_VertexID') && source.includes('149597870700'))
        )
          label = 'belt'
        else if (vertices === 3) label = 'presentation'
        const frames = Array.from({ length: samples }, () => ({ ms: 0, vertices: 0, calls: 0 }))
        programs.set(program, { label, shaderBytes: source.length, frames })
      }
      const total = programs.get(program).frames[frame]
      total.ms += gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
      total.vertices += vertices
      total.calls++
      gl.deleteQuery(query)
    }
    if (gl.getError() !== gl.NO_ERROR) throw Error('GL error during profiling')
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      programs: [...programs.values()],
    }
  }
}

const viewport = { width: Number(env.WIDTH ?? 960), height: Number(env.HEIGHT ?? 600) }
const view = env.VIEW
if (view && !['belt', 'inside', 'dawn'].includes(view)) throw Error('Expected belt, inside or dawn')
const config = { warm: Number(env.WARM ?? (view ? 6 : 72)), samples: Number(env.SAMPLES ?? 15) }
for (const value of [...Object.values(viewport), ...Object.values(config)])
  if (!Number.isSafeInteger(value) || value < 1) throw RangeError('Expected positive integers')
const input = 'tools/sky/index.html'
const options = view
  ? {
      configFile: false,
      logLevel: 'error',
      build: { outDir: 'artifacts/perf/scene', rolldownOptions: { input } },
    }
  : { build: { outDir: env.DIST ?? 'dist' } }
if (view) await build(options)
const server = await preview({ ...options, preview: { host: '127.0.0.1' } })
let browser
try {
  browser = await chromium.launch({
    args: [
      '--disable-webgpu',
      '--disable-blink-features=WebGPU',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
    ],
  })
  const page = await browser.newPage({ viewport })
  await page.goto(server.resolvedUrls.local[0] + (view ? input + '?gl' : 'play?mode=sol'))
  if (view) await page.waitForFunction(() => window.fixture?.world.stats().status === 'ready')
  else await page.waitForFunction(() => document.body.dataset.flight === 'active')
  const cockpit = !view && env.COCKPIT === '1'
  if (cockpit) {
    await page.keyboard.press('v')
    await page.waitForFunction(
      () => document.querySelector('.cycleView span')?.textContent === 'cockpit',
    )
  }
  await page.evaluate(instrument, config)
  if (view)
    await page.evaluate(
      async ({ view, warm, samples }) => {
        for (let i = 0; i < warm + samples; i++) {
          await new Promise((resolve) => window.requestAnimationFrame(resolve))
          window.fixture.flight(view)
        }
      },
      { view, ...config },
    )
  const handle = await page.waitForFunction(() => window.readProfile(), null, {
    polling: 100,
    timeout: 180000,
  })
  const result = await handle.jsonValue()
  for (const program of result.programs) {
    const values = program.frames.map((f) => f.ms).sort((a, b) => a - b)
    const mid = values.length / 2
    program.medianMs = (values[Math.floor(mid)] + values[Math.ceil(mid) - 1]) / 2
    program.p95Ms = values[Math.ceil(0.95 * values.length) - 1]
  }
  result.programs.sort((a, b) => b.medianMs - a.medianMs)
  log(
    JSON.stringify({
      view: view ?? (cockpit ? 'cockpit' : 'flight'),
      ...config,
      version: browser.version(),
      ...result,
    }),
  )
} finally {
  await browser?.close()
  await server.close()
}
