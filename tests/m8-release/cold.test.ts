import { expect, it, vi } from 'vitest'
import { collectDelivery, timings } from '../../tools/perf/release/browser'
import { coldProfile, type Resource, type ResponseBytes } from '../../tools/perf/release/cold'

function sample() {
  const resources: Resource[] = [
    '/play',
    '/assets/index-a.js',
    '/assets/boot-b.js',
    '/assets/boot-c.css',
    '/assets/render-d.js',
    '/assets/decode.worker-e.js',
    '/assets/stars.worker-f.js',
    '/catalogue/hyg-4.4.bin',
    '/worlds/earth/day-4096.webp',
    '/worlds/earth/lights-4096.bin',
    '/worlds/earth/cloud.webp',
    '/worlds/earth/day-8192.webp',
    '/craft.bin',
  ].map((path, i) => ({
    path,
    source: path.startsWith('/worlds/') ? '/assets/decode.worker-e.js' : '/play',
    start: i < 11 ? i : i === 11 ? 6000 : 6001,
    end: i < 11 ? i + 1 : 6300,
    serviceWorker: false,
    encoded: 1000,
    transfer: 1300,
    decoded: 2000,
    timingStatus: 200,
  }))
  const responses: ResponseBytes[] = resources.map(({ path, start }) => ({
    path,
    received: start + 1,
    status: 200,
    gzip: true,
    conditional: false,
    body: 1000,
    wire: 1500,
    expected: 2000,
  }))
  return { resources, responses }
}

it('keeps navigation on the page clock and still rejects a negative start', () => {
  const { resources, responses } = sample()
  const location = new URL('http://127.0.0.1:4173/play')
  vi.stubGlobal('location', location)
  vi.stubGlobal('performance', {
    get timeOrigin() {
      throw new Error('The page clock must not be sampled again')
    },
    getEntries: () => [
      {
        entryType: 'navigation',
        name: location.href,
        startTime: 0,
        responseEnd: 145.12,
        encodedBodySize: 1000,
        decodedBodySize: 2000,
        transferSize: 1300,
      },
    ],
  })
  try {
    resources[0] = timings(null)[0]!
    expect(resources[0]).toMatchObject({ start: 0, end: 145.12 })
    expect(coldProfile(6000, resources, responses, false).delivery).toBe('pass')
    resources[0].start = -0.02
    expect(() => coldProfile(6000, resources, responses, false)).toThrow(
      'Invalid resource timing /play',
    )
  } finally {
    vi.unstubAllGlobals()
  }
})

