import type { IncomingMessage, ServerResponse } from 'node:http'
import { finished } from 'node:stream/promises'
import { flightLimit, isMode, sha256, uuid } from '../../src/core/cloudProtocol.ts'
import { digest, RetiredAccount, type CloudStorage } from './storage.ts'
import type { Authenticate } from './auth.ts'

export interface CloudService {
  origin: string
  issuer: string
  authenticate: Authenticate
  storage: CloudStorage
}

class BadRequest extends Error {
  readonly status: number
  constructor(status: number) {
    super('Invalid save request')
    this.status = status
  }
}

// Only the game can validate a whole world. Bound the envelope here, extract
// the descriptive header and keep the signed-zero preserving bytes opaque.
function describe(bytes: Buffer, mode: string) {
  const prefix = bytes.toString('utf8', 0, 320)
  const match = /^\{"header":(\{[^{}]{1,220}\}),"record":\{"version":3,/.exec(prefix)
  if (!match || bytes.at(-1) !== 125) throw new BadRequest(422)
  let header
  try {
    header = JSON.parse(match[1]!)
  } catch {
    throw new BadRequest(422)
  }
  const { seed, time, revision } = header
  if (
    header.mode !== mode ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Number.isFinite(time)
  )
    throw new BadRequest(422)
  return { seed: seed as number, time: time as number }
}

async function receive(request: IncomingMessage, length: number) {
  let offset = 0
  const bytes = Buffer.allocUnsafe(length)
  for await (const chunk of request) {
    if (!Buffer.isBuffer(chunk) || chunk.length + offset > length) throw new BadRequest(413)
    chunk.copy(bytes, offset)
    offset += chunk.length
  }
  if (offset !== length) throw new BadRequest(400)
  return bytes
}

export function saveApi({ origin, issuer, authenticate, storage }: CloudService) {
  // Bound concurrent large buffers as well as per-player upload frequency.
  let transfers = 0
  const rates = new Map<string, { until: number; count: number; bytes: number }>()
  function charge(owner: string, bytes: number, request = true) {
    const now = Date.now()
    let meter = rates.get(owner)
    if (!meter || meter.until <= now) {
      meter = { until: now + 60000, count: 0, bytes: 0 }
      if (rates.size >= 4000) rates.delete(rates.keys().next().value!)
      rates.set(owner, meter)
    }
    if ((request && ++meter.count > 90) || (meter.bytes += bytes) > flightLimit * 3)
      throw new BadRequest(429)
  }
  return async function serve(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    function reply(status: number, data?: unknown) {
      if (data !== undefined) response.setHeader('Content-Type', 'application/json')
      if (status === 429) response.setHeader('Retry-After', '60')
      if (status >= 400 && !request.complete) response.setHeader('Connection', 'close')
      response.writeHead(status)
      response.end(data === undefined ? undefined : JSON.stringify(data))
    }
    let held = false
    try {
      const route = /^\/api\/saves(?:\/([a-z]+)(?:\/([a-f0-9-]+))?)?$/.exec(request.url ?? '')
      if (!route) return reply(404)
      const mode = route[1],
        id = route[2]
      if ((mode && !isMode(mode)) || (id && !uuid.test(id))) return reply(404)
      const upload = request.method === 'PUT'
      if (upload ? !mode || id : request.method !== 'GET' || (!!mode && !id)) return reply(405)
      if (
        (request.headers.origin !== undefined && request.headers.origin !== origin) ||
        (upload && request.headers.origin !== origin) ||
        (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')
      )
        return reply(403)
      const bearer = /^Bearer ([^\s,]{1,8192})$/.exec(request.headers.authorization ?? '')
      if (!bearer || request.headersDistinct.authorization?.length !== 1) return reply(401)
      const subject = await authenticate(bearer[1]!).catch(() => null)
      if (!subject) return reply(401)
      // Never use the URL, request body or a cookie for ownership. An expected
      // subject also prevents uploading a queued save with a switched session.
      if (request.headers['x-player'] !== subject) return reply(403)
      const owner = issuer + '/' + subject
      const size = upload ? Number(request.headers['content-length']) : 0
      if (upload && (!Number.isSafeInteger(size) || size <= 0 || size > flightLimit))
        return reply(413)
      charge(owner, size)
      if (!mode) return reply(200, await storage.history(owner))
      if (!isMode(mode)) return reply(404)
      if (transfers >= 4) return reply(429)
      transfers++
      held = true
      if (id) {
        const value = await storage.read(owner, mode, id, (size) => charge(owner, size, false))
        if (!value) return reply(404)
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': value.data.length,
          'X-Save-Digest': value.digest,
        })
        response.end(value.data)
        // Count slow readers while Node still holds their response buffers.
        await finished(response, { cleanup: true })
        return
      }
      const parent = request.headers['if-match']
      const initial = request.headers['if-none-match']
      const base = parent?.slice(1, -1)
      if (
        parent === undefined
          ? initial !== '*'
          : initial !== undefined || !base || !uuid.test(base) || parent !== '"' + base + '"'
      )
        return reply(428)
      const key = request.headers['idempotency-key']
      const expected = request.headers['x-save-digest']
      if (
        typeof key !== 'string' ||
        !uuid.test(key) ||
        typeof expected !== 'string' ||
        !sha256.test(expected)
      )
        return reply(400)
      if (
        request.headers['content-type'] !== 'application/octet-stream' ||
        request.headers['content-encoding']
      )
        return reply(415)
      const data = await receive(request, size)
      if (digest(data) !== expected) return reply(422)
      const result = await storage.save(
        owner,
        {
          mode,
          parent: base ?? null,
          request: key,
          digest: expected,
          ...describe(data, mode),
        },
        data,
      )
      return result ? reply(200, result) : reply(409)
    } catch (error) {
      // Never return a database, storage or authentication exception to a client.
      if (!response.headersSent && !response.destroyed)
        reply(
          error instanceof BadRequest ? error.status : error instanceof RetiredAccount ? 401 : 503,
        )
    } finally {
      if (held) transfers--
    }
  }
}
