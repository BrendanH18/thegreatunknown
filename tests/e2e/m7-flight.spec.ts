import { expect, test } from '@playwright/test'
import { opticalAsset } from '../m7-flight/optics'

test('open the remote black hole and return to the paused Earth flight', async ({ page }) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  const optics: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (opticalAsset.test(path)) optics.push(path)
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  await page.setViewportSize({ width: 800, height: 600 })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await button('Pause').click()
  await expect(page.locator('.factor')).toHaveText('Paused')
  await button('Flights').click()
  await expect(button('Observatory')).toBeVisible()
  expect(optics).toEqual([])
  await button('Observatory').click()
  await expect(deck).toHaveAttribute('data-target', 'hole')
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 80_000 })
  await expect(deck.locator('canvas')).toBeVisible()
  await expect(button('Black hole')).toHaveAttribute('aria-pressed', 'true')
  expect(optics).toContain('/v1.r32f')
  await page.keyboard.press('Escape')
  await expect(deck).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await expect(button('Select target')).toHaveAccessibleDescription('Earth')
  await button('Resume').click()
  await expect(page.locator('.factor')).toHaveText('1×')
  expect(errors).toEqual([])
})
