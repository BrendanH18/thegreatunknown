import { expect, type BrowserContext, type Page } from '@playwright/test'

export async function lowDetail(target: Page | BrowserContext) {
  await target.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
}

export async function open(page: Page, url = '/play?mode=sol') {
  await lowDetail(page)
  await page.goto(url)
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
}
