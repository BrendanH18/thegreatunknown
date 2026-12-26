import assert from 'node:assert/strict'
import { installFiles } from '../host-build.ts'
import { importReport, score } from '../../src/diagnostics/report'

export function permitted(method: string, address: string, origin: string) {
  const url = new URL(address)
  if (method !== 'GET' || url.origin !== origin || url.username || url.password) return false
  return (
    url.protocol === 'blob:' ||
    url.pathname + url.search === '/?selftest' ||
    (!url.search &&
      (url.pathname === '/horizon.svg' ||
        installFiles.has(url.pathname) ||
        url.pathname === '/catalogue/hyg-4.4.bin' ||
        url.pathname === '/catalogue/bright-4.4.bin' ||
        url.pathname === '/earth-detail.bin' ||
        url.pathname === '/craft.bin' ||
        /^\/(assets\/[\w.-]+\.(js|css)|worlds\/earth\/[\w.-]+)$/.test(url.pathname)))
  )
}

export const size = { width: 320, height: 480 }

export function nativeReport(
  json: string,
  expected: { sha: string; browser: string; version: string; backend: string | null },
) {
  const data = importReport(json, { sha: expected.sha, scenarioVersion: 2 })
  assert.equal(data.scenario, 'native')
  assert.deepEqual(data.owner, {
    device: 'boat',
    os: 'linux',
    browser: expected.browser,
    version: expected.version,
    attested: true,
    normalPower: false,
  })
  const verdict = score(data)
  const r = data.result
  if (typeof r === 'string') {
    assert.ok(data.interruption)
    assert.equal(data.manualConfirmed, false)
    assert.equal(verdict.workload, 'unknown')
    assert.ok(!('descriptive' in verdict))
    return data
  }
  assert.equal(data.interruption, undefined)
  assert.equal(data.manualConfirmed, true)
  assert.ok(data.calibration)
  assert.equal(r.routeComplete, true)
  assert.equal(r.issue, null)
  assert.equal(r.width, size.width)
  assert.equal(r.height, size.height)
  assert.equal(r.backend, expected.backend)
  assert.ok(r.simulationP95 >= 0 && r.submissionP95 >= 0 && r.longestMs >= r.intervalP95)
  assert.ok(r.gpuP95 === -1 || (r.gpuP95 >= 0 && r.gpuSamples * 100 >= r.frames * 95))
  assert.ok('descriptive' in verdict && verdict.descriptive && !('workload' in verdict))
  return data
}

export function requireCompletion(data: ReturnType<typeof nativeReport>) {
  assert.ok(
    data.manualConfirmed && typeof data.result !== 'string',
    `No completed manual flight (${data.interruption ?? 'unconfirmed'}). Workload unknown.`,
  )
}
