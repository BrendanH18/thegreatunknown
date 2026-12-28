import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { evidence } from '../m7-flight/receipt'

// The old screen derivatives produced much larger horizontal changes between
// fragment pairs than inside them. Measure both phases over the rocky dusk
// strip below the rings, excluding sky and controls. Keep a contrast floor
// so washing out the terrain cannot pass by making both phases equally flat.
async function dusk(page: Page, path: string) {
  const data = await readFile(path, 'base64')
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const phone = bitmap.width === 390
    const x = phone ? 220 : 720
    const y = phone ? 310 : 278
    const width = phone ? 20 : 30
    const height = phone ? 60 : 142
    const ctx = new OffscreenCanvas(width + 1, height).getContext('2d')!
    ctx.drawImage(bitmap, -x, -y)
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, width + 1, height).data
    let within = 0
    let across = 0
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col += 2) {
        const i = 4 * (row * (width + 1) + col) + 1
        within += Math.abs(pixels[i]! - pixels[i + 4]!)
        across += Math.abs(pixels[i + 4]! - pixels[i + 8]!)
      }
    }
    return { ratio: across / within, contrast: (within + across) / (width * height) }
  }, data)
}

test.use({ reducedMotion: 'reduce' })

test('world relief stays detailed through motion and retargeting', async ({ page }, info) => {
  const { record, capture, settle, save, errors } = evidence(page, info)
  const phone = !!info.project.use.hasTouch
  const choose = (name: string) => {
    const button = page.getByRole('button', { name, exact: true })
    return phone ? button.tap() : button.click()
  }
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const canvas = deck.locator('canvas')
  const ready = { timeout: 60000 }
  try {
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    record('build', await page.locator('html').getAttribute('data-build'))
    await choose('Fly silent')
    await choose('Pause')
    await choose('Flights')
    await choose('Observatory')
    // Measure completed views throughout the sequence, including the opening
    // target. Switching during sky worker startup can cancel its script load
    // before Chromium publishes a terminal network event to the receipt.
    await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
    for (const [key, name] of [
      ['ring', 'Ringed world'],
      ['ocean', 'Eyeball world'],
      ['rogue', 'Rogue planet'],
    ] as const) {
      await choose(name)
      await expect(deck).toHaveAttribute('data-target', key)
      await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
      await expect(canvas).toHaveAttribute('data-backend', phone ? 'webgl2' : 'webgpu')
      const first = await capture(key)
      if (key === 'rogue') {
        await choose('Visible light')
        expect(await capture('dark')).not.toBe(first)
        await choose('Reset view')
        expect(await capture('altimeter')).toBe(first)
        continue
      }
      await choose('Play motion')
      await canvas.evaluate(async (node) => {
        for (let i = 0; i < 6; i++) {
          await new Promise((resolve) =>
            node.addEventListener('observatory-draw', resolve, { once: true }),
          )
        }
      })
      await choose('Pause motion')
      const advanced = await capture(key + '-later')
      expect(advanced).not.toBe(first)
      if (key === 'ring') {
        for (const stage of ['ring', 'ring-later']) {
          const result = await dusk(page, info.outputPath(stage + '.png'))
          record(stage + ' dusk', result)
          expect(result.ratio).toBeGreaterThan(0.7)
          expect(result.ratio).toBeLessThan(1.4)
          expect(result.contrast).toBeGreaterThan(phone ? 7 : 4)
        }
      }
      await choose('Zoom in')
      expect(await capture(key + '-zoom')).not.toBe(advanced)
      await choose('Reset view')
      expect(await capture(key + '-reset')).toBe(advanced)
    }
    await choose('Close observatory')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await choose('Resume')
    await expect(page.locator('.factor')).toHaveText('1×')
    await settle()
    expect(errors).toEqual([])
  } finally {
    await save()
  }
})
