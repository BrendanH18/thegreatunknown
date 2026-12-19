/* global window */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const out = 'artifacts/w2/admission-r2'
const outDir = out + '-site'
const input = 'tools/admission/index.html'
await mkdir(out, { recursive: true })
await build({ configFile: false, build: { outDir, rolldownOptions: { input } } })
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4196, strictPort: true },
})
async function check(browser, backend) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = [],
    frames = []
  page.on('pageerror', (e) => {
    log(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (['error', 'warning'].includes(m.type())) log(m.text())
  })
  await page.goto('http://127.0.0.1:4196/' + input + '?' + backend)
  await page.waitForFunction(() => !!window.fixture)
  let reference
  async function frame(label, options = {}, capture = false) {
    const stats = await page.evaluate((o) => window.fixture.draw(o), options)
    frames.push({ label, ...stats })
    assert.equal(stats.backend, backend)
    if (capture) {
      log(label, JSON.stringify(stats))
      const path = out + '/' + backend + '-' + label + '.png'
      const pixels = await page.locator('canvas').screenshot({ path })
      if (label === 'hero') reference = pixels
      if (label.startsWith('settled') || label.startsWith('warm-return'))
        assert.ok(reference.equals(pixels), 'Changed return view')
    }
    return stats
  }
  const ready = () => page.waitForFunction(() => window.fixture.status() === 'ready')
  const low = { preset: 'low', width: 640 }
  const cold = await frame('cold')
  assert.ok(cold.reservedBytes > 220 * 1024 ** 2)
  await ready()
  const hero = await frame('hero', {}, true)
  assert.equal(hero.writes.length, 3)
  assert.equal(hero.mapUploadBytes, 176160768)
  assert.equal(hero.reservedBytes, 0)
  assert.equal(hero.beltTextureBytes, 65536)
  assert.equal(hero.textureBytes, cold.reservedBytes + hero.skyTextureBytes + hero.beltTextureBytes)
  assert.equal(hero.targetBytes, 800 * 450 * 64 + 2 * 1024 ** 2)
  const seat = await frame('seat', { position: 'seat' }, true)
  assert.equal(seat.textureBytes - hero.textureBytes, seat.cockpitTextureBytes)
  let previous
  for (let trip = 0; trip < 3; trip++) {
    const loads = 1 + trip * 3
    // Rotate away, turn back part way, reverse and return. Sample the
    // same clock as the unit tests, independent of software GPU speed.
    for (const [label, turn, elapsedMs] of [
      ['turn', 0.2, 100],
      ['rear', 1, 250],
      ['hold', 1, [200, 800, 3000][trip]],
      ['partial', 0.15, 200],
      ['reverse', 1, 180],
      ['returning', 0.1, 160],
      ['warm-return', 0, 70],
    ]) {
      const warm = await frame(label + '-' + trip, { turn, elapsedMs }, trip === 0 || turn === 0)
      assert.equal(warm.earthDetail, 'full')
      assert.equal(warm.earthLoads, loads)
      assert.equal(warm.earthReleases, loads - 1)
      assert.equal(warm.mapUploadBytes, 0)
      assert.equal(warm.reservedBytes, 0)
    }
    const swap = await frame('switch-' + trip, low, trip === 0)
    assert.ok(swap.overlapBytes && swap.storageOverBudget)
    assert.equal(swap.textureBytes, seat.textureBytes)
    await ready()
    const compact = await frame('compact-' + trip, low, trip === 0)
    assert.ok(!compact.storageOverBudget && compact.textureBytes < 70 * 1024 ** 2)
    assert.equal(compact.reservedBytes, 0)
    const away = { ...low, width: 320, turn: 1 }
    await frame('away-' + trip, away, trip === 0)
    const held = await frame('held-' + trip, { ...away, elapsedMs: 4990 })
    assert.equal(held.earthDetail, 'compact')
    const retired = await frame('retired-' + trip, { ...away, elapsedMs: 20 })
    assert.equal(retired.earthDetail, 'none')
    const far = await frame('far-' + trip, { ...low, position: 'far' }, trip === 0)
    assert.equal(far.earth.status, 'disposed')
    assert.equal(
      far.textureBytes,
      seat.cockpitTextureBytes + hero.skyTextureBytes + hero.beltTextureBytes,
    )
    const revisit = await frame('revisit-' + trip, low, true)
    assert.equal(revisit.mapUploadBytes, 0)
    assert.equal(revisit.earthDetail, 'compact')
    await ready()
    const returned = await frame('returned-' + trip, low, trip === 0)
    assert.equal(returned.mapUploadBytes, 50331648)
    const promoting = await frame('promote-' + trip, {}, trip === 0)
    assert.ok(promoting.overlapBytes && !promoting.storageOverBudget)
    await ready()
    const dawn = await frame('dawn-' + trip, {}, trip === 0)
    assert.equal(dawn.mapUploadBytes, hero.mapUploadBytes)
    const stable = await frame('settled-' + trip, {}, true)
    assert.equal(stable.frameUploadBytes, 0)
    assert.equal(stable.mapUploadBytes, 0)
    assert.ok(stable.uploadMisses > 0 && stable.peakUploadBytes > stable.uploadLimitBytes)
    const counts = [stable.resourceBytes, stable.allocations, stable.three]
    if (previous) assert.deepEqual(counts, previous)
    previous = counts
  }
  // Stay on High for a real eviction too. Capture the first view before
  // either decode completes and the compact surface during promotion.
  await frame('long-turn', { turn: 1 })
  const expired = await frame('long-hold', { turn: 1, elapsedMs: 5100 })
  assert.equal(expired.earthDetail, 'none')
  const fresh = await frame('high-revisit', {}, true)
  assert.equal(fresh.earthDetail, 'compact')
  assert.equal(fresh.mapUploadBytes, 0)
  await ready()
  const interim = await frame('high-interim', {}, true)
  assert.ok(interim.overlapBytes && interim.mapUploadBytes === 50331648)
  await ready()
  const full = await frame('high-full', {}, true)
  assert.equal(full.mapUploadBytes, hero.mapUploadBytes)
  const again = await frame('settled-high', {}, true)
  assert.deepEqual([again.resourceBytes, again.allocations, again.three], previous)
  const denied = await frame('denied', { position: 'denied' }, true)
  assert.equal(denied.surfaceFallback, 'plate')
  assert.equal(denied.lastDenialReason, 'upload')
  const retry = await frame('backoff', { position: 'denied' })
  assert.equal(retry.admissionDenials, denied.admissionDenials)
  assert.equal(retry.surfaceFallback, 'plate')
  await frame('settled-after-denial', {}, true)
  const release = await page.evaluate(() => window.fixture.dispose())
  log(backend, 'release', JSON.stringify(release))
  await writeFile(
    out + '/' + backend + '.json',
    JSON.stringify({ version: browser.version(), frames, release }, null, 2),
  )
  assert.equal(release.children, 0)
  assert.equal(release.earthLoads, release.earthReleases)
  assert.equal(release.resourceBytes, 0)
  assert.equal(release.after.total, 0)
  assert.deepEqual(errors, [])
  await page.close()
}
try {
  for (const backend of ['webgpu', 'webgl2']) {
    const browser = await chromium.launch({
      args: [
        '--enable-unsafe-webgpu',
        '--enable-unsafe-swiftshader',
        '--use-angle=swiftshader',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
      ],
    })
    try {
      await check(browser, backend)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
