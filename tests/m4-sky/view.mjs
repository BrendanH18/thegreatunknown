import assert from 'node:assert/strict'
import console from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

const dir = argv[2]
await mkdir(dir)
const input = 'tests/m4-sky/sky.html'
const config = {
  configFile: false,
  envDir: false,
  worker: { format: 'es' },
  build: { target: 'esnext', outDir: dir + '/dist', rolldownOptions: { input } },
  preview: { host: '127.0.0.1', port: 4298, strictPort: true, headers: previewHeaders },
}
await build(config)
const server = await preview(config)
const browser = await chromium.launch({
  args: ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  const errors = []
  let blobs = 0
  let catalogue = 0
  page.on('worker', (worker) => {
    if (worker.url().startsWith('blob:')) blobs++
  })
  page.on('request', (r) => {
    if (r.url().endsWith('/hyg-4.4.bin')) catalogue++
  })
  page.on('pageerror', (e) => {
    errors.push(String(e))
    console.error(e)
  })
  await page.goto('http://127.0.0.1:4298/' + input)
  await page.waitForFunction(() => typeof globalThis.draw === 'function')
  async function capture(name) {
    const result = await page.evaluate((day) => globalThis.draw(day), name === 'day')
    await page.locator('canvas').screenshot({ path: dir + '/' + name + '.png' })
    console.log(name, result.backend, result.field.stars, result.mean, result.peaks)
    return result
  }
  const day = await capture('day')
  const night = await capture('night')
  await page.evaluate(() => globalThis.dispose())
  const report = { day, night, blobs, catalogue, errors }
  await writeFile(dir + '/views.json', JSON.stringify(report, null, 2))
  assert.deepEqual(errors, [])
  assert.equal(catalogue, 1)
  assert.ok(blobs >= 2)
  assert.ok(day.field.stars > 0 && night.field.stars === day.field.stars)
  assert.equal(night.field.publications, 1)
  assert.ok(day.mean > night.mean && night.peaks > day.peaks)
} finally {
  await browser.close()
  await server.close()
}
