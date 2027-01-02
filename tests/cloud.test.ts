import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import postgres from 'postgres'
import { Webhook } from 'svix'
import { createServer, request as httpRequest, type ServerResponse } from 'node:http'
import { gunzipSync } from 'node:zlib'
import { errors } from 'jose'
import { describe, expect, test, vi } from 'vitest'
import { clerkOrigin, flightLimit, isSave } from '../src/core/cloudProtocol.ts'
import { receive, saveApi } from '../tools/cloud/api.ts'
import { clerkAuth } from '../tools/cloud/auth.ts'
import { accountHeaders, deployment } from '../tools/cloud/server.ts'
import { verifyStorage } from '../tools/cloud/check-storage.ts'
import { postgresCatalog, privateBucket } from '../tools/cloud/railway.ts'
import { digest, packFlight, RetiredAccount } from '../tools/cloud/storage.ts'
import { deletionWebhook } from '../tools/cloud/deletion.ts'
import { issuer, key, listen, memoryCatalog, signing, testStorage } from './cloudFixture.ts'

const makeUser = () => 'user_' + randomUUID()
const origin = 'https://thegreatunknown.space'
const payload = (revision = 1, version = 7) =>
  Buffer.from(
    `{"header":{"mode":"sol","revision":${revision},"seed":1,"time":-0},"record":{"version":${version},"fixture":true}}`,
  )

test('guest deployment retains both Railway URLs, with no account surface or network dependency', async () => {
  const guest = deployment({ RAILWAY_PUBLIC_DOMAIN: 'thegreatunknown.space' })
  expect(guest.config.cloud).toBeUndefined()
  expect(guest.config.hosts).toContain('thegreatunknown.up.railway.app')
  expect(guest.config.hosts).toContain('healthcheck.railway.app')
  expect(clerkOrigin(key)).toBe(issuer)
  expect(() => clerkOrigin('sk_test_wrong')).toThrow()
  expect(() => clerkOrigin('pk_test_' + btoa('clerk.invalid/path$'))).toThrow()
  expect(() =>
    deployment({
      CLERK_PUBLISHABLE_KEY: key,
      TGU_ORIGIN: origin,
      RAILWAY_ENVIRONMENT_NAME: 'production',
    }),
  ).toThrow('canonical origin')
  expect(() => deployment({ CLERK_PUBLISHABLE_KEY: key, TGU_ORIGIN: origin })).toThrow(
    'canonical origin',
  )
  const live = key.replace('pk_test_', 'pk_live_')
  const fallback = deployment({
    RAILWAY_ENVIRONMENT_NAME: 'production',
    TGU_ORIGIN: origin,
    CLERK_PUBLISHABLE_KEY: live,
    TGU_GUEST_ONLY: 'true',
  })
  expect(fallback.config.cloud).toBeUndefined()
  expect(fallback.config.hosts).toContain('thegreatunknown.space')
  expect(fallback.config.hosts).toContain('thegreatunknown.up.railway.app')
  await fallback.close()
  expect(() =>
    deployment({
      RAILWAY_ENVIRONMENT_NAME: 'production',
      TGU_ORIGIN: origin,
      CLERK_PUBLISHABLE_KEY: live,
      TGU_GUEST_ONLY: 'false',
    }),
  ).toThrow('deletion webhook')
  for (const [environment, host] of [
    ['Dev', 'https://pilot-preview-dev.up.railway.app'],
    ['production', 'https://thegreatunknown.up.railway.app'],
    ['production', 'https://another.example'],
  ] as const) {
    expect(() =>
      deployment({
        RAILWAY_ENVIRONMENT_NAME: environment,
        TGU_ORIGIN: host,
        CLERK_PUBLISHABLE_KEY: live,
      }),
    ).toThrow('canonical origin')
  }
  expect(() =>
    deployment({ CLERK_PUBLISHABLE_KEY: key, TGU_ORIGIN: 'http://127.0.0.1:4173' }),
  ).toThrow('ENDPOINT')
  const flight = accountHeaders(issuer, false)
  const form = accountHeaders(issuer, true)
  expect(flight['Cross-Origin-Embedder-Policy']).toBe('require-corp')
  expect(accountHeaders(issuer, false, 'Chrome/140.0')['Cross-Origin-Embedder-Policy']).toBe(
    'credentialless',
  )
  expect(
    accountHeaders(issuer, false, 'Version/19.0 Safari/605')['Cross-Origin-Embedder-Policy'],
  ).toBe('require-corp')
  expect(flight['Content-Security-Policy']).not.toContain('challenges.cloudflare.com')
  expect(form['Content-Security-Policy']).toContain('challenges.cloudflare.com')
  expect(form['Content-Security-Policy']).toContain("frame-ancestors 'none'")
  await guest.close()
})

