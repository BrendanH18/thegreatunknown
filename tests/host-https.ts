// Stand-in for TLS termination in Boat. Exercise the live service via HTTPS
// without publishing a port, persisting a key or changing the trust store.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { checkHost } from '../tools/check-host.ts'
import { createHost } from '../tools/host.ts'

const pem = execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:P-256',
    '-noenc',
    '-days',
    '1',
    '-subj',
    '/CN=127.0.0.1',
    '-addext',
    'subjectAltName=IP:127.0.0.1',
    '-keyout',
    '-',
    '-out',
    '-',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
const proxy = createServer({ key: pem, cert: pem }, (incoming, outgoing) => {
  const upstream = request(
    {
      hostname: '127.0.0.1',
      port: 4173,
      method: incoming.method,
      path: incoming.url,
      headers: { ...incoming.headers, host: 'box-node-0000000000000000-4173.on.boat.dev' },
    },
    (response) => {
      outgoing.writeHead(response.statusCode!, response.headers)
      response.pipe(outgoing)
    },
  )
  upstream.on('error', () => outgoing.destroy())
  incoming.pipe(upstream)
})
// CI has no dependency on sudo or a particular runner's home permissions.
// By default exercise the separate, already staged production process.
const local = process.argv.includes('--local') ? createHost('dist') : undefined
try {
  if (local) {
    local.listen(4173, '127.0.0.1')
    await once(local, 'listening')
  }
  for (const path of [
    '/assets/../index.html',
    '/%2e%2e/index.html',
    '/%zz',
    '//index.html',
    '/index.html%00',
    '/.git/HEAD',
    '/src/main.ts',
    '/.vite/manifest.json',
    '/private.webmanifest',
    '/icon-256.png',
    '/artifacts/w10/release.json',
    '/host.ts',
    '/node',
    '/assets/stale-12345678.js',
  ]) {
    const req = request({ hostname: '127.0.0.1', port: 4173, path })
    req.end()
    const [response] = await once(req, 'response')
    response.resume()
    assert.equal(response.statusCode, 404, path)
    assert.equal(response.headers['cache-control'], 'no-store')
  }
  console.log('Rejected malformed and private paths')
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const address = proxy.address()
  if (!address || typeof address === 'string') throw new Error('No TLS address')
  const url = new URL('https://127.0.0.1:' + address.port)
  if (process.argv.includes('--revisit')) {
    assert.ok(local, 'Revisit requires --local for server-side wire measurements')
    const { revisit } = await import('./m8-revisit/revisit.ts')
    // Chromium bypasses its HTTP cache on certificate errors even with
    // ignoreHTTPSErrors. Trust only this fixture's ephemeral public key.
    const key = new X509Certificate(pem).publicKey.export({ type: 'spki', format: 'der' })
    await revisit(url, local, createHash('sha256').update(key).digest('base64'))
  } else {
    await checkHost(url, true)
  }
} finally {
  if (proxy.listening) await proxy[Symbol.asyncDispose]()
  if (local?.listening) await local[Symbol.asyncDispose]()
}
