import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { setTimeout, clearTimeout } from 'node:timers'
import { hardware } from './trace.mjs'
import { adapterVendor, supported, identity } from './proof.mjs'

export const origin = 'http://127.0.0.1:4173'
export const headers = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob:",
}

export function options(choice, env) {
  const software = choice.startsWith('swiftshader')
  const gl = choice.endsWith('-gl')
  return {
    executablePath: resolve('chrome/chrome'),
    env,
    timeout: 3500,
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-gpu'],
    args: [
      ...(gl
        ? ['--disable-webgpu', '--disable-blink-features=WebGPU']
        : ['--enable-unsafe-webgpu']),
      ...(!gl || !software ? ['--enable-features=Vulkan'] : []),
      '--disable-background-networking',
      '--disable-component-update',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      ...(software
        ? [
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            ...(!gl ? ['--use-vulkan=swiftshader'] : []),
          ]
        : ['--enable-gpu', '--use-angle=vulkan', '--disable-software-rasterizer']),
      ...(choice.startsWith('surfaceless') ? ['--disable-vulkan-surface'] : []),
    ],
  }
}

const software = /swiftshader|software|llvmpipe|lavapipe|softpipe|swrast|warp/i
export function adapterInfo(a) {
  return {
    vendor: adapterVendor(a),
    architecture: software.test(a.description + ' ' + a.architecture) ? 'software' : 'unknown',
    isFallbackAdapter: typeof a.isFallbackAdapter === 'boolean' ? a.isFallbackAdapter : null,
  }
}

export async function graphics(browser) {
  const cdp = await browser.newBrowserCDPSession()
  const { gpu } = await cdp.send('SystemInfo.getInfo').finally(() => cdp.detach?.())
  const status = gpu.featureStatus?.webgpu
  const gl = gpu.auxAttributes?.glRenderer ?? ''
  const feature = (value) => (value === 'enabled' ? 'enabled' : 'unverified')
  return {
    stack: identity(gpu.auxAttributes?.glVendor, gl),
    webgl: feature(gpu.featureStatus?.webgl),
    webgl2: gpu.featureStatus?.webgl2 === undefined ? null : feature(gpu.featureStatus.webgl2),
    devices: gpu.devices.slice(0, 8).map(({ vendorId, deviceId }) => ({
      vendorId: Number.isInteger(vendorId) ? vendorId : null,
      deviceId: Number.isInteger(deviceId) ? deviceId : null,
    })),
    webgpu: /^(enabled|disabled|unavailable)(_(on|off|software|force|readback))*$/.test(status)
      ? status
      : 'unknown',
    gl: !gl ? 'none' : software.test(gl) ? 'software' : /nvidia/i.test(gl) ? 'nvidia' : 'other',
  }
}

export function corroborated(info) {
  return (
    info.devices.length === 1 &&
    info.devices[0].vendorId === 0x10de &&
    info.devices[0].deviceId > 0 &&
    info.gl === 'nvidia' &&
    info.stack.vendor === 'nvidia' &&
    info.stack.renderer === 'nvidia' &&
    /^enabled/.test(info.webgpu) &&
    !/software|off/.test(info.webgpu)
  )
}

// Two adjacent surfaces of the requested backend. Test the compositor screenshot, not a
// texture readback, so a submitted but invisible surface cannot qualify.
async function draw(gl) {
  const w = globalThis
  if (!w.crossOriginIsolated || !w.isSecureContext) return { failure: 'isolation' }
  if (gl) {
    for (const [i, canvas] of [...w.document.querySelectorAll('canvas')].entries()) {
      const ctx = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      if (!ctx) return { failure: 'no-gl' }
      ctx.clearColor(i, 0, 1 - i, 1)
      ctx.clear(ctx.COLOR_BUFFER_BIT)
    }
    await new Promise((done) => w.requestAnimationFrame(() => w.requestAnimationFrame(done)))
    return {}
  }
  if (!w.navigator.gpu) return { failure: 'webgpu-unavailable' }
  const adapter = await w.navigator.gpu.requestAdapter()
  if (!adapter) return { failure: 'no-adapter' }
  const { vendor, architecture, description, isFallbackAdapter } = adapter.info
  const info = { vendor, architecture, description, isFallbackAdapter }
  let device
  try {
    device = await adapter.requestDevice()
    for (const [i, canvas] of [...w.document.querySelectorAll('canvas')].entries()) {
      const ctx = canvas.getContext('webgpu')
      ctx.configure({ device, format: w.navigator.gpu.getPreferredCanvasFormat() })
      const commands = device.createCommandEncoder()
      commands
        .beginRenderPass({
          colorAttachments: [
            {
              view: ctx.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [i, 0, 1 - i, 1],
            },
          ],
        })
        .end()
      device.queue.submit([commands.finish()])
    }
    await device.queue.onSubmittedWorkDone()
    await new Promise((done) => w.requestAnimationFrame(() => w.requestAnimationFrame(done)))
    return { info }
  } catch {
    return { info, failure: device ? 'submit' : 'device' }
  }
}

