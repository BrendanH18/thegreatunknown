import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { request, type IncomingHttpHeaders, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { build, type InlineConfig } from 'vite'
import { inventory, inventoryPath, publicFiles, readBuild } from '../tools/host-build.ts'
import { releaseManifest } from '../tools/host-manifest.ts'
import { createHost, type Deployment } from '../tools/host.ts'
import { accountHeaders, deployment } from '../tools/cloud/server.ts'
import { previewHeaders } from '../tools/server-policy.ts'

const tables = ['/catalogue/hyg-4.4.bin', '/catalogue/bright-4.4.bin', '/lens.bin', '/v1.r32f']
const entry = '/assets/index-AbCd_0-1.js'
const render = '/assets/render-1234ABcd.js'
const html = '<head><script type="module" src="' + entry + '"></script></head>'
const bundle = 'export default 0;'.repeat(200)
const licenses = [
  '/licenses/three.txt',
  '/licenses/rapier.txt',
  '/licenses/sentry.txt',
  '/worlds/earth/CREDITS.md',
  '/catalogue/LICENSE.txt',
  '/catalogue/README.md',
]
let root: string
let server: Server

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'tgu-host-')), 'dist')
  const files = new Map([
    ['/index.html', Buffer.from(html)],
    ['/v1.r32f', Buffer.from('deflection table')],
    [entry, Buffer.from('import("./render-1234ABcd.js")')],
    [render, Buffer.from(bundle)],
  ])
  for (const path of publicFiles.keys()) files.set(path, Buffer.from('Copyright © ' + path))
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  mkdirSync(dirname(inventoryPath(root)), { recursive: true })
  writeFileSync(inventoryPath(root), inventory(files))
})

