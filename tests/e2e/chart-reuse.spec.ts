import { expect, test, type Locator } from '@playwright/test'

async function checkIdle(canvas: Locator) {
  // Force a repaint first so the observation starts after layout has settled.
  const counts = await canvas.evaluateHandle((element) => {
    const node = element as HTMLCanvasElement
    const ctx = node.getContext('2d')!
    const clear = ctx.clearRect.bind(ctx)
    const counter = { paints: 0 }
    ctx.clearRect = (...args) => {
      counter.paints++
      clear(...args)
    }
    node.dispatchEvent(new Event('contextrestored'))
    return counter
  })
  const paints = async () => (await counts.jsonValue()).paints
  await expect.poll(paints).toBeGreaterThan(0)
  const initial = await paints()
  // Span multiple 100 ms System and 200 ms Orbit deadlines.
  await canvas.evaluate(async () => {
    const start = performance.now()
    do await new Promise(requestAnimationFrame)
    while (performance.now() - start < 550)
  })
  expect(await paints()).toBe(initial)
  await canvas.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')))
  await expect.poll(paints).toBeGreaterThan(initial)
  return paints
}

test('paused charts retain their pixels until the display, view or draft changes', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:5173/tools/orbit-review/')
  const maps = page.getByRole('button', { name: 'Open map' })
  await maps.click()
  await page.getByRole('button', { name: /^System/ }).click()
  const canvas = page.locator('.tgu-system canvas')
  await expect(canvas).toHaveAttribute('aria-description', /per scale bar/)
  const system = await checkIdle(canvas)
  const first = await system()
  await canvas.press('ArrowRight')
  await expect.poll(system).toBeGreaterThan(first)
  const scale = await canvas.getAttribute('aria-description')
  await page.getByRole('button', { name: 'Ship', exact: true }).click()
  await expect(canvas).not.toHaveAttribute('aria-description', scale!)
  await page.getByRole('button', { name: 'Return to flight' }).click()

  await maps.click()
  await page.getByRole('button', { name: /^Orbit/ }).click()
  await expect(canvas).toHaveAttribute('aria-description', /Ship/)
  const orbit = await checkIdle(canvas)
  const before = await orbit()
  await page.getByRole('button', { name: 'Moon course' }).click()
  await page.getByRole('button', { name: 'Fill draft' }).click()
  await expect(page.locator('input[name=prograde]')).toHaveValue('3128')
  await expect.poll(orbit).toBeGreaterThan(before)
  await page.getByRole('button', { name: 'Add burn' }).click()
  await expect(canvas).toHaveAttribute('aria-description', /Burn 1/)
  const width = await canvas.getAttribute('width')
  const drawn = await orbit()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(canvas).not.toHaveAttribute('width', width!)
  await expect.poll(orbit).toBeGreaterThan(drawn)
  await expect(canvas).toHaveAttribute('aria-description', /Burn 1/)
})