it('translates worker fetches to the page clock without completing pending responses', () => {
  const location = new URL('http://127.0.0.1:4173/assets/decode.worker-a.js')
  vi.stubGlobal('location', location)
  vi.stubGlobal('performance', {
    timeOrigin: 1250,
    getEntries: () =>
      [5, 0].map((responseEnd) => ({
        entryType: 'resource',
        name: location.origin + '/worlds/earth/cloud.webp',
        startTime: 2,
        responseEnd,
      })),
  })
  try {
    expect(timings(1000)).toMatchObject([
      { source: location.pathname, start: 252, end: 255 },
      { source: location.pathname, start: 252, end: 0 },
    ])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('counts an in-flight worker promotion in full and separates subsequent streaming', () => {
  const { resources, responses } = sample()
  responses[11]!.wire += 15_000_000 - 12 * 1500
  expect(coldProfile(6000, resources, responses, false)).toMatchObject({
    delivery: 'pass',
    wireBytes: 15_000_000,
    softwareTime: 'within target',
    compressedBytes: 12_000,
    transferSize: 15_600,
    streamed: [{ path: '/craft.bin' }],
  })
  responses[11]!.wire++
  expect(coldProfile(6000.1, resources, responses, false)).toMatchObject({
    delivery: 'fail',
    softwareTime: 'fail',
    native: 'unknown',
  })
})

it('rejects cached, mismatched, missing or incomplete transfers and interrupted starts', () => {
  for (const patch of [
    { transfer: 0 },
    { serviceWorker: true },
    { encoded: 999 },
    { end: 0 },
    { end: 6001 },
    { source: '/play' },
    { start: NaN },
    { decoded: 1999 },
    { timingStatus: 304 },
    { end: 1 },
  ]) {
    const { resources, responses } = sample()
    Object.assign(resources[10]!, patch)
    expect(() => coldProfile(6000, resources, responses, false)).toThrow()
  }
  for (const patch of [{ conditional: true }, { gzip: false }, { status: 304 }, { wire: 999 }]) {
    const { resources, responses } = sample()
    Object.assign(responses[0]!, patch)
    expect(() => coldProfile(6000, resources, responses, false)).toThrow()
  }
  const { resources, responses } = sample()
  expect(() => coldProfile(6000, resources, responses, true)).toThrow()
  expect(() => coldProfile(0, resources, responses, false)).toThrow()
  resources.splice(8, 1)
  expect(() => coldProfile(6000, resources, responses, false)).toThrow()
  responses.splice(8, 1)
  expect(() => coldProfile(6000, resources, responses, false)).toThrow()
})

function promoted() {
  const { resources, responses } = sample()
  const path = '/worlds/earth/lights-8192.bin'
  const lights = { ...resources[11]!, path, start: 6301, end: 6550 }
  responses.push({ ...responses[11]!, path, received: 6302 })
  return { resources, responses, lights }
}

it('bounds the wait for the last map response before worker evaluation', async () => {
  const { resources, responses, lights } = promoted()
  const last = responses.pop()!
  const read = vi.fn(async () => ({ resources: [...resources, lights], interrupted: false }))
  await expect(collectDelivery(responses, read, 100)).rejects.toThrow(
    'Waiting for request ' + last.path,
  )
  responses.push({ ...last, status: 0 })
  await expect(collectDelivery(responses, read, 100)).rejects.toThrow(
    'Waiting for response ' + last.path,
  )
  expect(read).not.toHaveBeenCalled()
})

it('refreshes both timelines for a late map and a request during collection', async () => {
  const { resources, responses, lights } = promoted()
  const detail = { ...resources[12]!, path: '/earth-detail.bin' }
  let reads = 0
  const result = await collectDelivery(responses, async () => {
    reads++
    if (reads === 1) return { resources, interrupted: false }
    if (reads === 2) responses.push({ ...responses[12]!, path: detail.path })
    return { resources: [...resources, lights, detail], interrupted: false }
  })
  expect(reads).toBe(3)
  const profile = coldProfile(6000, result.resources, responses, result.interrupted)
  expect(profile.initial).toHaveLength(12)
  expect(profile.streamed.map((r) => r.path)).toEqual(['/craft.bin', detail.path, lights.path])
})

it('requires decoder timings and distinct transfers while retaining shared uses', async () => {
  const { resources, responses, lights } = promoted()
  const icon = { ...resources[0]!, path: '/horizon.svg' }
  const row = { ...responses[0]!, path: icon.path }
  responses.push(row, { ...row })
  let reads = 0
  const result = await collectDelivery(responses, async () => {
    reads++
    const maps = reads === 1 ? { ...lights, source: '/play' } : lights
    const icons = [icon, { ...icon, transfer: 0 }]
    if (reads !== 2) icons.push({ ...icon })
    return { resources: [...resources, maps, ...icons], interrupted: false }
  })
  expect(reads).toBe(3)
  expect(result.resources).toHaveLength(responses.length + 1)
  expect(coldProfile(6000, result.resources, responses, false).initial).toHaveLength(14)
})

it('counts the cold icon transfer once when the favicon later reuses the CSS image', () => {
  const { resources, responses } = sample()
  const icon = { ...resources[0]!, path: '/horizon.svg', start: 10, end: 20 }
  const favicon = { ...icon, start: 100, end: 101, transfer: 0 }
  const row = { ...responses[0]!, path: icon.path }
  const profile = coldProfile(6000, [...resources, icon, favicon], [...responses, row], false)
  expect(profile.initial.filter((r) => r.path === icon.path)).toHaveLength(1)
  expect(profile.wireBytes).toBe(13 * 1500)
  expect(() => coldProfile(6000, [...resources, favicon], responses, false)).toThrow()
  expect(() =>
    coldProfile(6000, [...resources, icon, favicon], [...responses, row, row], false),
  ).toThrow('Missing resource timing')
  for (const patch of [
    { decoded: 1999 },
    { serviceWorker: true },
    { source: '/worker.js' },
    { timingStatus: 304 },
    { end: 0 },
  ]) {
    expect(() =>
      coldProfile(6000, [...resources, icon, { ...favicon, ...patch }], [...responses, row], false),
    ).toThrow()
  }
})

it('propagates a failed worker read immediately and retains interrupted evidence', async () => {
  const { resources, responses } = promoted()
  let reads = 0
  await expect(
    collectDelivery(responses, async () => {
      reads++
      throw Error('Worker evaluation failed')
    }),
  ).rejects.toThrow('Worker evaluation failed')
  expect(reads).toBe(1)
  const result = await collectDelivery(responses, async () => ({
    resources,
    interrupted: true,
  }))
  expect(() => coldProfile(6000, result.resources, responses, result.interrupted)).toThrow(
    'Invalid opening',
  )
})
