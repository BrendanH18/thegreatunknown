import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import {
  chromium,
  webkit,
  type APIRequestContext,
  type Browser,
  type Response,
} from '@playwright/test'
import { mimeType, readBuild } from './host-build.ts'
import { previewHeaders } from './server-policy.ts'

const release = readBuild('dist')

// The worker must actually see and update the page's shared memory.
async function roundTrip() {
  const code =
    'onmessage = ({data}) => { Atomics.add(data, 0, 1); postMessage(crossOriginIsolated) }'
  const source = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  const worker = new Worker(source)
  try {
    const shared = new Int32Array(new SharedArrayBuffer(4))
    Atomics.store(shared, 0, 41)
    const isolated = await new Promise<boolean>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Worker timeout')), 5000)
      worker.onerror = (event) => reject(new Error(event.message))
      worker.onmessage = (event) => {
        clearTimeout(timer)
        resolve(event.data)
      }
      worker.postMessage(shared)
    })
    return { page: crossOriginIsolated, worker: isolated, value: Atomics.load(shared, 0) }
  } finally {
    worker.terminate()
    URL.revokeObjectURL(source)
  }
}

function checkPolicy(headers: Record<string, string>, path: string) {
  for (const [name, expected] of Object.entries(previewHeaders)) {
    assert.equal(headers[name.toLowerCase()], expected, path + ' ' + name)
  }
  assert.equal(headers['content-type'], mimeType(path), path)
  assert.equal(
    headers['cache-control'],
    path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
    path,
  )
}

async function checkResponses(responses: Response[], url: URL, request: APIRequestContext) {
  const remaining = new Map(release)
  const transport = []
  for (const response of responses) {
    const resource = new URL(response.url())
    if (resource.protocol === 'blob:' || resource.protocol === 'data:') continue
    assert.equal(resource.origin, url.origin)
    const path = resource.pathname
    assert.equal(response.status(), 200, path)
    const key = path === '/' ? '/index.html' : path
    const bytes = release.get(key)
    assert.ok(bytes, 'Unexpected response ' + path)
    remaining.delete(key)
    assert.ok(bytes.equals(await response.body()), 'Different build at ' + path)

    const headers = response.headers()
    checkPolicy(headers, key)
    const cache = headers['cache-control'] ?? ''
    const encoding = headers['content-encoding'] ?? ''
    assert.match(encoding, /^(gzip|br|zstd)$/)
    const sizes = await response.request().sizes()
    assert.ok(sizes.responseBodySize > 0, path)
    if (bytes.length > 1024) assert.ok(sizes.responseBodySize < bytes.length, path)
    transport.push({ path, encoding, cache, decoded: bytes.length, ...sizes })
  }
  assert.ok(
    transport.some(({ path }) => path.endsWith('.js')),
    'No production module',
  )
  // Check every lazy chunk, credit and data file without inflating cold page sizes.
  const supplemental = []
  for (const [path, bytes] of remaining) {
    const response = await request.get(new URL(path, url).href, { maxRedirects: 0 })
    assert.equal(response.status(), 200, path)
    checkPolicy(response.headers(), path)
    assert.ok(bytes.equals(await response.body()), 'Different release file at ' + path)
    supplemental.push({ path, decoded: bytes.length })
    await response.dispose()
  }
  return { transport, supplemental }
}

