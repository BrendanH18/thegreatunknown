import { createHash } from 'node:crypto'
import { createServer, type RequestListener } from 'node:http'
import { gzipSync } from 'node:zlib'
import { clerkOrigin, playerSelection } from '../src/core/cloudProtocol.ts'
import { mimeType, readBuild } from './host-build.ts'
import { homePage, pagePath, previewHeaders } from './server-policy.ts'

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

const revalidate = new Set([
  '/catalogue/hyg-4.4.bin',
  '/catalogue/bright-4.4.bin',
  '/lens.bin',
  '/v1.r32f',
])

// Only reached for successful, inventoried files. Keep the worker and
// observation-table validators below independent of public edge caching.
function cachePolicy(path: string) {
  if (path.startsWith('/assets/')) return 'public, max-age=31536000, immutable'
  if (/\.(?:jpg|png|svg|webp|woff2?)$/.test(path)) return 'public, max-age=86400'
  if (/\.(?:bin|css|js)$/.test(path)) return 'public, max-age=3600'
  return 'no-store'
}

function representation(body: Buffer, validate: boolean) {
  const etag = validate ? '"' + createHash('sha256').update(body).digest('hex') + '"' : undefined
  return { body, etag }
}

// GET and HEAD use weak comparison. Parse whole tags (commas may be quoted)
// and fall back to a full response if the condition is malformed.
function matches(header: string | undefined, etag: string) {
  if (!header) return false
  if (header === '*') return true
  const item = /[ \t]*(?:(?:W\/)?("[!#-~\x80-\xff]*")[ \t]*)?(?:,|$)/y
  let found = false
  while (item.lastIndex < header.length) {
    const match = item.exec(header)
    if (!match) return false
    if (match[1] === etag) found = true
  }
  return found
}

export interface Deployment {
  hosts: string[]
  reporting?: { dsn: string; origin: string }
  cloud?: {
    host: string
    key: string
    api: RequestListener
    headers: (interactive: boolean, userAgent: string) => Record<string, string>
  }
}