async function visible(encoded) {
  const w = globalThis
  const bmp = await w.createImageBitmap(
    new w.Blob([Uint8Array.from(w.atob(encoded), (c) => c.charCodeAt(0))]),
  )
  const ctx = new w.OffscreenCanvas(128, 64).getContext('2d')
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  const [r, g, b] = ctx.getImageData(32, 32, 1, 1).data
  const [r2, g2, b2] = ctx.getImageData(96, 32, 1, 1).data
  return r < 20 && g < 20 && b > 230 && r2 > 230 && g2 < 20 && b2 < 20
}

async function attempt(chromium, choice, env) {
  const report = { choice }
  const start = performance.now()
  let browser,
    timer,
    stage = 'launch'
  async function run() {
    browser = await chromium.launch(options(choice, env))
    stage = 'context'
    const session = await browser.newContext({
      viewport: { width: 128, height: 64 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    })
    await session.route('**/*', (route) =>
      route.request().url() === origin + '/'
        ? route.fulfill({
            headers,
            contentType: 'text/html',
            body: '<!doctype html><body style="margin:0;display:flex"><canvas width="64" height="64"></canvas><canvas width="64" height="64"></canvas>',
          })
        : route.abort(),
    )
    const page = await session.newPage()
    await page.goto(origin)
    stage = 'device-probe'
    // Keep CDP evidence even if requestAdapter stalls.
    report.graphics = await graphics(browser)
    const gl = choice.endsWith('-gl')
    const result = await page.evaluate(draw, gl)
    if (result.info) report.adapter = adapterInfo(result.info)
    report.graphics = await graphics(browser)
    if (result.failure) return result.failure
    stage = 'pixels'
    report.visible = await page.evaluate(visible, (await page.screenshot()).toString('base64'))
    if (!report.visible) return 'blank-scene'
    if (gl) return supported(report.graphics) ? null : 'gl-rejected'
    if (choice === 'swiftshader') return hardware([report.adapter]) ? 'unexpected-hardware' : null
    if (!hardware([report.adapter])) return 'adapter-rejected'
    return corroborated(report.graphics) ? null : 'cdp-rejected'
  }
  try {
    report.failure = await Promise.race([
      run(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve('timeout'), 6500)
      }),
    ])
  } catch {
    // Only the fixed stage is exported, never browser errors or launch commands.
    report.failure = stage
  } finally {
    clearTimeout(timer)
    if (browser) {
      const closed = await Promise.race([
        browser.close().then(
          () => true,
          () => false,
        ),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(false), 1200)
        }),
      ])
      clearTimeout(timer)
      if (!closed) report.failure = 'close'
    }
  }
  return { ...report, elapsedMs: Math.round(performance.now() - start) }
}

export async function select(chromium, mode, variables, attempts) {
  if (mode === 'rehearse-gl' || mode === 'reject-gl') return 'swiftshader-gl'
  if (mode !== 'rehearse') {
    for (const choice of ['angle', 'surfaceless', 'angle-gl', 'surfaceless-gl']) {
      const report = await attempt(chromium, choice, variables)
      attempts.push(report)
      if (report.failure === 'close') return null
      if (!report.failure) return mode === 'hardware' ? choice : null
    }
  }
  if (mode === 'hardware') return null
  const report = await attempt(chromium, 'swiftshader', variables)
  attempts.push(report)
  return report.failure ? null : 'swiftshader'
}
