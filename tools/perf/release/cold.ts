import assert from 'node:assert/strict'

export interface ResponseBytes {
  path: string
  received: number
  status: number
  gzip: boolean
  conditional: boolean
  body: number
  expected: number
  wire: number
}

export interface Resource {
  path: string
  source: string
  start: number
  end: number
  encoded: number
  decoded: number
  timingStatus: number | undefined
  transfer: number
  serviceWorker: boolean
}

const opening = [
  /^\/play$/,
  /^\/assets\/index-.*\.js$/,
  /^\/assets\/boot-.*\.js$/,
  /^\/assets\/boot-.*\.css$/,
  /^\/assets\/render-.*\.js$/,
  /^\/assets\/decode\.worker-.*\.js$/,
  /^\/assets\/stars\.worker-.*\.js$/,
  /^\/catalogue\/hyg-4\.4\.bin$/,
  /^\/worlds\/earth\/day-4096\.webp$/,
  /^\/worlds\/earth\/lights-4096\.bin$/,
  /^\/worlds\/earth\/cloud\.webp$/,
]

// Join by request, not URL totals. The isolated server sees worker traffic and
// actual HTTP headers. Resource Timing normally estimates headers at 300 B.
export function coldProfile(
  readyMs: number,
  timings: Resource[],
  responses: ResponseBytes[],
  interrupted: boolean,
) {
  assert.ok(!interrupted && Number.isFinite(readyMs) && readyMs > 0, 'Invalid opening')
  const remaining = [...responses]
  const initial = []
  const streamed = []
  for (const resource of timings.toSorted((a, b) => a.start - b.start)) {
    const { path, source, start, end, encoded, transfer, serviceWorker } = resource
    assert.ok(
      !serviceWorker &&
        (resource.timingStatus === undefined || resource.timingStatus === 200) &&
        Number.isFinite(start) &&
        start >= 0 &&
        Number.isFinite(end) &&
        end > 0 &&
        // Chromium can expose a worker module's start as the time it
        // became available to the page, after its own fetch completed.
        (end >= start || /\.worker-.*\.js$/.test(path)),
      'Invalid resource timing ' + path,
    )
    // Firefox can coalesce the CSS image and favicon. Chrome and Edge can
    // reuse the image after it finishes. Count the full transfer below and
    // require a matching one from this page even for a zero-byte reuse.
    if (
      path === '/horizon.svg' &&
      transfer === 0 &&
      timings.some(
        (r) =>
          r.path === path &&
          r.source === source &&
          r.encoded === encoded &&
          r.decoded === resource.decoded &&
          r.transfer > 0 &&
          r.start <= end &&
          r.start <= readyMs,
      )
    )
      continue
    const i = remaining.findIndex((r) => r.path === path)
    assert.ok(i >= 0, 'Missing cold response ' + path)
    const response = remaining.splice(i, 1)[0]!
    assert.ok(
      !response.conditional &&
        response.status === 200 &&
        response.gzip &&
        Number.isSafeInteger(encoded) &&
        encoded > 0 &&
        encoded === response.body &&
        response.expected > 0 &&
        resource.decoded === response.expected &&
        Number.isSafeInteger(transfer) &&
        transfer >= encoded &&
        Number.isSafeInteger(response.wire) &&
        response.wire > encoded,
      'Cached or incomplete transfer ' + path,
    )
    const row = { ...resource, ...response }
    if (start > readyMs && end > readyMs) {
      streamed.push(row)
      continue
    }
    assert.doesNotMatch(path, /^\/(?:v1\.r32f|lens\.bin|assets\/(?:diagnostics|observatory)-)/)
    if (path.startsWith('/worlds/earth/')) assert.match(source, /^\/assets\/decode\.worker-/)
    initial.push(row)
  }
  assert.equal(remaining.length, 0, 'Missing resource timing ' + remaining[0]?.path)
  for (const pattern of opening)
    assert.ok(
      initial.some((r) => pattern.test(r.path) && r.end <= readyMs),
      'Missing ' + pattern,
    )
  const wireBytes = initial.reduce((sum, r) => sum + r.wire, 0)
  return {
    readyMs,
    wireBytes,
    compressedBytes: initial.reduce((sum, r) => sum + r.body, 0),
    transferSize: initial.reduce((sum, r) => sum + r.transfer, 0),
    delivery: wireBytes <= 15_000_000 ? 'pass' : 'fail',
    softwareTime: readyMs <= 6000 ? 'within target' : 'fail',
    native: 'unknown',
    initial,
    streamed,
  }
}