test('binds signed, active Clerk sessions to the configured issuer, subject and game origin', async () => {
  const auth = await signing()
  const verify = auth.authenticate(origin)
  const user = makeUser()
  await expect(verify(await auth.token(origin, user))).resolves.toEqual(user)
  for (const overrides of [
    { iss: 'https://unrelated.example' },
    { sub: 'invalid' },
    { sid: '' },
    { azp: 'https://unrelated.example' },
    { azp: undefined },
    { exp: 1 },
    { nbf: 4102444800 },
    { sts: 'pending' },
    { act: { sub: user } },
  ])
    await expect(verify(await auth.token(origin, user, overrides))).rejects.toThrow()
  await expect(verify(await (await signing()).token(origin, user))).rejects.toThrow()
})

test('deletes data only for a fresh, signed Clerk deletion in the configured instance', async () => {
  const secret = 'whsec_' + randomBytes(32).toString('base64')
  const signer = new Webhook(secret)
  const retire = vi.fn<(owner: string) => Promise<void>>().mockResolvedValue(undefined)
  const server = createServer(deletionWebhook(issuer, secret, retire))
  const url = await listen(server)
  const user = makeUser()
  function post(body: string, signed = body, date = new Date()) {
    const id = randomUUID()
    return fetch(url, {
      method: 'POST',
      body,
      headers: {
        'svix-id': id,
        'svix-timestamp': String(Math.floor(date.getTime() / 1000)),
        'svix-signature': signer.sign(id, date, signed),
      },
    })
  }
  const deleted = JSON.stringify({ type: 'user.deleted', data: { id: user, deleted: true } })
  try {
    expect((await post(deleted, 'other')).status).toBe(401)
    expect((await post(deleted, deleted, new Date(0))).status).toBe(401)
    expect((await post(deleted.replace('user.deleted', 'user.updated'))).status).toBe(204)
    expect((await post(deleted.replace('true', 'false'))).status).toBe(400)
    expect(retire).not.toHaveBeenCalled()
    retire.mockRejectedValueOnce(new Error('try again later'))
    expect((await post(deleted)).status).toBe(503)
    expect((await post(deleted)).status).toBe(204)
    expect(retire).toHaveBeenLastCalledWith(issuer + '/' + user)
  } finally {
    await server[Symbol.asyncDispose]()
  }
})

test('a deployment must read the bytes back and remove only its own test file', async () => {
  const { bucket, close, objects } = testStorage()
  const userData = Buffer.from('existing flight')
  bucket.set('other-user', userData)
  const db = process.env.TGU_TEST_DATABASE_URL
    ? postgresCatalog(process.env.TGU_TEST_DATABASE_URL)
    : undefined
  const catalog = db?.catalog ?? memoryCatalog()
  const retire = vi.fn(async (owner: string) => {
    expect(owner).toMatch(/^preflight:/)
    if (db) return db.retire(owner)
    const rows = await catalog.versions(owner, 'sandbox')
    rows.length = 0
  })
  try {
    await verifyStorage(catalog, objects, retire)
    expect(retire).toHaveBeenCalledOnce()
    expect([...bucket]).toEqual([['other-user', userData]])
    vi.spyOn(objects, 'get').mockResolvedValueOnce(Buffer.from('broken'))
    await expect(verifyStorage(catalog, objects, retire)).rejects.toThrow()
    expect(retire).toHaveBeenCalledTimes(2)
    expect([...bucket]).toEqual([['other-user', userData]])
  } finally {
    await db?.close()
    await close()
  }
})

test.runIf(process.env.TGU_TEST_DATABASE_URL)(
  'a deletion retires all versions and wins against uploads in flight',
  async () => {
    const db = postgresCatalog(process.env.TGU_TEST_DATABASE_URL!)
    const owner = issuer + '/' + makeUser()
    const item = (id: string) => ({
      id,
      digest: digest(payload()),
      size: payload().length,
      seed: 1,
      time: 1,
      savedAt: Date.now(),
      request: randomUUID(),
      parent: null,
    })
    try {
      for (const mode of ['sol', 'sandbox'] as const) {
        const id = randomUUID()
        await db.catalog.reserve(owner, id)
        await db.catalog.publish(owner, mode, item(id))
      }
      const late = randomUUID()
      await db.catalog.reserve(owner, late)
      await db.retire(owner)
      await db.retire(owner)
      expect(await db.catalog.history(owner)).toEqual({ sol: [], sandbox: [], unknown: [] })
      await expect(db.catalog.reserve(owner, randomUUID())).rejects.toThrow(RetiredAccount)
      await expect(db.catalog.publish(owner, 'unknown', item(late))).rejects.toThrow(RetiredAccount)
    } finally {
      await db.close()
    }
  },
)

