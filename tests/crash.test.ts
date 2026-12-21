import { spawnSync } from 'node:child_process'
import { afterEach, expect, test, vi } from 'vitest'
import { browserReport } from '../src/cloud/crash.ts'
import { publicDsn } from '../src/core/crash.ts'
import { serverReport, serverReporter } from '../tools/cloud/crash.ts'

const key = '0123456789abcdef0123456789abcdef'
const dsn = 'https://' + key + '@o123.ingest.us.sentry.io/1234567890123456'
const release = 'abc12345'.repeat(5)
const origin = 'https://thegreatunknown.space'
const privateData = 'SECRET-user@example.com'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('only a public Sentry project URL can grant a connection or enable a reporter', () => {
  expect(publicDsn(dsn)).toEqual({
    dsn,
    origin: 'https://o123.ingest.us.sentry.io',
    endpoint:
      'https://o123.ingest.us.sentry.io/api/1234567890123456/envelope/?sentry_version=7&sentry_key=' +
      key,
  })
  expect(publicDsn(dsn.replace('.us.', '.'))).toBeDefined()
  for (const raw of [
    undefined,
    '',
    '  ',
    'not a DSN',
    dsn.replace('https:', 'http:'),
    dsn.replace('@', ':secret@'),
    dsn.replace('.io/', '.io:8080/'),
    dsn.replace('.io/', '.io.example/'),
    dsn.replace('/123', '/prefix/123'),
    dsn.replace(key, 'sentry_auth_token'),
    dsn + '?token=x',
    dsn + '#test',
    dsn + '"><script>',
    dsn + '1'.repeat(512),
  ]) {
    expect(publicDsn(raw)).toBeUndefined()
    expect(serverReporter(raw ? { SENTRY_DSN: raw } : {})).toBeUndefined()
  }
})

test('keep only bounded, built game frames and replace any user-derived exception details', () => {
  const file = '/assets/flight-fmB_0123.js'
  const result = browserReport(
    {
      type: undefined,
      event_id: privateData,
      message: privateData,
      user: { email: privateData },
      breadcrumbs: [{ message: privateData }],
      extra: { save: privateData },
      request: { data: privateData, headers: { authorization: privateData }, url: privateData },
      contexts: { trace: { trace_id: privateData, span_id: privateData } },
      exception: {
        values: [
          {
            value: privateData,
            type: privateData,
            mechanism: { type: privateData, data: { detail: privateData } },
            stacktrace: {
              frames: [
                { filename: 'https://clerk.example' + file },
                { filename: origin + '.example' + file },
                { filename: origin + '/play?token=' + privateData },
                { filename: origin + '/assets/../../' + privateData },
                { filename: origin + '/assets/SECRET-aBcde123.js' },
                {
                  filename: origin + file + '?token=' + privateData + '#' + privateData,
                  function: privateData,
                  context_line: privateData,
                  lineno: 42,
                  colno: 16,
                },
                { filename: origin + file, lineno: -2, colno: Infinity },
              ],
            },
          },
          { type: privateData, value: privateData },
        ],
      },
    },
    origin,
    release,
    (path) => path === file,
  )
  expect(JSON.stringify(result)).not.toContain('SECRET')
  expect(result?.event_id).toMatch(/^[a-f0-9]{32}$/)
  expect(result?.release).toBe(release)
  expect(result?.exception?.values).toEqual([
    {
      value: 'Flight error',
      type: 'Error',
      mechanism: { type: 'onerror', handled: false },
      stacktrace: {
        frames: [
          { filename: file, lineno: 42, colno: 16, in_app: true },
          { filename: file, in_app: true },
        ],
      },
    },
  ])
  expect(
    browserReport({ type: undefined, message: privateData }, origin, release, () => false),
  ).toBeNull()
})

test('server frames use only known source paths and never serialize arbitrary data', () => {
  const error = Object.assign(new TypeError(privateData), {
    request: { headers: { Authorization: privateData } },
    save: privateData,
  })
  error.stack = [
    'TypeError: ' + privateData,
    '    at ' + privateData + ' (file:///app/tools/cloud/api.ts:13:2)',
    '    at /secrets/' + privateData + '/node_modules/driver/customer.ts:1:2',
    '    at file:///home/' + privateData + '/tools/host.ts:49:17',
  ].join('\n')
  const event = serverReport(error, 'saves', release)
  expect(JSON.stringify(event)).not.toContain('SECRET')
  expect(event.exception.values[0]?.stacktrace.frames).toEqual([
    { filename: 'tools/host.ts', lineno: 49, colno: 17, in_app: true },
    { filename: 'tools/cloud/api.ts', lineno: 13, colno: 2, in_app: true },
  ])
  expect(event.level).toBe('error')
  expect(event.exception.values[0]?.type).toBe('TypeError')
  expect(
    serverReport({ name: privateData, stack: privateData }, 'process', privateData),
  ).not.toHaveProperty('release')
})

test('the server posts a fresh exception envelope, limits bursts and tolerates transport failure', async () => {
  const deadline = vi.spyOn(AbortSignal, 'timeout')
  const response = new Response('{}')
  const cancel = vi.spyOn(response.body!, 'cancel')
  const post = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response)
    .mockRejectedValue(new Error(privateData))
  vi.stubGlobal('fetch', post)
  const send = serverReporter({
    SENTRY_DSN: dsn,
    RAILWAY_GIT_COMMIT_SHA: release,
    SENTRY_AUTH_TOKEN: privateData,
  })
  await send!(new Error(privateData), 'cleanup')
  await send!(new Error(privateData), 'saves')
  expect(post).toHaveBeenCalledTimes(1)
  expect(deadline).toHaveBeenCalledExactlyOnceWith(2000)
  expect(cancel).toHaveBeenCalledOnce()
  const [url, request] = post.mock.calls[0]!
  expect(url).toBe(publicDsn(dsn)?.endpoint)
  expect(request?.signal).toBe(deadline.mock.results[0]!.value)
  expect(request).toMatchObject({
    method: 'POST',
    headers: { 'Content-Type': 'application/x-sentry-envelope' },
    redirect: 'error',
  })
  expect(JSON.stringify(request)).not.toContain('SECRET')
  const [header, item, event] = String(request?.body)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  expect(header.event_id).toBe(event.event_id)
  expect(item).toEqual({ type: 'event' })
  expect(event).toMatchObject({ release, level: 'error', platform: 'node' })
  await expect(send!(privateData, 'process')).resolves.toBeUndefined()
  expect(post).toHaveBeenCalledTimes(2)
})

test('fatal server startup failures report once and still exit nonzero', () => {
  // The child has no real credentials. Intercept its POST before importing the server.
  const stub = 'globalThis.fetch = async (_,opts)=>{console.log(opts.body);return new Response()}'
  const result = spawnSync(
    process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(stub), 'tools/cloud/server.ts'],
    {
      encoding: 'utf8',
      timeout: 5000,
      env: { SENTRY_DSN: dsn, RAILWAY_GIT_COMMIT_SHA: release, CLERK_PUBLISHABLE_KEY: privateData },
    },
  )
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Fatal server error')
  expect(result.stderr + result.stdout).not.toContain('SECRET')
  const lines = result.stdout.trim().split('\n')
  expect(lines).toHaveLength(3)
  expect(JSON.parse(lines[2]!)).toMatchObject({ release, level: 'fatal', platform: 'node' })
})
