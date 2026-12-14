/* global window, navigator */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'
import { check } from './check.mjs'
import { execFileSync } from 'node:child_process'

const output = 'artifacts/w10/precision-r2',
  outDir = 'artifacts/w10/probe-site'
await mkdir(output, { recursive: true })
await build({
  configFile: false,
  build: {
    outDir,
    emptyOutDir: true,
    lib: { entry: 'tools/precision/run.ts', formats: ['es'], fileName: () => 'run.js' },
  },
})
await writeFile(
  outDir + '/index.html',
  '<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><canvas style="display:block"></canvas><script type="module" src="/run.js"></script>',
)
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
})
const args = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]
try {
  for (const name of ['webgpu', 'webgl2', 'webkit']) {
    const phone = name === 'webkit'
    const browser = await (phone ? webkit : chromium).launch(phone ? {} : { args })
    try {
      const page = await browser.newPage({
        viewport: phone ? { width: 390, height: 640 } : { width: 768, height: 432 },
      })
      const errors = []
      page.on('pageerror', (e) => {
        errors.push(e.message)
        log(e)
      })
      page.on('console', (m) => {
        log(name, m.text())
        if (m.type() === 'error') errors.push(m.text())
      })
      if (name === 'webgl2')
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'gpu', { value: undefined }),
        )
      async function measure(query) {
        await page.goto('http://127.0.0.1:4198/' + query)
        await page.waitForFunction(() => window.run)
        return page.evaluate(() => window.run())
      }
      const orbit = await measure('?orbit')
      const { stills, ...result } = await measure('')
      Object.assign(stills, orbit.stills)
      result.orbit = orbit.rows
      const path = output + '/' + name
      const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
      await writeFile(
        path + '.json',
        JSON.stringify({ ...result, sha, version: browser.version() }),
      )
      for (const [key, data] of Object.entries(stills))
        await writeFile(path + '-' + key + '.png', Buffer.from(data.split(',')[1], 'base64'))
      log(
        name,
        browser.version(),
        sha,
        JSON.stringify(check(result, name === 'webgpu' ? 'webgpu' : 'webgl2')),
      )
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
