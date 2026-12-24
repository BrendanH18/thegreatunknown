import { expect, test } from '@playwright/test'

for (const palette of ['standard', 'colorblind']) {
  test('the burn editor has visible controls in ' + palette, async ({ page }, info) => {
    test.setTimeout(90_000)
    const safe = palette === 'colorblind'
    const accent = safe ? 'rgb(255, 235, 128)' : 'rgb(135, 243, 227)'
    await page.setViewportSize(safe ? { width: 390, height: 844 } : { width: 1280, height: 800 })
    await page.addInitScript((palette) => {
      localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ palette }))
    }, palette)
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
    await page.keyboard.press('m')
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const speed = chart.locator('input[name=prograde]')
    await expect(speed).toBeEditable({ timeout: 30000 })
    await speed.fill('10')
    const apply = chart.getByRole('button', { name: 'Add burn' })
    await expect(apply).toBeEnabled()
    await expect(apply).toHaveCSS('color', 'rgb(20, 30, 43)')
    await expect(apply).toHaveCSS('background-color', accent)
    await apply.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('planner.png') })

    // Browsers cannot reliably return the style of a range thumb. Check
    // the painted grip on a velocity track, which has no timeline ticks.
    const sliders = chart.getByRole('slider')
    await expect(sliders).toHaveCount(4)
    const track = chart.getByRole('slider', { name: 'Adjust prograde' })
    const png = await track.screenshot({ path: info.outputPath('grip.png') })
    const painted = await page.evaluate(
      async ({ bytes, safe }) => {
        const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(image, 0, 0)
        image.close()
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
        let count = 0
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!
          const g = data[i + 1]!
          const b = data[i + 2]!
          if (safe ? r > 220 && g > 210 && b < 165 : r < 165 && g > 210 && b > 185) count++
        }
        return count
      },
      { bytes: [...png], safe },
    )
    expect(painted).toBeGreaterThan(90)
  })
}
