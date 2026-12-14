// Run with Node in Boat. The fixture is served on loopback only.
/* global Worker, document, performance, crossOriginIsolated, AbortController, setTimeout, structuredClone */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium, webkit, firefox } from '@playwright/test'
import { createServer } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

const worker = `
import { serveJobs } from '/src/core/jobs.worker.ts'
let previous
serveJobs(({ seed, key, params, shared, domain }) => {
  if (domain !== self.name || crossOriginIsolated !== !!params[1]) throw Error('Worker context')
  if (key === 'fail') throw Error('Job failure')
  if (key === 'alias') return params
  if (key === 'detached' && previous?.byteLength !== 0) throw Error('Buffer not transferred')
  const result = shared ? new Float64Array(shared, 8) : new Float64Array(2)
  if (key === 'hold') {
    const gate = new Int32Array(shared, 8, 1)
    Atomics.store(gate, 0, 1)
    if (Atomics.wait(gate, 0, 1, 5000) === 'timed-out') throw Error('Gate timeout')
  }
  result.set([seed, params[0]])
  if (shared && key !== 'unpublished') Atomics.store(new Int32Array(shared), 0, 1)
  previous = result
  return result
})`

const server = await createServer({
  configFile: false,
  // Avoid Vite's headerless conditional responses on a second worker import.
  server: {
    host: '127.0.0.1',
    headers: { ...previewHeaders, 'Cache-Control': 'no-store' },
    hmr: false,
  },
  plugins: [
    {
      name: 'jobs-fixture',
      configureServer(vite) {
        vite.middlewares.use((request, response, next) => {
          const url = request.url
          if (!['/isolated', '/plain', '/isolated.js', '/plain.js'].includes(url)) return next()
          for (const [key, value] of Object.entries(previewHeaders)) {
            if (!url.startsWith('/plain') || !key.startsWith('Cross-Origin-'))
              response.setHeader(key, value)
          }
          if (url.endsWith('.js')) {
            response.setHeader('Content-Type', 'text/javascript')
            return response.end(worker)
          }
          response.setHeader('Content-Type', 'text/html')
          response.end(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
          <title>W1 workers</title><style>body{background:#091322;color:#edf6ff;margin:40px;font:18px system-ui}
          pre{line-height:1.8;color:#aee9da}</style><h1>Worker transport checks</h1><pre></pre>`)
        })
      },
    },
  ],
})

async function probe(label) {
  function check(condition, message) {
    if (!condition) throw new Error(message)
  }
  async function rejected(task, expected) {
    const error = await task.then(
      () => null,
      (error) => error,
    )
    check(error?.name === expected || error?.message.includes(expected), 'Expected ' + expected)
  }
  const { createJobs } = await import('/src/core/index.ts')
  const entry = crossOriginIsolated ? '/isolated.js' : '/plain.js'
  const pool = createJobs((name) => new Worker(entry, { name, type: 'module' }))
  let id = 0
  const params = new Float64Array([12.25, +crossOriginIsolated])
  const job = (key, extra) => ({
    id: ++id,
    seed: 0xffffffff,
    domain: 'terrain',
    params,
    key,
    ...extra,
  })
  async function until(ready) {
    const start = performance.now()
    while (!ready()) {
      check(performance.now() - start < 5000, 'Worker handshake timeout')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
  }
  const first = pool.submit(job('transfer'))
  const copy = pool.submit(job('detached'))
  params[0] = 8
  const [result, duplicate] = await Promise.all([first, copy])
  check(result.buffer instanceof ArrayBuffer && result[0] === 0xffffffff, 'Private buffer')
  check(result[1] === 12.25 && duplicate[1] === 12.25 && params[0] === 8, 'Snapshot')
  await rejected(pool.submit(job('alias')), 'fresh private')
  await rejected(pool.submit(job('fail')), 'Job failure')
  const t = performance.now()
  for (let n = 0; n < 100; n++) check((await pool.submit(job('transfer')))[1] === 8, 'Recovery')
  const transferMs = performance.now() - t

  const pending = []
  let blocked
  if (crossOriginIsolated) {
    const shared = new SharedArrayBuffer(24)
    const header = new Int32Array(shared)
    await rejected(pool.submit(job('unpublished', { shared })), 'published')
    const running = new AbortController()
    const queued = new AbortController()
    const active = pool.submit(job('hold', { shared }), running.signal)
    const waiting = pool.submit(job('skip'), queued.signal)
    queued.abort()
    await rejected(waiting, 'AbortError')
    // The worker has started writing. Keep it blocked through the abort.
    await until(() => Atomics.load(header, 2) === 1)
    running.abort()
    await rejected(active, 'AbortError')
    await rejected(
      pool.submit(job('race', { domain: 'stars', shared: structuredClone(shared) })),
      'busy',
    )
    check(Atomics.load(header, 0) === 0, 'Premature ready')
    await until(() => Atomics.notify(header, 2) === 1)
    await pool.submit(job('barrier'))
    check(Atomics.load(header, 0) === 1 && Atomics.load(header, 1) === 0, 'Acknowledgment')
    header.fill(0)
    params[0] = 12.25
    const view = await pool.submit(job('reuse', { shared, domain: 'stars' }))
    check(
      view.buffer === shared && view.byteOffset === 8 && Atomics.load(header, 0) === 1,
      'Publication',
    )
    check(view[0] === result[0] && view[1] === result[1], 'Deterministic result')
    blocked = new Int32Array(new SharedArrayBuffer(24))
    pending.push(rejected(pool.submit(job('hold', { shared: blocked.buffer })), 'AbortError'))
    await until(() => Atomics.load(blocked, 2) === 1)
  }

  while (pending.length < 33) pending.push(rejected(pool.submit(job('dispose')), 'AbortError'))
  await rejected(pool.submit(job('full')), 'full')
  const before = performance.now()
  pool.dispose()
  pool.dispose()
  await Promise.all(pending)
  const disposeMs = performance.now() - before
  check(disposeMs < 1000 && (!blocked || Atomics.load(blocked, 1) === 0), 'Stalled disposal')
  const stats = pool.stats()
  check(
    !stats.running && !stats.queued && stats.cancelled === (crossOriginIsolated ? 35 : 33),
    'Disposal',
  )
  document.querySelector('pre').textContent = [
    label + '  ·  100 private round trips in ' + transferMs.toFixed(1) + ' ms',
    'PASS   Input snapshot, private transfer and handler recovery',
    crossOriginIsolated
      ? 'PASS   Atomic publication, abort, alias exclusion and reuse'
      : 'PASS   Transfer without isolation',
    'PASS   Queue bound and disposal of 33 requests',
  ].join('\n')
  return { crossOriginIsolated, sab: typeof SharedArrayBuffer, stats, transferMs, disposeMs }
}

await server.listen()
try {
  for (const [name, engine] of [
    ['chromium', chromium],
    ['chrome', chromium],
    ['webkit', webkit],
    ['firefox', firefox],
  ]) {
    const browser = await engine.launch(name === 'chrome' ? { channel: name } : {})
    try {
      const page = await browser.newPage({ viewport: { width: 820, height: 330 } })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('requestfailed', (request) => errors.push(request.url()))
      for (const path of ['isolated', 'plain']) {
        const response = await page.goto(server.resolvedUrls.local[0] + path)
        for (const [key, value] of Object.entries(previewHeaders)) {
          if (path === 'isolated' || !key.startsWith('Cross-Origin-'))
            assert.equal(await response.headerValue(key), value)
        }
        const data = await page.evaluate(probe, name + ' ' + browser.version())
        assert.equal(data.crossOriginIsolated, path === 'isolated')
        assert.deepEqual(errors, [])
        await page.screenshot({ path: 'artifacts/w1/jobs/' + name + '-' + path + '.png' })
        log(name, browser.version(), path, JSON.stringify({ ...data, errors }))
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