afterEach(async () => {
  if (server?.listening) await server[Symbol.asyncDispose]()
  rmSync(dirname(root), { recursive: true, force: true })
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

test.each([
  '.env',
  'main.ts',
  'assets/mod.js',
  'assets/.hidden-12345678.js',
  'assets/foo.js.map',
  'private.txt',
  'private.xml',
  'private.webmanifest',
  'icon-256.png',
  'catalogue/extra.bin',
  'worlds/earth/extra.webp',
])('rejects unexpected file %s at boot', (path) => {
  writeFileSync(join(root, path), 'private')
  expect(() => createHost(root)).toThrow('Unexpected')
})

test.each([
  entry,
  render,
  '/assets/render-00000000.js',
  '/assets/stale.worker-00000000.js',
  '/index.html',
  '/robots.txt',
  '/sitemap.xml',
  '/catalogue/hyg-4.4.bin',
  '/catalogue/bright-4.4.bin',
])('rejects stale or changed bytes at %s', (path) => {
  writeFileSync(join(root, path), 'import("./render-different.js")')
  expect(() => createHost(root)).toThrow('Mismatched')
})

test('requires complete notices and serves UTF-8 without immutable caching', async () => {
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
  expect(icon.headers['cache-control']).toBe('public, max-age=86400')
  writeFileSync(join(root, 'licenses', 'extra.txt'), 'private')
  expect(() => readBuild(root)).toThrow('Unexpected')
  expect((await send('/licenses/extra.txt')).status).toBe(404)
  rmSync(join(root, 'licenses', 'extra.txt'))
  rmSync(join(root, 'licenses', 'three.txt'))
  expect(() => readBuild(root)).toThrow('Missing')
})

test('serves real split modules, shared code, CSS, a worker and binary assets', async () => {
  const project = dirname(root)
  for (const [file, source] of Object.entries({
    'index.html': '<script type="module" src="/main.ts"></script>',
    'main.ts':
      'import "./main.css"; import("./game.ts"); import("./selftest.ts"); new Worker(new URL("./stars.worker.ts", import.meta.url), {type:"module"})',
    'main.css': 'body {color: red}',
    'game.ts': 'import "./shared.ts"; import "./game.css"; console.log(1)',
    'game.css': 'body {color: blue}',
    'selftest.ts': 'import "./shared.ts"; console.log(2)',
    'shared.ts': 'console.log(3)',
    'stars.worker.ts':
      'self.onmessage = () => import("./decode.ts").then(m=>postMessage(m.answer))',
    'decode.ts': 'export const answer = 42',
  }))
    writeFileSync(join(project, file), source)
  const config: InlineConfig = {
    root: project,
    publicDir: resolve('public'),
    configFile: false,
    logLevel: 'silent',
    plugins: [releaseManifest],
    worker: { format: 'es' },
  }
  await build(config)
  const files = readBuild(root)
  const assets = [...files.keys()].filter((path) => path.startsWith('/assets/'))
  for (const prefix of ['index', 'game', 'shared', 'selftest', 'stars.worker', 'decode']) {
    expect(
      assets.some((path) => path.startsWith('/assets/' + prefix + '-') && path.endsWith('.js')),
    ).toBe(true)
  }
  expect(assets.filter((path) => path.endsWith('.css'))).toHaveLength(2)
  const send = await start()
  for (const [path, bytes] of files) {
    const res = await send(path)
    expect(res.status).toBe(200)
    expect(res.body.equals(bytes)).toBe(true)
    if (path.endsWith('.css')) expect(res.headers['content-type']).toBe('text/css; charset=utf-8')
    if (path.endsWith('.bin')) expect(res.headers['content-type']).toBe('application/octet-stream')
    if (path.endsWith('.webp')) expect(res.headers['content-type']).toBe('image/webp')
    if (path.endsWith('.png')) expect(res.headers['content-type']).toBe('image/png')
    if (path === '/manifest.webmanifest')
      expect(res.headers['content-type']).toBe('application/manifest+json')
  }
  const dependency = assets.find((path) => path.includes('/decode-'))!
  rmSync(join(root, dependency))
  expect(() => readBuild(root)).toThrow('Mismatched')
  expect((await send(dependency)).body.equals(files.get(dependency)!)).toBe(true)
  await expect(
    build({
      ...config,
      plugins: [
        releaseManifest,
        {
          name: 'orphan',
          generateBundle() {
            this.emitFile({
              type: 'asset',
              fileName: 'assets/orphan-12345678.js',
              source: 'private',
            })
          },
        },
      ],
    }),
  ).rejects.toThrow('Unreachable output')
})

async function start(deployment?: Deployment) {
  server = createHost(root, deployment).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No bound address')
  const port = address.port
  return (
    path: string,
    method = 'GET',
    host = 'localhost:4173',
    accept = 'identity',
    condition?: string,
  ) =>
    new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>(
      (resolve, reject) => {
        const headers: IncomingHttpHeaders = { host, 'accept-encoding': accept }
        if (condition !== undefined) headers['if-none-match'] = condition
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

const ingest = 'https://o42.ingest.de.sentry.io'
const dsn = 'https://' + 'a'.repeat(32) + '@o42.ingest.de.sentry.io/123'

test.each(['', 'https://private:password@o42.ingest.de.sentry.io/123'])(
  'an unset or invalid DSN keeps the original game policy',
  async (value) => {
    const { config } = deployment(value ? { SENTRY_DSN: value } : {})
    const send = await start(config)
    const page = await send('/play')
    expect(page.body.toString()).toBe(html)
    expect(page.headers['content-security-policy']).toBe(previewHeaders['Content-Security-Policy'])
    expect(config.reporting).toBeUndefined()
  },
)

test('guest reporting only opens the configured project origin on play', async () => {
  const host = 'thegreatunknown.space'
  const { config } = deployment({ SENTRY_DSN: dsn, RAILWAY_PUBLIC_DOMAIN: host })
  const send = await start(config)
  const page = await send('/play', 'GET', host)
  expect(page.body.toString()).toContain('<meta name="flight-errors" content="' + dsn + '">')
  expect(page.headers['content-security-policy']).toBe(
    previewHeaders['Content-Security-Policy'] + "; connect-src 'self' " + ingest,
  )
  const transfer = await send('/play', 'GET', 'thegreatunknown.up.railway.app')
  expect(transfer.body.toString()).toBe(html)
  expect(transfer.headers['content-security-policy']).toBe(
    previewHeaders['Content-Security-Policy'],
  )
})

test('only play gets the extra connect destination, never the account page, tests or transfer site', async () => {
  const host = 'game.example'
  const issuer = 'https://clerk.example'
  const key = 'pk_test_' + btoa('clerk.example$')
  const { config } = deployment({
    RAILWAY_PUBLIC_DOMAIN: host,
    TGU_LEGACY_HOST: 'legacy.example',
    SENTRY_DSN: dsn,
    SENTRY_AUTH_TOKEN: 'private-token',
  })
  const original = accountHeaders(issuer, false, 'Chrome/140')
  const interactive = accountHeaders(issuer, true, 'Chrome/140')
  const send = await start({
    ...config,
    cloud: {
      host,
      key,
      headers: (account) => (account ? interactive : original),
      api: (_req, res) => res.end(),
    },
  })
  const expected = original['Content-Security-Policy'].replace(
    "connect-src 'self'",
    "connect-src 'self' " + ingest,
  )
  const play = await send('/play?seed=12&body=moon', 'GET', host)
  expect(play.status).toBe(200)
  expect(play.body.toString()).toContain('<meta name="flight-errors" content="' + dsn + '">')
  expect(play.body.toString()).toContain('<meta name="flight-account" content="' + key + '">')
  expect(play.body.toString()).not.toContain('private-token')
  expect(play.headers['content-security-policy']).toBe(expected)
  expect(play.headers['cross-origin-opener-policy']).toBe('same-origin')
  expect(play.headers['cross-origin-embedder-policy']).toBe('require-corp')
  expect(play.headers['cache-control']).toBe('no-store')
  const head = await send('/play', 'HEAD', host)
  expect(head.body.byteLength).toBe(0)
  expect(head.headers['content-length']).toBe(String(play.body.byteLength))
  expect(head.headers['content-security-policy']).toBe(expected)
  expect(original['Cross-Origin-Embedder-Policy']).toBe('credentialless')
  for (const path of [
    '/',
    '/index.html',
    '/account',
    '/privacy.html',
    '/health',
    '/play?self%74est',
    '/play?graphics',
    '/play?sound=check',
    '/?selftest',
    entry,
    '/licenses/sentry.txt',
    '/missing',
  ]) {
    const response = await send(path, 'GET', host)
    expect(response.headers['content-security-policy'], path).not.toContain('sentry.io')
    expect(response.body.toString(), path).not.toContain('flight-errors')
    if (path === '/account')
      expect(response.headers['content-security-policy']).toBe(
        interactive['Content-Security-Policy'],
      )
  }
  expect((await send('/play', 'GET', 'legacy.example')).body.toString()).toBe(html)
})

test('only the configured homepage exposes sign-in and registration before scripts run', async () => {
  const host = 'game.example'
  const guest = 'guest.example'
  const files = readBuild(root)
  const home = readFileSync('public/about.html')
  files.set('/about.html', home)
  writeFileSync(join(root, 'about.html'), home)
  writeFileSync(inventoryPath(root), inventory(files))
  const send = await start({
    hosts: [host, guest],
    cloud: {
      host,
      key: 'pk_test_' + btoa('clerk.example$'),
      headers: (interactive) => accountHeaders('https://clerk.example', interactive),
      api: (_req, res) => res.end(),
    },
  })
  const enabled = (await send('/', 'GET', host)).body.toString()
  expect(enabled).toContain('data-account href="/account">Sign in</a>')
  expect(enabled.match(/data-account href="\/account\?signup">Get started/g)).toHaveLength(2)
  expect(enabled.match(/href="\/play\?intro=1">Play as guest/g)).toHaveLength(2)
  expect(enabled).toContain('/home-session.js')
  expect(enabled).toContain('class="hero-note" data-cloud>Cloud saves')
  const local = (await send('/', 'GET', guest)).body.toString()
  expect(local).toContain('<script defer src="/home-session.js"></script>')
  expect(local).not.toContain('data-selection=')
  expect(local).toContain('class="hero-note" data-cloud hidden>')
  expect((await send('/about.html', 'GET', guest)).body).toEqual(home)
  expect(home.toString().match(/data-account hidden/g)).toHaveLength(3)
  expect(home.toString().match(/href="\/play\?intro=1">Play now/g)).toHaveLength(2)
  const signup = await send('/account?signup', 'GET', host)
  const signin = await send('/account', 'GET', host)
  expect(signup.status).toBe(200)
  expect(signup.headers['cache-control']).toBe('no-store')
  expect(signup.body).toEqual(signin.body)
  for (const [name, value] of Object.entries(accountHeaders('https://clerk.example', true)))
    expect(signup.headers[name.toLowerCase()]).toBe(value)
  expect((await send('/account?signup', 'GET', guest)).status).toBe(404)
})

test('only the game origin receives account configuration, sign-in and API routes', async () => {
  const key = 'pk_test_' + btoa('clerk.example$')
  const host = 'game.example',
    legacy = 'thegreatunknown.up.railway.app'
  const send = await start({
    hosts: [host, legacy],
    cloud: {
      host,
      key,
      headers: (interactive) => ({ ...previewHeaders, 'X-Interactive': String(interactive) }),
      api: (_request, response) => {
        response.writeHead(401)
        response.end()
      },
    },
  })
  const page = await send('/play', 'GET', host)
  expect(page.headers['cache-control']).toBe('no-store')
  expect(page.body.toString()).toContain('<meta name="flight-account" content="' + key + '">')
  expect(page.headers['x-interactive']).toBe('false')
  expect(page.headers.vary).toBe('User-Agent')
  for (const domain of [host, legacy]) {
    for (const [path, mime] of [
      ['/about.html', 'text/html; charset=utf-8'],
      ['/privacy.html', 'text/html; charset=utf-8'],
      ['/pilot.css', 'text/css; charset=utf-8'],
      ['/robots.txt', 'text/plain; charset=utf-8'],
      ['/sitemap.xml', 'application/xml'],
    ] as const) {
      const info = await send(path, 'GET', domain)
      expect(info.status).toBe(200)
      expect(info.body.toString()).toBe('Copyright © ' + path)
      expect(info.headers['x-interactive']).toBeUndefined()
      expect(info.headers['cache-control']).toBe(
        path === '/pilot.css' ? 'public, max-age=3600' : 'no-store',
      )
      expect(info.headers['content-type']).toBe(mime)
    }
  }
  for (const path of ['/?selftest', '/index.html?selftest=1', '/?device=phone&%73elftest']) {
    const selfTest = await send(path, 'GET', host)
    expect(selfTest.body.toString()).toBe(html)
    expect(selfTest.headers['cross-origin-embedder-policy']).toBe('require-corp')
  }
  expect((await send('/play?next=selftest', 'GET', host)).headers['x-interactive']).toBe('false')
  for (const path of ['/', '/?next=selftest', '/?utm_source=game']) {
    expect((await send(path, 'GET', host)).body.toString()).toContain('Copyright © /about.html')
  }
  const health = await send('/health', 'GET', host)
  expect(health.status).toBe(200)
  expect(health.headers['cache-control']).toBe('no-store')
  expect((await send('/account?code=test', 'GET', host)).headers['x-interactive']).toBe('true')
  expect((await send('/api/saves', 'GET', host)).status).toBe(401)
  expect((await send('/api/saves', 'GET', 'untrusted.example')).status).toBe(403)
  for (const path of ['/', '/?utm_source=game', '/play'])
    expect((await send(path, 'GET', legacy)).body.toString()).toBe(html)
  for (const path of ['/api/saves', '/account'])
    expect((await send(path, 'GET', legacy)).status).toBe(404)
  expect((await send('/api/saves/sol', 'PUT', legacy)).status).toBe(405)
})

test('Railway worker revalidation keeps isolation and never caches a missing worker', async () => {
  const worker = '/assets/terrain.worker-hAsH12_3.js'
  const files = readBuild(root)
  files.set(worker, Buffer.from('postMessage(crossOriginIsolated)'))
  writeFileSync(join(root, worker), files.get(worker)!)
  writeFileSync(inventoryPath(root), inventory(files))
  const send = await start({ hosts: ['game.example'] })
  const tags = new Set<string>()
  for (const coding of ['identity', 'gzip']) {
    const response = await send(worker, 'GET', 'game.example', coding)
    const tag = response.headers.etag
    expect(tag).toBeTruthy()
    tags.add(tag!)
    const cached = await send(worker, 'GET', 'game.example', coding, tag)
    expect(response.status).toBe(200)
    expect(cached.status).toBe(304)
    expect(cached.body.length).toBe(0)
    for (const result of [response, cached]) {
      expect(result.headers['cache-control']).toBe('private, max-age=31536000, immutable')
      for (const [key, value] of Object.entries(previewHeaders))
        expect(result.headers[key.toLowerCase()]).toBe(value)
    }
  }
  expect(tags.size).toBe(2)
  const missing = await send('/assets/missing.worker-12345678.js', 'GET', 'game.example')
  expect(missing.status).toBe(404)
  expect(missing.headers['cache-control']).toBe('no-store')
})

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

test.each(tables)('revalidates only the negotiated bytes of %s', async (path) => {
  const send = await start()
  const plain = await send(path)
  const compressed = await send(path, 'GET', 'localhost', 'gzip')
  expect(gunzipSync(compressed.body)).toEqual(plain.body)
  expect(compressed.headers.etag).not.toBe(plain.headers.etag)
  for (const [encoding, selected, other] of [
    ['gzip', compressed, plain],
    ['identity', plain, compressed],
  ] as const) {
    const tag = '"' + createHash('sha256').update(selected.body).digest('hex') + '"'
    const get = (condition: string) => send(path, 'GET', 'localhost', encoding, condition)
    const head = await send(path, 'HEAD', 'localhost', encoding)
    const hit = await get(tag)
    const headHit = await send(path, 'HEAD', 'localhost', encoding, tag)
    for (const res of [selected, head, hit, headHit]) {
      for (const [name, value] of Object.entries(previewHeaders)) {
        expect(res.headers[name.toLowerCase()]).toBe(value)
      }
      expect(res.headers.etag).toBe(tag)
      expect(res.headers['cache-control']).toBe('private, no-cache')
      expect(res.headers.vary).toBe('Accept-Encoding')
      expect(res.headers['content-encoding']).toBe(encoding === 'gzip' ? 'gzip' : undefined)
    }
    for (const res of [selected, head]) {
      expect(res.status).toBe(200)
      expect(res.headers['content-length']).toBe(String(selected.body.length))
    }
    expect(head.body).toHaveLength(0)
    for (const res of [hit, headHit, await get('*'), await get('"a,b", W/' + tag + ', "c"')]) {
      expect(res.status).toBe(304)
      expect(res.headers['content-length']).toBeUndefined()
      expect(res.body).toHaveLength(0)
    }
    for (const miss of [other.headers.etag!, tag.slice(1, -1), tag + 'x', '"broken, ' + tag]) {
      const res = await get(miss)
      expect(res.status).toBe(200)
      expect(res.body).toEqual(selected.body)
    }
  }
})

test('retains validators across restarts and replaces them for same-length changes', async () => {
  const path = '/v1.r32f'
  const files = readBuild(root)
  const original = await start()
  const plain = await original(path)
  const gzip = await original(path, 'GET', 'localhost', 'gzip')
  const stable = await original('/lens.bin')
  await server[Symbol.asyncDispose]()
  const changed = files.get(path)!
  changed[0] = changed[0]! ^ 1
  writeFileSync(join(root, path), changed)
  writeFileSync(inventoryPath(root), inventory(files))
  const next = await start()
  for (const [encoding, previous] of [
    ['identity', plain],
    ['gzip', gzip],
  ] as const) {
    const res = await next(path, 'GET', 'localhost', encoding, previous.headers.etag)
    expect(res.status).toBe(200)
    expect(res.headers.etag).not.toBe(previous.headers.etag)
    expect(encoding === 'gzip' ? gunzipSync(res.body) : res.body).toEqual(changed)
  }
  const same = await next('/lens.bin', 'GET', 'localhost', 'identity', stable.headers.etag)
  expect(same.status).toBe(304)
  expect(same.headers.etag).toBe(stable.headers.etag)
})

test('caches release assets while leaving documents, notices and failures uncached', async () => {
  const send = await start()
  for (const path of ['/', '/play', '/?selftest', ...readBuild(root).keys()]) {
    if (tables.includes(path)) continue
    const res = await send(path, 'GET', 'localhost', 'gzip', '*')
    expect(res.status).toBe(200)
    expect(res.headers.etag).toBeUndefined()
    const type = res.headers['content-type']!
    const policy = path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : type.startsWith('image/')
        ? 'public, max-age=86400'
        : /^(?:text\/(?:css|javascript)|application\/octet-stream)/.test(type)
          ? 'public, max-age=3600'
          : 'no-store'
    expect(res.headers['cache-control'], path).toBe(policy)
    const head = await send(path + (path.includes('?') ? '&' : '?') + 'visit=2', 'HEAD')
    expect(head.headers['cache-control'], path).toBe(policy)
  }
  for (const [path, method, host, encoding, status] of [
    ['/lens.bin', 'GET', 'invalid.test', 'gzip', 403],
    ['/lens.bin', 'POST', 'localhost', 'gzip', 405],
    ['/lens.bin', 'GET', 'localhost', '*;q=0', 406],
    ['/lens.bin/', 'GET', 'localhost', 'gzip', 404],
    ['/home-earth.jpg', 'GET', 'localhost', '*;q=0', 406],
    ['/home-missing.jpg', 'GET', 'localhost', 'gzip', 404],
    ['/catalogue/%68yg-4.4.bin', 'GET', 'localhost', 'gzip', 404],
    ['/.git/HEAD', 'HEAD', 'localhost', 'identity', 404],
  ] as const) {
    const res = await send(path, method, host, encoding, '*')
    expect(res.status).toBe(status)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.headers.etag).toBeUndefined()
  }
})
