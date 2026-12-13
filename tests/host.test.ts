import { once } from 'node:events'
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request, type IncomingHttpHeaders, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { readBuild } from '../tools/host-build.ts'
import { createHost } from '../tools/host.ts'

const entry = '/assets/index-AbCd_0-1.js'
const render = '/assets/render-1234ABcd.js'
const html = '<script type="module" src="' + entry + '"></script>'
const bundle = 'export default 0;'.repeat(200)
const licenses = ['/licenses/three.txt', '/licenses/rapier.txt']
let root: string
let server: Server

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tgu-host-'))
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'index.html'), html)
  writeFileSync(join(root, entry), 'import(".' + render + '")')
  writeFileSync(join(root, render), bundle)
  writeFileSync(join(root, 'horizon.svg'), '<svg/>')
  mkdirSync(join(root, 'licenses'))
  for (const path of licenses) writeFileSync(join(root, path), 'Copyright © ' + path)
})

afterEach(async () => {
  if (server?.listening) await server[Symbol.asyncDispose]()
  rmSync(root, { recursive: true, force: true })
})

test('rejects links before staging, including hard links to files outside the build', () => {
  const alias = root + '-link'
  try {
    symlinkSync(root, alias)
    expect(() => readBuild(alias)).toThrow('static build directory')
    rmSync(alias)
    linkSync(join(root, render), alias)
    expect(() => createHost(root)).toThrow('Non-static')
    rmSync(alias)
    rmSync(join(root, render))
    symlinkSync(join(root, entry), join(root, render))
    expect(() => createHost(root)).toThrow('Non-static')
  } finally {
    rmSync(alias, { force: true })
  }
})

test.each(['.env', 'main.ts', 'assets/mod.js', 'assets/render-00000000.js', 'assets/foo.js.map'])(
  'rejects unexpected file %s at boot',
  (path) => {
    writeFileSync(join(root, path), 'private')
    expect(() => createHost(root)).toThrow('Unexpected')
  },
)

test('rejects inconsistent releases', () => {
  writeFileSync(join(root, entry), 'import("./render-different.js")')
  expect(() => createHost(root)).toThrow('Mismatched')
})

test('requires complete M0 notices and serves UTF-8 without immutable caching', async () => {
  const send = await start()
  for (const path of licenses) {
    const res = await send(path)
    expect(res.status).toBe(200)
    expect(res.body.toString()).toBe('Copyright © ' + path)
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(res.headers['cache-control']).toBe('no-store')
  }
  const icon = await send('/horizon.svg')
  expect(icon.headers['content-type']).toBe('image/svg+xml')
  expect(icon.headers['cache-control']).toBe('no-store')
  writeFileSync(join(root, 'licenses', 'extra.txt'), 'private')
  expect(() => readBuild(root)).toThrow('Unexpected license layout')
  expect((await send('/licenses/extra.txt')).status).toBe(404)
  rmSync(join(root, 'licenses', 'extra.txt'))
  rmSync(join(root, 'licenses', 'three.txt'))
  expect(() => readBuild(root)).toThrow('Unexpected license layout')
})

async function start() {
  server = createHost(root).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No bound address')
  const port = address.port
  return (path: string, method = 'GET', host = 'localhost:4173', accept = 'identity') =>
    new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>(
      (resolve, reject) => {
        const headers = { host, 'accept-encoding': accept }
        const req = request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
          const chunks: Buffer[] = []
          res.on('data', (chunk: Buffer) => chunks.push(chunk))
          res.on('error', reject)
          res.on('end', () =>
            resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) }),
          )
        })
        req.on('error', reject)
        req.end()
      },
    )
}

test('only serves exact build paths on approved hosts and methods', async () => {
  const send = await start()
  for (const path of [
    '/assets/',
    '/.env',
    '/.git/HEAD',
    '/src/main.ts',
    '/@fs/etc/passwd',
    '/assets/../index.html',
    '/%2e%2e/index.html',
    '//index.html',
    '/index.html%00',
    '/index.html/',
    '/Index.html',
    '/%zz',
    '/assets\\index.js',
    'http://localhost:4173/index.html',
  ]) {
    const res = await send(path)
    expect(res.status, path).toBe(404)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.body.length).toBe(0)
  }
  for (const host of ['evil.test', 'on.boat.dev', 'x.on.boat.dev.evil.test', 'localhost:123']) {
    expect((await send('/', 'GET', host)).status).toBe(403)
  }
  for (const method of ['OPTIONS', 'POST', 'PUT', 'DELETE']) {
    const res = await send('/', method)
    expect(res.status).toBe(405)
    expect(res.headers.allow).toBe('GET, HEAD')
  }
})

test('isolates responses, negotiates gzip and never caches HTML or reopens disk', async () => {
  const send = await start()
  rmSync(root, { recursive: true })
  for (const path of ['/?selftest', '/index.html', entry, render, '/missing']) {
    const res = await send(path, 'GET', 'box-4173.on.boat.dev', 'br, gzip')
    expect(res.headers).toMatchObject({
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-embedder-policy': 'require-corp',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    })
    const csp = res.headers['content-security-policy']
    expect(csp).toContain("form-action 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain("'unsafe-eval'")
    if (path === '/missing') {
      expect(res.status).toBe(404)
      continue
    }
    expect(res.status).toBe(200)
    const js = path.startsWith('/assets/')
    expect(res.headers['cache-control']).toBe(
      js ? 'public, max-age=31536000, immutable' : 'no-store',
    )
    expect(res.headers['content-type']).toContain(js ? 'text/javascript' : 'text/html')
    expect(res.headers['content-encoding']).toBe('gzip')
    expect(res.headers.vary).toBe('Accept-Encoding')
    const body = gunzipSync(res.body)
    expect(body).toEqual((await send(path)).body)
    if (!js) expect(body.toString()).toBe(html)
    if (path === render) expect(res.body.length).toBeLessThan(bundle.length)
    const head = await send(path, 'HEAD', '127.0.0.1:4173', 'gzip')
    expect(head.status).toBe(200)
    expect(head.headers['content-length']).toBe(String(res.body.length))
    expect(head.body.length).toBe(0)
  }
  const plain = await send(render, 'GET', 'localhost', 'gzip;q=0, *;q=1')
  expect(plain.headers['content-encoding']).toBeUndefined()
  expect(plain.body.toString()).toBe(bundle)
  expect((await send('/', 'GET', 'localhost', 'identity;q=0, gzip;q=0')).status).toBe(406)
})
