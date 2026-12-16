import { expect, type Page } from '@playwright/test'

// The ordinary flight sky and its HYG catalogue are part of the opening.
// The dedicated lens, disc, instrument modules and optical bakes are lazy.
export const opticalAsset =
  /\/(?:v1\.r32f|(?:lens|disc|sky|telescope)\.bin|(?:observatory|hole|telescope|lensSky|disc|sky|skyBatch\.worker|nebula|pulsar|worlds|sol)-[\w-]+\.(?:js|css))$/i

// Inspect the composited picture. A ready HUD alone also passes over a
// failed, solid-colour canvas. Keep the original PNG for visual review.
export async function sample(page: Page, image: Buffer) {
  const result = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const { width, height } = bitmap
    const side = Math.floor(Math.min(width, height) * 0.55)
    const canvas = new OffscreenCanvas(side, side)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, Math.floor((side - width) / 2), Math.floor((side - height) / 2))
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, side, side).data
    let low = 255
    let high = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const value = Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
      low = Math.min(low, value)
      high = Math.max(high, value)
    }
    const hash = await crypto.subtle.digest('SHA-256', pixels)
    const centre = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
    return { width, height, low, high, centre }
  }, image.toString('base64'))
  expect(result.high - result.low, 'No contrast in the centre of the picture').toBeGreaterThan(2)
  return result
}

export async function pan(page: Page, touch: boolean) {
  if (!touch) return page.keyboard.press('ArrowRight')
  // Playwright exposes tap only. Chromium sends a trusted, single-finger drag.
  const { width, height } = page.viewportSize()!
  const cdp = await page.context().newCDPSession(page)
  try {
    for (const offset of [0, 20, 50, 80]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: offset ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: width / 2 + offset, y: height / 2 }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await cdp.detach()
  }
}
