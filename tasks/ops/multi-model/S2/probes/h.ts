import { expect, type Page } from '@playwright/test'
import { flightStorage } from '../tests/e2e/flightStorage'
import { lowDetail } from '../tests/e2e/lowDetail'
export { flightStorage, lowDetail }
export const B = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' })
export const ready = { timeout: 60_000 }
export async function start(page: Page, url = '/play?mode=sol') {
  await lowDetail(page); await page.goto(url); await active(page)
}
export async function active(page: Page) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 90_000 })
}
export async function silent(page: Page) {
  for (const s of ['.lessonSkip']) if (await page.locator(s).isVisible().catch(() => false)) await page.locator(s).click()
}
export const log = (k: string, v: unknown) => console.log('@@ ' + k + ' :: ' + (typeof v === 'string' ? v.replace(/\s+/g, ' ') : JSON.stringify(v)))
export async function hud(page: Page) {
  return page.evaluate(() => ['.objectiveText', '.saveWait', '.mission', '.alert', '.guidance'].map((s) => {
    const e = document.querySelector(s) as HTMLElement | null
    return s + '=' + (e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ') : '-')
  }).join(' | '))
}
export const menuText = (page: Page) => page.locator('.flight-menu').first().innerText()