// Hold the existing slot while both clients get to the database. The second
// waiter can queue behind the first, so count the whole blocking chain.
async function raceSaves<T>(owner: string, send: () => Promise<T>) {
  const url = process.env.TGU_TEST_DATABASE_URL
  if (!url) return send()
  const sql = postgres(url, { max: 1 })
  try {
    const { pending } = await sql.begin(async (tx) => {
      await tx`SELECT FROM tgu_save_slots WHERE owner = ${owner} AND mode = 'sol' FOR UPDATE`
      async function queuedClients() {
        const [row] = await tx<{ clients: number }[]>`WITH RECURSIVE queue(pid) AS (
          SELECT pg_backend_pid()
          UNION
          SELECT l.pid FROM pg_locks l
          JOIN queue ON queue.pid = ANY(pg_blocking_pids(l.pid))
          WHERE NOT l.granted
        ) SELECT count(*)::int AS clients FROM queue WHERE pid <> pg_backend_pid()`
        return row!.clients
      }
      const pending = send()
      // A rejected save can't queue. Observe it immediately, then propagate
      // the original error when we await the saves outside the lock.
      let rejected = false
      void pending.catch(() => {
        rejected = true
      })
      await vi.waitUntil(async () => rejected || (await queuedClients()) === 2, { timeout: 4000 })
      return { pending }
    })
    return await pending
  } finally {
    await sql.end()
  }
}