export function createHost(root: string, deployment?: Deployment) {
  // Snapshot a complete release. No request, including a cache miss, touches disk.
  type Representation = ReturnType<typeof representation>
  const files = new Map<string, Record<'identity' | 'gzip', Representation>>()
  for (const [path, identity] of readBuild(root)) {
    // A public Railway edge 304 omits isolation headers. Revalidate hashed
    // module workers at the origin and retain a long private browser cache.
    const validate = revalidate.has(path) || path.includes('.worker-')
    files.set(path, {
      identity: representation(identity, validate),
      gzip: representation(gzipSync(identity, { level: 9 }), validate),
    })
  }

  const cloud = deployment?.cloud
  const game = files.get('/index.html')!.identity.body
  const home = files.get('/about.html')!.identity.body
  // A landing visit never loads Clerk or a flight bundle. Offer sign-in only
  // on the configured origin. The small script updates returning-player links.
  function launchPage(selection?: string) {
    let html = home.toString('utf8')
    if (selection)
      html = html
        .replace(/(\bdata-(?:account|cloud))\s+hidden\b/g, '$1')
        .replaceAll('>Play now</a>', '>Play as guest</a>')
    const body = Buffer.from(homePage(html, selection))
    return {
      identity: representation(body, false),
      gzip: representation(gzipSync(body, { level: 9 }), false),
    }
  }
  const guestHome = launchPage()
  const pilotHome = cloud && launchPage(playerSelection(clerkOrigin(cloud.key)))
  const configured =
    cloud &&
    Buffer.from(
      game
        .toString('utf8')
        .replace('<head>', '<head><meta name="flight-account" content="' + cloud.key + '">'),
    )
  const reporting = deployment?.reporting
  const monitored =
    reporting &&
    Buffer.from(
      (configured ?? game)
        .toString('utf8')
        .replace('<head>', '<head><meta name="flight-errors" content="' + reporting.dsn + '">'),
    )
  return createServer((request, response) => {
    function reject(status: number) {
      response.writeHead(status, { ...previewHeaders, 'Cache-Control': 'no-store' })
      response.end()
    }
    const hostname = request.headers.host?.toLowerCase() ?? ''
    if (
      request.headersDistinct.host?.length !== 1 ||
      !(deployment ? deployment.hosts.includes(hostname) : host.test(hostname))
    ) {
      return reject(403)
    }
    const path = request.url?.split('?', 1)[0] ?? ''
    const enabled = cloud && hostname === cloud.host
    if (cloud && enabled && path.startsWith('/api/')) return cloud.api(request, response)
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD')
      return reject(405)
    }

    // Match raw origin-form paths exactly. Never decode, normalize or fall back to HTML.
    const query = new URLSearchParams(request.url?.slice(path.length))
    const legacy = hostname === 'thegreatunknown.up.railway.app'
    const page = pagePath(path, query, legacy)
    const document = page === '/index.html'
    if (deployment && path === '/health') {
      response.writeHead(200, { ...previewHeaders, 'Cache-Control': 'no-store' })
      return response.end()
    }
    // Match the device-test switch in src/main.ts, including additional
    // query parameters and percent-encoded names.
    const selfTest = document && query.has('selftest')
    // Never inject a DSN on an account, device check, public information
    // page or the old transfer host. Keep the unconfigured policy intact.
    const report =
      reporting &&
      path === '/play' &&
      !legacy &&
      !selfTest &&
      !query.has('graphics') &&
      query.get('sound') !== 'check' &&
      (!cloud || enabled)
    const account = enabled && cloud && !selfTest && (document || path === '/account')
    const bodyWithConfig = report ? monitored : account ? configured : undefined
    if (bodyWithConfig) {
      const headers: Record<string, string> = {
        ...(account && cloud
          ? cloud.headers(!document, request.headers['user-agent'] ?? '')
          : previewHeaders),
      }
      if (report) {
        const csp = headers['Content-Security-Policy']!
        const connect = "; connect-src 'self'"
        const permitted = connect + ' ' + reporting.origin
        headers['Content-Security-Policy'] = csp.includes(connect)
          ? csp.replace(connect, permitted)
          : csp + permitted
        headers['Cross-Origin-Embedder-Policy'] = 'require-corp'
      }
      response.writeHead(200, {
        ...headers,
        Vary: 'User-Agent',
        'Content-Type': mimeType('/index.html'),
        'Content-Length': bodyWithConfig.length,
        'Cache-Control': 'no-store',
      })
      return response.end(request.method === 'HEAD' ? undefined : bodyWithConfig)
    }
    const file =
      path === '/' && page === '/about.html'
        ? enabled && pilotHome
          ? pilotHome
          : guestHome
        : files.get(page)
    if (!file) return reject(404)
    const variant = encoding(request.headers['accept-encoding'])
    response.setHeader('Vary', 'Accept-Encoding')
    if (!variant) return reject(406)
    if (variant === 'gzip') response.setHeader('Content-Encoding', variant)
    const { body, etag } = file[variant]
    if (etag) {
      response.setHeader('ETag', etag)
      response.setHeader(
        'Cache-Control',
        path.includes('.worker-') ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      )
      if (matches(request.headers['if-none-match'], etag)) {
        response.writeHead(304, previewHeaders)
        return response.end()
      }
    } else response.setHeader('Cache-Control', cachePolicy(page))
    response.setHeader('Content-Type', mimeType(page))
    response.setHeader('Content-Length', body.length)
    response.writeHead(200, previewHeaders)
    response.end(request.method === 'HEAD' ? undefined : body)
  })
}

if (import.meta.main) {
  createHost('dist').listen(4173, '0.0.0.0', () => console.log('Serving release on port 4173'))
}
