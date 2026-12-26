// Run against the integrated production dist. Keep each attempt in a fresh directory.
import { mkdir, writeFile } from 'node:fs/promises'
import { env } from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

const out = env.OUT
if (!out) throw Error('Set OUT to a fresh directory')
await mkdir(out)
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4177, strictPort: true, headers: previewHeaders },
})
try {
  const gpu = env.GPU === '1'
  const browser = await chromium.launch({
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      ...(gpu
        ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
        : ['--disable-webgpu']),
    ],
  })
  try {
    await observe(browser, gpu, false)
    if (!env.DESKTOP_ONLY) await observe(browser, gpu, true)
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}

async function observe(browser, gpu, touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 800 }
  const deviceScaleFactor = touch ? 2 : 1
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor,
    hasTouch: touch,
    isMobile: touch,
  })
  const file = (name) => out + '/' + (touch ? 'portrait-' : 'desktop-') + name
  const capture = (name) => page.screenshot({ path: file(name + '.png') })
  const field = () =>
    page.screenshot({
      clip: { x: viewport.width / 2 - 140, y: viewport.height / 2 - 125, width: 280, height: 210 },
    })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = (name) => (touch ? button(name).tap() : button(name).click())
  const dialog = page.getByRole('dialog', { name: 'Observatory' })
  const canvas = dialog.locator('canvas')
  const requests = []
  const errors = []
  const workers = new Set()
  const record = { viewport, deviceScaleFactor, errors, requests }
  page.on('request', (r) => {
    if (/\/nebula-[^/]+\.js$/.test(r.url())) requests.push(r.url())
  })
  page.on('worker', (w) => {
    workers.add(w)
    w.on('close', () => workers.delete(w))
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  async function select() {
    await press('Flights')
    await press('Observatory')
    const start = Date.now()
    await press('Nebula')
    return start
  }
  async function ready() {
    await expect(dialog).toHaveAttribute('data-target', 'nebula')
    await expect(dialog).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    await expect(canvas).toHaveAttribute('data-backend', gpu ? 'webgpu' : 'webgl2')
  }
  try {
    await page.goto('http://127.0.0.1:4177/')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 90000 })
    const opening = new Set(workers)
    record.initialWorkers = opening.size
    expect(requests).toHaveLength(0)
    const start = await select()
    await ready()
    record.firstReadyMs = Date.now() - start
    record.backend = await canvas.getAttribute('data-backend')
    record.buffer = await canvas.evaluate((c) => [c.width, c.height])
    expect(requests).toHaveLength(1)
    await capture('shell')
    const original = await field()
    await press('Dust map')
    await expect(button('Dust map')).toHaveAttribute('aria-pressed', 'true')
    await capture('dust')
    expect(original.equals(await field())).toBe(false)
    await press('Dust map')
    await expect(button('Dust map')).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(async () => original.equals(await field())).toBe(true)
    await press('Zoom in')
    await capture('zoom')
    const zoomed = await field()
    expect(original.equals(zoomed)).toBe(false)
    await page.keyboard.press('ArrowRight')
    await capture('pan')
    expect(zoomed.equals(await field())).toBe(false)
    await press('Reset view')
    await capture('reset')
    expect(original.equals(await field())).toBe(true)
    await press('Close observatory')
    await expect(dialog).toHaveCount(0)
    await select()
    await expect(dialog).toHaveAttribute('data-phase', 'loading')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await select()
    await ready()
    await capture('reopen')
    record.sameField = original.equals(await field())
    expect(record.sameField).toBe(true)
    await press('Close observatory')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('#space')).toBeFocused()
    await expect.poll(() => [...workers].filter((w) => !opening.has(w)).length).toBe(0)
    record.remainingWorkers = workers.size
    expect(errors).toEqual([])
  } catch (error) {
    record.failure = String(error)
    await capture('failed')
    throw error
  } finally {
    await writeFile(file('report.json'), JSON.stringify(record, null, 2))
    await page.close()
  }
}
