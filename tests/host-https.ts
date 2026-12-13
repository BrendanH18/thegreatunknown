// Stand-in for TLS termination in Boat. Exercise the live service via HTTPS
// without publishing a port, persisting a key or changing the trust store.
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { checkHost } from '../tools/check-host.ts'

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
proxy.listen(0, '127.0.0.1')
await once(proxy, 'listening')
try {
  const address = proxy.address()
  if (!address || typeof address === 'string') throw new Error('No TLS address')
  await checkHost(new URL('https://127.0.0.1:' + address.port), true)
} finally {
  await proxy[Symbol.asyncDispose]()
}
