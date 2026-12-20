import type { Page } from '@playwright/test'

/** Fraction of a sunlit test region brighter than star field or empty sky. */
export async function litArea(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
) {
  const image = await page.screenshot({ clip })
  return page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(32, 16).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, 32, 16)
    bitmap.close()
    const { data } = ctx.getImageData(0, 0, 32, 16)
    let pixels = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 90 && data[i + 1]! > 75) pixels++
    }
    return pixels / (32 * 16)
  }, image.toString('base64'))
}