async function probe(browser: Browser, name: string, backend: string, url: URL, fixture: boolean) {
  const output =
    'artifacts/w10/flight-host/' +
    (fixture ? 'tls' : url.protocol === 'https:' ? 'hosted' : 'loopback')
  await mkdir(output, { recursive: true })
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: fixture,
  })
  const errors: string[] = []
  const responses: Response[] = []
  page.on('response', (response) => responses.push(response))
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('requestfailed', (request) => errors.push('Failed ' + request.url()))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) =>
      console.error('CSP violation', event.violatedDirective),
    )
    new MutationObserver(() => {
      if (document.querySelector('#status')?.textContent?.startsWith('Empty scene')) {
        performance.mark('scene-ready')
      }
    }).observe(document, { childList: true, subtree: true })
  })
  const documentResponse = await page.goto(url.href)
  assert.equal(page.url(), url.href)
  assert.equal(documentResponse?.status(), 200)
  await page.waitForFunction(
    () => !document.querySelector('#status')?.textContent?.startsWith('Loading'),
    undefined,
    { timeout: 15000 },
  )
  const status = page.locator('#status')
  assert.equal(await status.innerText(), 'Empty scene · ' + backend)
  assert.ok(await status.isVisible())
  const canvas = page.locator('canvas#space')
  assert.ok(await canvas.isVisible())
  const graphics = await canvas.evaluate((element: HTMLCanvasElement, expected) => {
    const { width, height } = element
    if (expected === 'WebGPU') {
      const gpu = element.getContext('webgpu')
      if (!gpu || !('getConfiguration' in gpu)) throw new Error('Missing WebGPU context')
      const config = gpu.getConfiguration()
      return { width, height, context: config?.device.adapterInfo.architecture }
    }
    const gl = element.getContext('webgl2')
    return { width, height, context: gl && !gl.isContextLost() ? 'webgl2' : null }
  }, backend)
  assert.deepEqual(graphics, {
    width: 1280,
    height: 720,
    context: backend === 'WebGPU' ? 'swiftshader' : 'webgl2',
  })
  const isolation = await page.evaluate(roundTrip)
  assert.deepEqual(isolation, { page: true, worker: true, value: 42 })

  const png = await page.screenshot({ path: output + '/' + name + '.png' })
  // W2's M0 ACES clear colour in the composited frame, away from the HUD.
  const result = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const pixels = [0.1, 0.5, 0.9].map((x) => {
      ctx.drawImage(image, -Math.floor(image.width * x), 10 - image.height)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    })
    const timing = performance
      .getEntries()
      .filter(
        (entry): entry is PerformanceResourceTiming =>
          ['navigation', 'resource'].includes(entry.entryType) &&
          entry.name.startsWith(location.origin + '/'),
      )
      .map(
        ({ name, nextHopProtocol, duration, transferSize, encodedBodySize, decodedBodySize }) => ({
          path: new URL(name).pathname,
          nextHopProtocol,
          duration,
          transferSize,
          encodedBodySize,
          decodedBodySize,
        }),
      )
    return { readyMs: performance.getEntriesByName('scene-ready')[0]?.startTime, timing, pixels }
  }, png.toString('base64'))
  assert.ok(result.readyMs && result.readyMs > 0)
  for (const pixel of result.pixels) {
    assert.ok(
      pixel.every((v, i) => Math.abs(v - [2, 18, 50, 255][i]!) <= 1),
      'Wrong M0 pixel ' + pixel,
    )
  }
  const { transport, supplemental } = await checkResponses(responses, url, page.request)
  const tls = (await documentResponse?.securityDetails())?.protocol ?? null
  if (url.protocol === 'https:') assert.ok(tls, 'No TLS protocol reported')
  assert.equal(await status.innerText(), 'Empty scene · ' + backend)
  assert.deepEqual(errors, [])
  const evidence = {
    url: url.href,
    name,
    version: browser.version(),
    backend,
    graphics,
    tls,
    isolation,
    coldBodyBytes: transport.reduce((sum, item) => sum + item.responseBodySize, 0),
    transport,
    supplemental,
    ...result,
  }
  await writeFile(output + '/' + name + '.json', JSON.stringify(evidence, null, 2) + '\n')
  console.log(JSON.stringify(evidence))
}

export async function checkHost(url: URL, fixture = false) {
  assert.ok(url.href === url.origin + '/', 'Supply a bare origin without credentials or query')
  assert.ok(
    url.protocol === 'https:' || url.origin === 'http://127.0.0.1:4173',
    'Remote probes require HTTPS',
  )
  // Only the loopback TLS fixture has an ephemeral self-signed certificate.
  if (fixture) assert.ok(url.protocol === 'https:' && url.hostname === '127.0.0.1')
  const args = [
    '--enable-unsafe-webgpu',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
  ]
  for (const [name, engine, options, backend] of [
    ['chromium', chromium, { args }, 'WebGPU'],
    ['chrome', chromium, { channel: 'chrome' }, 'WebGL2'],
    ['webkit', webkit, {}, 'WebGL2'],
  ] as const) {
    const browser = await engine.launch(options)
    try {
      await probe(browser, name, backend, new URL('?graphics', url), fixture)
    } finally {
      await browser.close()
    }
  }
}

if (import.meta.main) await checkHost(new URL(process.argv[2] ?? 'http://127.0.0.1:4173/'))