describe('same-origin save API', () => {
  test('invalid credentials require sign-in, but a failed key lookup is retryable', async () => {
    const auth = await signing()
    const user = makeUser()
    const valid = await auth.token(origin, user)
    const { storage, close } = testStorage()
    let verify = auth.authenticate(origin)
    const onError = vi.fn()
    const server = createServer(
      saveApi({ issuer, origin, storage, onError, authenticate: (token) => verify(token) }),
    )
    const url = (await listen(server)) + '/api/saves'
    async function check(token: string, status: number) {
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + token, 'X-Player': user },
      })
      expect(response.status).toBe(status)
      expect(response.headers.get('cache-control')).toContain('no-store')
      if (status !== 200) expect(await response.text()).toBe('')
      else await response.body?.cancel()
    }
    try {
      await check('invalid', 401)
      await check(await auth.token(origin, user, { exp: 1 }), 401)
      await check(await auth.token(origin, user, { azp: 'https://unrelated.example' }), 401)
      await check(await (await signing()).token(origin, user), 401)
      expect(onError).not.toHaveBeenCalled()
      for (const issue of [
        new TypeError('network unavailable'),
        new errors.JWKSTimeout(),
        new errors.JOSEError('issuer unavailable'),
        new errors.JWKSInvalid(),
        new errors.JWKSNoMatchingKey(),
      ]) {
        verify = clerkAuth(issuer, origin, async () => {
          throw issue
        })
        await check(valid, issue instanceof errors.JWKSNoMatchingKey ? 401 : 503)
        if (!(issue instanceof errors.JWKSNoMatchingKey))
          expect(onError).toHaveBeenLastCalledWith(issue)
      }
      verify = auth.authenticate(origin)
      vi.spyOn(storage, 'history').mockRejectedValueOnce(new RetiredAccount())
      await check(valid, 401)
      await check(valid, 200)
      expect(onError).toHaveBeenCalledTimes(4)
    } finally {
      await server[Symbol.asyncDispose]()
      await close()
    }
  })

  test('a failed history lookup is reported even after the pilot disconnects', async () => {
    const { storage, close } = testStorage()
    const user = makeUser()
    const failure = new Error('history unavailable')
    const onError = vi.fn()
    const serve = saveApi({ issuer, origin, storage, onError, authenticate: async () => user })
    const controller = new AbortController()
    let pending: Promise<void> | undefined
    const server = createServer((request, response) => {
      vi.spyOn(storage, 'history').mockImplementationOnce(async () => {
        const disconnected = once(response, 'close')
        controller.abort()
        await disconnected
        throw failure
      })
      pending = serve(request, response)
    })
    const url = (await listen(server)) + '/api/saves'
    try {
      await expect(
        fetch(url, {
          headers: { Authorization: 'Bearer fixture', 'X-Player': user },
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: 'AbortError' })
      await pending
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
    } finally {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await close()
    }
  })

  test('a stalled response is closed at the deadline and releases the transfer slot', async () => {
    const { storage, close } = testStorage()
    const user = makeUser()
    const data = payload()
    const onError = vi.fn()
    const serve = saveApi({
      issuer,
      origin,
      onError,
      authenticate: async () => user,
      storage: {
        ...storage,
        // The largest archive uses the whole share of its player.
        read: async (_owner, _mode, _id, admit) => {
          admit?.(flightLimit)
          return { data, digest: digest(data) }
        },
      },
    })
    const held: ServerResponse[] = []
    const pending: Promise<void>[] = []
    let ready!: () => void
    const started = new Promise<void>((resolve) => {
      ready = resolve
    })
    const server = createServer((request, response) => {
      // Simulate backpressure without depending on kernel buffer sizes.
      if (request.headers['x-test-stall'])
        vi.spyOn(response, 'end').mockImplementation(() => {
          held.push(response)
          ready()
          return response
        })
      pending.push(serve(request, response))
    })
    const url = (await listen(server)) + '/api/saves/sol/' + randomUUID()
    const download = (stall = false) =>
      new Promise<number | undefined>((resolve, reject) => {
        const req = httpRequest(
          url,
          {
            agent: false,
            headers: {
              Authorization: 'Bearer fixture',
              'X-Player': user,
              ...(stall && { 'X-Test-Stall': 'true' }),
            },
          },
          (response) => {
            response.resume()
            response.on('end', () => resolve(response.statusCode))
          },
        )
        req.on('error', (error) => {
          if (stall && 'code' in error && error.code === 'ECONNRESET') resolve(undefined)
          else reject(error)
        })
        req.end()
      })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const client = download(true)
      await started
      await vi.advanceTimersByTimeAsync(119_999)
      expect(held.map((response) => response.destroyed)).toEqual([false])
      expect(await download()).toBe(429)
      await vi.advanceTimersByTimeAsync(1)
      await Promise.all(pending)
      expect(held.map((response) => response.destroyed)).toEqual([true])
      expect(await client).toBeUndefined()
      expect(await download()).toBe(200)
      expect(onError).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await close()
    }
  })

  // Each bearer token names its own player. An upload that declares a larger
  // size than it sends stays open.
  async function players(storage: ReturnType<typeof testStorage>['storage']) {
    const onError = vi.fn()
    const server = createServer(
      saveApi({ issuer, origin, storage, onError, authenticate: async (token) => token }),
    )
    const url = (await listen(server)) + '/api/saves/sol'
    return {
      onError,
      upload(user: string, size = payload().length, body = payload(), sent?: () => void) {
        return new Promise<number | undefined>((resolve) => {
          const req = httpRequest(url, {
            method: 'PUT',
            agent: false,
            headers: {
              Authorization: 'Bearer ' + user,
              Origin: origin,
              'X-Player': user,
              'X-Save-Digest': digest(payload()),
              'Idempotency-Key': randomUUID(),
              'If-None-Match': '*',
              'Content-Type': 'application/octet-stream',
              'Content-Length': size,
            },
          })
          req.on('response', (response) => {
            response.resume()
            resolve(response.statusCode)
          })
          req.on('error', () => resolve(undefined))
          if (size === body.length) req.end(body)
          else req.write(body, () => sent?.())
        })
      },
      async close() {
        server.closeAllConnections()
        await server[Symbol.asyncDispose]()
      },
    }
  }

  test('a crowd of ordinary saves can be in transit together', async () => {
    const { storage, close } = testStorage()
    let open!: () => void
    const gate = new Promise<void>((resolve) => {
      open = resolve
    })
    const save = vi.fn<typeof storage.save>(async (...args) => {
      await gate
      return storage.save(...args)
    })
    const api = await players({ ...storage, save })
    try {
      const uploads = Array.from({ length: 100 }, () => api.upload(makeUser()))
      await vi.waitUntil(() => save.mock.calls.length === 100, { timeout: 5000 })
      open()
      expect(new Set(await Promise.all(uploads))).toEqual(new Set([200]))
      expect(api.onError).not.toHaveBeenCalled()
    } finally {
      open()
      await api.close()
      await close()
    }
  })

  test('one player with unfinished uploads cannot hold up another', async () => {
    const { storage, close } = testStorage()
    const api = await players(storage)
    const refused: (number | undefined)[] = []
    try {
      const greedy = makeUser()
      for (let i = 0; i < 5; i++)
        void api.upload(greedy, 1024 * 1024).then((status) => refused.push(status))
      await vi.waitUntil(() => refused.length === 1, { timeout: 4000 })
      expect(refused).toEqual([429])
      expect(await api.upload(makeUser())).toBe(200)
      // Large sizes that are only declared do not add up either.
      for (let i = 0; i < 12; i++) void api.upload(makeUser(), flightLimit)
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(await api.upload(makeUser())).toBe(200)
    } finally {
      await api.close()
      await close()
    }
  })

  test('bytes that arrive use up the share of their own player only', async () => {
    const { storage, close } = testStorage()
    const api = await players(storage)
    const user = makeUser()
    try {
      const sent = Buffer.alloc(flightLimit - 1, 32)
      await new Promise<void>((resolve) => void api.upload(user, flightLimit, sent, resolve))
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(await api.upload(user)).toBe(429)
      expect(await api.upload(makeUser())).toBe(200)
    } finally {
      await api.close()
      await close()
    }
  })

  test('unfinished uploads are closed at the deadline and release their share', async () => {
    const { storage, close } = testStorage()
    const api = await players(storage)
    const user = makeUser()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const stalled = Array.from({ length: 4 }, () => api.upload(user, 1024 * 1024))
      while (vi.getTimerCount() < 4) await new Promise(setImmediate)
      await vi.advanceTimersByTimeAsync(119_999)
      expect(await api.upload(user)).toBe(429)
      await vi.advanceTimersByTimeAsync(1)
      expect(new Set(await Promise.all(stalled))).toEqual(new Set([undefined]))
      expect(await api.upload(user)).toBe(200)
      expect(api.onError).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      await api.close()
      await close()
    }
  })

  test('a declared maximum size cannot reserve an archive before the first byte arrives', async () => {
    const before = process.memoryUsage().arrayBuffers
    let reserved = Infinity
    async function* truncated() {
      reserved = process.memoryUsage().arrayBuffers - before
      yield Buffer.from('{')
    }
    await expect(receive(truncated(), flightLimit, digest(payload()), 'sol')).rejects.toMatchObject(
      { status: 400 },
    )
    // Allow runtime and zlib overhead while detecting a full-size reservation.
    expect(reserved).toBeLessThan(flightLimit / 4)
  })

  test.each([2, 3, 4, 5, 6, 7, 8, 34, 50, 60, 70, 7.1])(
    'accepts only supported archive envelopes during upload (v%i)',
    async (version) => {
      const data = payload(1, version)
      async function* parts() {
        yield data.subarray(0, 63)
        yield data.subarray(63)
      }
      const receipt = receive(parts(), data.length, digest(data), 'sol')
      if ([3, 4, 5, 6, 7].includes(version)) {
        const result = await receipt
        expect(gunzipSync(result.data.compressed)).toEqual(data)
        expect(result.metadata).toEqual({ seed: 1, time: -0 })
      } else await expect(receipt).rejects.toMatchObject({ status: 422 })
    },
  )

  test('checks fragmented headers, final bytes and exact lengths during compression', async () => {
    const data = payload()
    async function* fragmented() {
      for (const byte of data) yield Buffer.from([byte])
      yield Buffer.alloc(0)
    }
    const result = await receive(fragmented(), data.length, digest(data), 'sol')
    expect(result.metadata).toEqual({ seed: 1, time: -0 })
    expect(result.data.size).toBe(data.length)
    expect(gunzipSync(result.data.compressed)).toEqual(data)
    await expect(receive(fragmented(), data.length - 1, digest(data), 'sol')).rejects.toMatchObject(
      { status: 413 },
    )
    data[data.length - 1] = 32
    await expect(receive(fragmented(), data.length, digest(data), 'sol')).rejects.toMatchObject({
      status: 422,
    })
  })

  test('streams a 128 MiB archive at the limit using a reusable source block', async () => {
    const start = Buffer.from(payload().toString().slice(0, -2) + ',"padding":"')
    const end = Buffer.from('"}}')
    const block = Buffer.alloc(64 * 1024, 97)
    async function* archive() {
      yield start
      for (let left = flightLimit - start.length - end.length; left > 0; left -= block.length)
        yield left < block.length ? block.subarray(0, left) : block
      yield end
    }
    const hash = createHash('sha256')
    for await (const chunk of archive()) hash.update(chunk)
    const expected = hash.digest('hex')
    const { data } = await receive(archive(), flightLimit, expected, 'sol')
    expect(data.size).toBe(flightLimit)
    expect(data.digest).toBe(expected)
    expect(data.compressed.length).toBeLessThan(1024 * 1024)
  }, 20000)

  test('requires an explicit owner, validates envelopes and never mixes accounts or modes', async () => {
    const { storage, bucket, close } = testStorage()
    const auth = await signing()
    const server = createServer(
      saveApi({ issuer, origin, storage, authenticate: auth.authenticate(origin) }),
    )
    const url = (await listen(server)) + '/api/saves'
    try {
      const pilot = makeUser(),
        other = makeUser()
      const session = async (user: string) => ({
        Authorization: 'Bearer ' + (await auth.token(origin, user)),
        'X-Player': user,
      })
      const player = await session(pilot)
      const another = await session(other)
      const data = payload()
      const request = randomUUID()
      const tooLarge = await new Promise<number | undefined>((resolve, reject) => {
        const req = httpRequest(
          url + '/sol',
          {
            method: 'PUT',
            headers: { ...player, Origin: origin, 'Content-Length': flightLimit + 1 },
          },
          (response) => {
            response.resume()
            resolve(response.statusCode)
          },
        )
        req.on('error', reject)
        req.end()
      })
      expect(tooLarge).toBe(413)
      const upload = (
        body: Buffer<ArrayBuffer>,
        headers: Record<string, string> = {},
        mode = 'sol',
      ) =>
        fetch(url + '/' + mode, {
          method: 'PUT',
          body,
          headers: {
            ...player,
            Origin: origin,
            'Content-Type': 'application/octet-stream',
            'If-None-Match': '*',
            'X-Save-Digest': digest(body),
            'Idempotency-Key': request,
            ...headers,
          },
        })
      expect((await fetch(url)).status).toBe(401)
      expect((await fetch(url, { headers: { ...player, 'X-Player': other } })).status).toBe(403)
      expect((await fetch(url + '?user=' + other, { headers: player })).status).toBe(404)
      expect((await upload(data, { Origin: 'https://unrelated.example' })).status).toBe(403)
      expect((await upload(data, { 'If-None-Match': 'none' })).status).toBe(428)
      expect((await upload(data, { 'Idempotency-Key': 'invalid' })).status).toBe(400)
      expect((await upload(data, { 'Content-Type': 'text/plain' })).status).toBe(415)
      expect((await upload(data, { 'X-Save-Digest': 'a'.repeat(64) })).status).toBe(422)
      expect((await upload(data, {}, 'sandbox')).status).toBe(422)
      expect((await upload(Buffer.from('{}'))).status).toBe(422)
      expect(bucket.size).toBe(0)
      const response = await upload(data)
      expect(response.status).toBe(200)
      const save = await response.json()
      expect(isSave(save)).toBe(true)
      expect(Object.keys(save).sort()).toEqual(['digest', 'id', 'savedAt', 'seed', 'size', 'time'])
      expect(await (await upload(data)).json()).toEqual(save)
      expect((await upload(payload(2))).status).toBe(409)
      expect((await upload(payload(2), { 'Idempotency-Key': randomUUID() })).status).toBe(409)
      const list = await fetch(url, { headers: player })
      expect(list.headers.get('cache-control')).toContain('no-store')
      expect(await list.json()).toEqual({ sol: [save], unknown: [], sandbox: [] })
      expect(await (await fetch(url, { headers: another })).json()).toEqual({
        sol: [],
        unknown: [],
        sandbox: [],
      })
      expect(await storage.history('other-issuer/' + pilot)).toEqual({
        sol: [],
        unknown: [],
        sandbox: [],
      })
      const path = url + '/sol/' + save.id
      expect((await fetch(path, { headers: another })).status).toBe(404)
      expect((await fetch(url + '/sandbox/' + save.id, { headers: player })).status).toBe(404)
      const copy = await fetch(path, { headers: player })
      expect(copy.headers.get('X-Save-Digest')).toBe(digest(data))
      expect(Buffer.from(await copy.arrayBuffer())).toEqual(data)
      expect(gunzipSync(bucket.get(save.id)!)).toEqual(data)
      bucket.set(save.id, Buffer.from('bad object'))
      const damaged = await fetch(path, { headers: player })
      expect(damaged.status).toBe(503)
      expect(await damaged.text()).toBe('')
    } finally {
      await server[Symbol.asyncDispose]()
      await close()
    }
  }, 20000)

  test('earlier uploads preserve the head and bind retries to the full order and position', async () => {
    const { storage, bucket, objects, retire, close } = testStorage()
    const user = makeUser()
    const owner = issuer + '/' + user
    const server = createServer(
      saveApi({ issuer, origin, storage, authenticate: async (token) => token }),
    )
    const url = (await listen(server)) + '/api/saves'
    const session = { Authorization: 'Bearer ' + user, 'X-Player': user }
    const get = (path = '') => fetch(url + path, { headers: session })
    const put = (revision: number, headers: Record<string, string>, path = '/earlier') => {
      const body = payload(revision)
      return fetch(url + '/sol' + path, {
        method: 'PUT',
        body,
        headers: {
          ...session,
          Origin: origin,
          'Content-Type': 'application/octet-stream',
          'X-Save-Digest': digest(body),
          'Idempotency-Key': randomUUID(),
          ...headers,
        },
      })
    }
    async function receipt(request: Promise<Response>) {
      const response = await request
      expect(response.status).toBe(200)
      const save: unknown = await response.json()
      if (!isSave(save)) throw new Error('Invalid save receipt')
      expect(Object.keys(save).sort()).toEqual(['digest', 'id', 'savedAt', 'seed', 'size', 'time'])
      return save
    }
    try {
      const create = { 'If-None-Match': '*', 'Idempotency-Key': randomUUID() }
      const head = await receipt(put(4, create, ''))
      const match = { 'If-Match': '"' + head.id + '"' }
      const one = { 'X-Save-History': head.id, 'X-Save-Position': '1' }
      const insert = { ...match, ...one }
      expect((await get('/sol/earlier')).status).toBe(405)
      expect((await put(1, { ...one, 'If-None-Match': '*' })).status).toBe(428)
      expect((await put(1, { ...insert, Origin: 'https://other.example' })).status).toBe(403)
      expect((await put(1, { ...insert, 'X-Player': makeUser() })).status).toBe(403)
      expect((await put(1, { ...insert, Authorization: '' })).status).toBe(401)
      expect((await put(1, { ...insert, 'X-Save-Digest': digest(payload(4)) })).status).toBe(422)
      expect((await put(1, { ...match, 'X-Save-Position': '1' })).status).toBe(400)
      expect((await put(1, { ...match, 'X-Save-History': head.id })).status).toBe(400)
      for (const position of ['0', '01', '2', '3', '-1']) {
        expect((await put(1, { ...insert, 'X-Save-Position': position })).status).toBe(400)
      }
      for (const history of [
        'invalid',
        head.id + ',',
        head.id + ', ' + randomUUID(),
        head.id + ',' + head.id,
        [head.id, randomUUID(), randomUUID(), randomUUID()].join(','),
      ]) {
        expect((await put(1, { ...insert, 'X-Save-History': history })).status).toBe(400)
      }
      expect(bucket.size).toBe(1)
      const oldest = await receipt(put(1, insert))
      expect((await put(3, insert)).status).toBe(409)
      expect(bucket.size).toBe(2)
      const middle = await receipt(
        put(3, { ...insert, 'X-Save-History': [head.id, oldest.id].join(',') }),
      )
      const request = {
        ...match,
        'X-Save-History': [head.id, middle.id, oldest.id].join(','),
        'X-Save-Position': '2',
        'Idempotency-Key': randomUUID(),
      }
      const reordered = { ...request, 'X-Save-History': [head.id, oldest.id, middle.id].join(',') }
      expect((await put(2, reordered)).status).toBe(409)
      const earlier = await receipt(put(2, request))
      expect(await (await get()).json()).toEqual({
        sol: [head, middle, earlier],
        sandbox: [],
        unknown: [],
      })
      expect((await get('/sol/' + oldest.id)).status).toBe(404)
      expect(Buffer.from(await (await get('/sol/' + earlier.id)).arrayBuffer())).toEqual(payload(2))
      expect(await receipt(put(4, create, ''))).toEqual(head)
      expect(await receipt(put(2, request))).toEqual(earlier)
      expect((await put(2, reordered)).status).toBe(409)
      expect((await put(2, { ...request, 'X-Save-Position': '1' })).status).toBe(409)
      expect((await put(2, request, '')).status).toBe(409)
      expect((await put(5, request)).status).toBe(409)
      expect(bucket.size).toBe(4)
      const fresh = await receipt(put(5, match, ''))
      expect(await (await get()).json()).toEqual({
        sol: [fresh, head, middle],
        sandbox: [],
        unknown: [],
      })
      const putObject = objects.put
      vi.spyOn(objects, 'put').mockImplementationOnce(async (id, bytes) => {
        await putObject(id, bytes)
        await retire(owner)
      })
      const late = {
        'If-Match': '"' + fresh.id + '"',
        'X-Save-History': [fresh.id, head.id, middle.id].join(','),
        'X-Save-Position': '1',
      }
      expect((await put(6, late)).status).toBe(401)
      expect((await put(6, late)).status).toBe(401)
    } finally {
      await server[Symbol.asyncDispose]()
      await close()
    }
  })

  test('the receipt bounds the device date even if the server clock moves back during upload', async () => {
    const { storage, objects, close } = testStorage()
    const user = makeUser()
    const server = createServer(
      saveApi({ issuer, origin, storage, authenticate: async (token) => token }),
    )
    const url = (await listen(server)) + '/api/saves'
    const body = payload()
    const headers = { Authorization: 'Bearer ' + user, 'X-Player': user }
    const request = randomUUID()
    const put = (date: string) =>
      fetch(url + '/sol', {
        method: 'PUT',
        body,
        headers: {
          ...headers,
          Origin: origin,
          'Content-Type': 'application/octet-stream',
          'If-None-Match': '*',
          'X-Save-Digest': digest(body),
          'X-Save-Date': date,
          'Idempotency-Key': request,
        },
      })
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    const write = objects.put
    vi.spyOn(objects, 'put').mockImplementationOnce(async (id, data) => {
      await write(id, data)
      clock.mockReturnValue(now - 1000)
    })
    try {
      const saved = await (await put(String(now + 60000))).json()
      expect(isSave(saved)).toBe(true)
      expect(saved.sourceSavedAt).toBe(now - 1000)
      for (const sourceSavedAt of [now, 0, -1, 0.5, 'unknown'])
        expect(isSave({ ...saved, sourceSavedAt })).toBe(false)
      expect(await (await put('unknown')).json()).toEqual(saved)
      expect(await (await fetch(url, { headers })).json()).toEqual({
        sol: [saved],
        unknown: [],
        sandbox: [],
      })
    } finally {
      clock.mockRestore()
      await server[Symbol.asyncDispose]()
      await close()
    }
  })

  test('concurrent first writes, retries, stale parents, failed uploads and retention', async () => {
    const { storage, objects, close } = testStorage()
    const owner = makeUser()
    const propose = async (
      n: number,
      parent: string | null = null,
      request: string = randomUUID(),
    ) => {
      const data = payload(n)
      return storage.save(
        owner,
        { parent, mode: 'sol', request, time: 0, seed: 1 },
        await packFlight([data]),
      )
    }
    try {
      const [one, two] = await Promise.all([propose(1), propose(2)])
      expect([one, two].filter(Boolean)).toHaveLength(1)
      const first = (one ?? two)!
      const request = randomUUID()
      const [next, retry] = await Promise.all([
        propose(3, first.id, request),
        propose(3, first.id, request),
      ])
      expect(next).toBeTruthy()
      expect(retry).toEqual(next)
      await expect(propose(4, first.id, request)).resolves.toBeNull()
      vi.spyOn(objects, 'put').mockRejectedValueOnce(new Error('storage interrupted'))
      await expect(propose(4, next!.id)).rejects.toThrow('interrupted')
      expect((await storage.history(owner)).sol).toEqual([next, first])
      const third = (await propose(4, next!.id))!
      const fourth = (await propose(5, third.id))!
      expect((await storage.history(owner)).sol).toEqual([fourth, third, next])
      expect(await storage.read(owner, 'sol', first.id)).toBeNull()
      expect((await storage.read(owner, 'sol', third.id))?.data).toEqual(payload(4))
    } finally {
      await close()
    }
  }, 20000)

  test.each(['empty', 'occupied', 'earlier'])(
    'two devices racing to save publish one flight (%s)',
    async (slot) => {
      const { storage, objects, close } = testStorage()
      const owner = makeUser()
      const save = async (revision: number, parent: string | null, request = randomUUID()) =>
        storage.save(
          owner,
          {
            mode: 'sol',
            seed: 1,
            time: 0,
            parent,
            request,
            ...(slot === 'earlier' && parent && { earlier: { history: parent, position: 1 } }),
          },
          await packFlight([payload(revision)]),
        )
      const writes: ReturnType<typeof save>[] = []
      let release!: () => void
      const uploaded = new Promise<void>((resolve) => {
        release = resolve
      })
      try {
        const prior = slot === 'empty' ? [] : [(await save(1, null))!]
        const parent = prior[0]?.id ?? null
        // Both clients must get past the optimistic history check before either
        // can publish. Only the comparison inside the write transaction can win.
        const put = objects.put
        const uploads: string[] = []
        vi.spyOn(objects, 'put').mockImplementation(async (id, bytes) => {
          await put(id, bytes)
          uploads.push(id)
          if (uploads.length === 2) release()
          await uploaded
        })
        const device = (revision: number) => {
          const request = randomUUID()
          return { data: payload(revision), send: () => save(revision, parent, request) }
        }
        const a = device(2)
        const b = device(3)
        const send = () => {
          writes.push(a.send(), b.send())
          return Promise.all(writes)
        }
        const [first, second] = await (parent ? raceSaves(owner, send) : send())
        const winner = (first ?? second)!
        expect(winner).toBeTruthy()
        expect(first ? second : first).toBeNull()
        expect((await storage.history(owner)).sol).toEqual(
          slot === 'earlier' ? [...prior, winner] : [winner, ...prior],
        )
        const [saved, rejected] = first ? [a, b] : [b, a]
        expect((await storage.read(owner, 'sol', winner.id))?.data).toEqual(saved.data)
        expect(uploads).toContain(winner.id)
        const unlisted = uploads.find((id) => id !== winner.id)
        expect(unlisted).toBeDefined()
        expect(await storage.read(owner, 'sol', unlisted!)).toBeNull()
        await expect(saved.send()).resolves.toEqual(winner)
        await expect(rejected.send()).resolves.toBeNull()
        expect(uploads).toHaveLength(2)
      } finally {
        // If one upload failed, its peer can still be waiting at the barrier.
        release()
        await Promise.allSettled(writes)
        await close()
      }
    },
  )

  test('private bucket adapter round-trips compressed bytes over the S3 transport', async () => {
    let saved: Buffer | undefined
    const paths: string[] = []
    let authenticated = true
    const endpoint = createServer(async (req, res) => {
      paths.push(req.method + ' ' + req.url!.split('?')[0])
      authenticated &&= !!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')
      if (req.method === 'PUT') {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk)
        saved = Buffer.concat(chunks)
        res.end()
      } else if (req.method === 'GET' && saved) {
        res.writeHead(200, { 'Content-Length': saved.length })
        res.end(saved)
      } else if (req.method === 'DELETE') {
        saved = undefined
        res.writeHead(204)
        res.end()
      } else {
        res.writeHead(404)
        res.end()
      }
    })
    const bucket = privateBucket('test-bucket', {
      endpoint: await listen(endpoint),
      forcePathStyle: true,
      region: 'auto',
      maxAttempts: 1,
      credentials: { accessKeyId: 'fixture', secretAccessKey: 'fixture' },
    })
    try {
      const data = payload(),
        id = randomUUID()
      await bucket.objects.put(id, data)
      expect(await bucket.objects.get(id)).toEqual(data)
      await bucket.objects.remove(id)
      expect(saved).toBeUndefined()
      expect(authenticated).toBe(true)
      expect(paths).toEqual(
        ['PUT', 'GET', 'DELETE'].map((m) => m + ' /test-bucket/flights/v1/' + id + '.gz'),
      )
    } finally {
      bucket.close()
      await endpoint[Symbol.asyncDispose]()
    }
  })
})
