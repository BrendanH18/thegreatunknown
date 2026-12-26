// Measure the simulation time that actually advances in a continuous burn.
// node tasks/ops/whole-game/hold.mjs <dist> <SHA> <gl|gpu|webkit> <high|low> <output>
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'

function observe(preset) {
  const w = globalThis
  const doc = w.document
  w.localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset, scale: 1 }))
  w.power = { hidden: false, keys: [], rows: [] }
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) w.power.hidden = true
  })
  for (const edge of ['keydown', 'keyup']) {
    w.addEventListener(
      edge,
      (event) => {
        if (event.code === 'Space' && event.isTrusted)
          w.power.keys.push({ edge, at: w.performance.now() })
      },
      true,
    )
  }
  w.sampleClock = () => {
    const pane = doc.querySelector('pre.telemetry')
    const observer = new w.MutationObserver(() => {
      const text = pane.textContent
      const ticks = text.match(/ticks +ticks (\d+)/)
      const clock = text.match(/droppedSeconds ([\d.]+)/)
      if (!ticks || !clock) return
      const number = (pattern) => Number(text.match(pattern)?.[1] ?? 0)
      w.power.rows.push({
        at: w.performance.now(),
        ticks: Number(ticks[1]),
        dropped: Number(clock[1]),
        draws: number(/draws (\d+)/),
        interim: number(/interim (\d+)/),
        thrust: doc.querySelector('.thrust').textContent,
        fuel: doc.querySelector('.fuel').textContent,
        rate: doc.querySelector('.factor').textContent,
      })
    })
    observer.observe(pane, { subtree: true, characterData: true, childList: true })
  }
}
const [, , dir, revision, engine, preset, file] = argv
assert(
  file &&
    ['gl', 'gpu', 'webkit'].includes(engine) &&
    ['low', 'high'].includes(preset) &&
    /^[a-f0-9]{40}$/.test(revision),
)
const server = await preview({ build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  if (engine === 'gpu')
    args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
  else args.push('--disable-blink-features=WebGPU', '--disable-webgpu')
  browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args })
  const viewport = preset === 'low' ? { width: 390, height: 844 } : { width: 960, height: 600 }
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(observe, preset)
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]')
  await page.evaluate(() => globalThis.sampleClock())
  await page.keyboard.press('Backquote')
  await page.keyboard.down('Space')
  await page.waitForFunction(
    () => {
      const rows = globalThis.power.rows
      const first = rows.find((r) => r.thrust === '100%')
      return first && rows.at(-1).at - first.at >= 12000
    },
    null,
    { polling: 100 },
  )
  await page.keyboard.up('Space')
  await page.waitForFunction(() => globalThis.power.rows.at(-1)?.thrust === '0%', null, {
    polling: 50,
  })
  const data = await page.evaluate(() => {
    const doc = globalThis.document
    const c = doc.querySelector('#space')
    return {
      ...globalThis.power,
      revision: doc.documentElement.dataset.build,
      backend: c.dataset.backend,
      viewport: { width: c.width, height: c.height },
    }
  })
  assert.deepEqual(errors, [])
  assert.equal(data.revision, revision)
  assert.equal(data.backend, engine === 'gpu' ? 'webgpu' : 'webgl2')
  assert.deepEqual(data.viewport, viewport)
  assert(!data.hidden)
  assert.deepEqual(
    data.keys.map((k) => k.edge),
    ['keydown', 'keyup'],
  )
  const rows = data.rows.filter((row) => row.thrust === '100%' && row.at < data.keys[1].at)
  const a = rows[0],
    b = rows.at(-1)
  assert(b.at - a.at >= 12000 && a.at >= data.keys[0].at && rows.every((r) => r.rate === '1×'))
  assert(b.draws > a.draws && b.ticks > a.ticks && b.fuel !== a.fuel)
  const seconds = (b.at - a.at) / 1000
  const simSeconds = (b.ticks - a.ticks) / 60
  const lost = b.dropped - a.dropped
  const stats = {
    seconds,
    simSeconds,
    lost,
    ticksPerSecond: (b.ticks - a.ticks) / seconds,
    frames: b.draws - a.draws,
    interim: b.interim - a.interim,
  }
  await writeFile(
    file,
    JSON.stringify({ ...data, engine, preset, browser: browser.version(), stats }, null, 2),
  )
  log(engine, preset, revision.slice(0, 8), ...Object.values(stats).map((v) => v.toFixed(2)))
} finally {
  await browser?.close()
  await server.close()
}
