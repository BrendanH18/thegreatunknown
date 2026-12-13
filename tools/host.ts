import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { notices, readBuild } from './host-build.ts'
import { previewHeaders } from './server-policy.ts'

const host =
  /^(?:(?:localhost|127\.0\.0\.1)(?::4173)?|[a-z0-9][a-z0-9-]*\.on\.boat\.dev(?::443)?)$/i

function encoding(header = '') {
  const weights = new Map<string, number>()
  for (const item of header.toLowerCase().split(',')) {
    const match = /^(\*|gzip|identity)(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/.exec(
      item.trim(),
    )
    if (match) weights.set(match[1]!, Number(match[2] ?? 1))
  }
  const gzip = weights.get('gzip') ?? weights.get('*') ?? 0
  const plain = weights.get('identity')
  if (gzip > 0 && gzip >= (plain ?? 0)) return 'gzip'
  if ((plain ?? weights.get('*')) === 0) return null
  return 'identity'
}

export function createHost(root: string) {
  // Snapshot a complete release. No request, including a cache miss, touches disk.
  const files = new Map<string, { identity: Buffer; gzip: Buffer }>()
  for (const [path, identity] of readBuild(root)) {
    files.set(path, { identity, gzip: gzipSync(identity, { level: 9 }) })
  }

  return createServer((request, response) => {
    function reject(status: number) {
      response.writeHead(status, { ...previewHeaders, 'Cache-Control': 'no-store' })
      response.end()
    }
    if (request.headersDistinct.host?.length !== 1 || !host.test(request.headers.host ?? '')) {
      return reject(403)
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD')
      return reject(405)
    }

    // Match raw origin-form paths exactly. Never decode, normalize or fall back to HTML.
    const path = request.url?.split('?', 1)[0] ?? ''
    const document = path === '/' || path === '/index.html'
    const file = files.get(document ? '/index.html' : path)
    if (!file) return reject(404)
    const variant = encoding(request.headers['accept-encoding'])
    response.setHeader('Vary', 'Accept-Encoding')
    if (!variant) return reject(406)
    if (variant === 'gzip') response.setHeader('Content-Encoding', variant)
    const hashed = path.startsWith('/assets/')
    response.writeHead(200, {
      ...previewHeaders,
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-store',
      'Content-Type':
        notices.get(path) ??
        (document ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8'),
      'Content-Length': file[variant].length,
    })
    response.end(request.method === 'HEAD' ? undefined : file[variant])
  })
}

if (import.meta.main) {
  createHost('dist').listen(4173, '0.0.0.0', () => console.log('Serving M0 on port 4173'))
}
