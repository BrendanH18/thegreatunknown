import { expect, test } from '@playwright/test'

const key = 'thegreatunknown.settings.v1'
const matrix = process.env.TGU_SCREEN_MATRIX === '1'
// A live flight reserves 10 MiB for the next view and 2 MiB for the shadow.
// That leaves 36 MiB on Low and 68 MiB on Medium at 16 bytes per pixel.
const profiles = [
  ['phone', 430, 932, 3, '', 1, 860, 1864, '2× pixel limit'],
  ['tablet', 1024, 1366, 2, '', 1, 1329, 1774, 'memory limit'],
  ['low', 2560, 1440, 1, 'low', 1, 2048, 1152, 'memory limit'],
  ['medium', 2560, 1440, 1, 'medium', 1.5, 2814, 1583, 'memory limit'],
  ['high', 2560, 1440, 1, 'high', 1, 2560, 1440, ''],
] as const

for (const [name, width, height, dpr, preset, scale, w, h, reason] of profiles) {
  if (!matrix && name !== 'phone') continue
  test.describe(name, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: !preset })

    test('explains the display fit and retains the request across resize', async ({
      page,
    }, info) => {
      test.setTimeout(150000)
      const saved = preset ? JSON.stringify({ preset, scale }) : null
      if (saved)
        await page.addInitScript(({ key, saved }) => localStorage.setItem(key, saved), {
          key,
          saved,
        })
      await page.goto('/play?mode=sol')
      await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', {
        timeout: 60000,
      })
      const canvas = page.locator('#space')
      await expect(canvas).toHaveAttribute('width', String(w))
      await expect(canvas).toHaveAttribute('height', String(h))
      await page.keyboard.press(',')
      const dialog = page.getByRole('dialog', { name: 'Settings' })
      const resolution = dialog.getByRole('slider', { name: 'Render scale' })
      await expect(resolution).toHaveAccessibleDescription(`${w} × ${h} px`)
      const notice = dialog.locator('aside')
      if (reason) {
        await expect(notice).toContainText(`${w}×${h} (${reason})`, { timeout: 30000 })
        await expect(notice).toContainText(/MSAA|edge filter/)
      } else {
        // High fits at native resolution. Only an AA fallback may need a notice.
        await expect(notice).toHaveText(
          /^(?:2560×1440 · (?:2x MSAA|edge filter) \((?:device|memory) limit\))?$/,
        )
      }
      if (!preset) await expect(notice).toContainText('Low active')
      await expect(dialog.locator('[value=' + (preset || 'high') + ']')).toBeChecked()
      if (matrix) {
        await page.screenshot({
          path: 'artifacts/ops/screen-fit/' + info.project.name + '-' + name + '.png',
          scale: 'css',
        })
      }
      await page.setViewportSize({ width: 640, height: 400 })
      const fit = Math.min(dpr * scale, 2)
      await expect(canvas).toHaveAttribute('width', String(640 * fit), { timeout: 30000 })
      await expect(canvas).toHaveAttribute('height', String(400 * fit))
      await expect(resolution).toHaveAccessibleDescription(`${640 * fit} × ${400 * fit} px`)
      await expect(notice).not.toContainText(w + '×' + h)
      await expect(resolution).toHaveValue(String(scale))
      expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(saved)
    })
  })
}

test('a missing float colour target explains the actual hardware requirement', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const gl = WebGL2RenderingContext.prototype
    const get: (this: WebGL2RenderingContext, name: string) => unknown = gl.getExtension
    Object.defineProperty(gl, 'getExtension', {
      value(this: WebGL2RenderingContext, name: string) {
        if (name.startsWith('EXT_color_buffer_')) return null
        return get.call(this, name)
      },
    })
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('#status')).toContainText('16-bit float colour support', {
    timeout: 30000,
  })
  await expect(page.locator('#retry')).toBeFocused()
  await expect(page.locator('#space')).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeNull()
})
