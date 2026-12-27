/* global atob, createImageBitmap, Blob, OffscreenCanvas */
// Run on the integrated production build. Save native frames and compare
// only the clear instrument area, away from changing controls and focus.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const out = env.OUT
if (!out) throw Error('Set OUT to a fresh directory')
await mkdir(out)
const phone = env.PHONE === '1'
const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
if (phone) args.push('--disable-webgpu')
else args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
const server = await preview({ preview: { host: '127.0.0.1', port: 4198, strictPort: true } })
try {
  const browser = await chromium.launch({ args })
  try {
    await run(await browser.newPage({ viewport, isMobile: phone, hasTouch: phone }))
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}

// The initial oblique beam should still be bright four stellar radii
// out. Check a patch on each side of the known, frozen projection.
async function beams(page, image) {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')
    const compact = bitmap.width === 310
    const samples = [-1, 1].map((side) => {
      const x = bitmap.width / 2 + side * (compact ? 87 : 148)
      const y = (compact ? 147 : 265) - side * (compact ? 73 : 124)
      ctx.drawImage(bitmap, x - 5, y - 5, 10, 10, 0, 0, 1, 1)
      return ctx.getImageData(0, 0, 1, 1).data[2]
    })
    bitmap.close()
    return samples
  }, image.toString('base64'))
}

async function run(page) {
  const errors = []
  const receipt = { viewport, errors, targets: [] }
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push([msg.location().url, msg.text()])
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = (loc) => (phone ? loc.tap() : loc.click())
  const choose = (name) => press(button(name))
  const deck = page.getByRole('dialog', { name: 'Observatory' })
  const shot = (name) => page.screenshot({ path: join(out, name + '.png') })
  const clip = phone
    ? { x: 40, y: 174, width: 310, height: 290 }
    : { x: 400, y: 118, width: 640, height: 520 }
  const image = () => page.screenshot({ clip })
  const ready = { timeout: 60000 }
  try {
    await page.goto('http://127.0.0.1:4198/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    receipt.flight = await page.locator('#space').evaluate((node) => ({
      build: node.ownerDocument.documentElement.dataset.build,
      backend: node.dataset.backend,
      dpr: node.ownerDocument.defaultView.devicePixelRatio,
      preset: node.ownerDocument.defaultView.performance
        .getEntriesByName('scene-budget')
        .at(-1)
        ?.detail?.views.at(-1)?.preset,
    }))
    await shot('flight')
    await choose('Settings')
    const reduce = page.getByRole('switch', { name: 'Reduce motion' })
    if (!(await reduce.isChecked())) await press(reduce)
    await choose('Done')
    await choose('Flights')
    await choose('Observatory')
    for (const [name, mode] of [
      ['Sun', 'Corona'],
      ['Pulsar', 'Highlight field lines'],
      ['Jupiter', 'Track storm'],
    ]) {
      await choose(name)
      await expect(deck).toHaveAttribute('data-target', name.toLowerCase())
      await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
      await expect(button('Play motion')).toBeVisible()
      const backend = await deck.locator('canvas').getAttribute('data-backend')
      expect(backend).toBe(phone ? 'webgl2' : 'webgpu')
      const target = { name, backend, caption: await deck.locator('.caption').innerText() }
      receipt.targets.push(target)
      await shot(name)
      const initial = await image()
      if (name === 'Pulsar') {
        target.beams = await beams(page, initial)
        expect(Math.min(...target.beams)).toBeGreaterThan(160)
      }
      await choose(mode)
      await expect(button(mode)).toHaveAttribute('aria-pressed', 'true')
      target.alternate = await deck.locator('.caption').innerText()
      await shot(name + '-alternate')
      const alternate = await image()
      expect(alternate.equals(initial)).toBe(false)
      // Track atmospheric advection separately from Jupiter's bulk spin.
      if (name !== 'Jupiter') await choose(mode)
      const before = await image()
      await choose('Play motion')
      await page.waitForTimeout(1200)
      await choose('Pause motion')
      await shot(name + '-advanced')
      const after = await image()
      expect(after.equals(before)).toBe(false)
      await page.waitForTimeout(300)
      expect((await image()).equals(after)).toBe(true)
      await choose('Zoom in')
      await page.keyboard.press('ArrowUp')
      await expect(deck.locator('.zoom')).toHaveText('1.41×')
      await shot(name + '-zoom')
      expect((await image()).equals(after)).toBe(false)
      await choose('Reset view')
    }
    await page.keyboard.press('Escape')
    await expect(deck).toHaveCount(0)
    await expect(page.locator('#space')).toBeFocused()
    await shot('returned')
    expect(errors).toEqual([])
  } catch (e) {
    await shot('failure')
    throw e
  } finally {
    await writeFile(join(out, 'receipt.json'), JSON.stringify(receipt, null, 2))
  }
}
