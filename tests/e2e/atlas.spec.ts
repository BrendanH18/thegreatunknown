import { expect, test } from '@playwright/test'
import type { Fixture } from '../../tools/atlas/fixture'

declare global {
  interface Window {
    fixture: Fixture
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('http://127.0.0.1:5173/tools/atlas/')
  await page.waitForFunction(() => window.fixture?.stats()?.records === 18000)
  await page.getByRole('searchbox').fill('  SiRiuS  ')
  await page.keyboard.press('Enter')
  await expect(page.locator('.identity small')).toContainText('hyg/32263')
})

test('browsing and new immutable lists preserve identity, projected view and authority', async ({
  page,
}) => {
  const input = page.getByRole('searchbox')
  const review = page.locator('.review')
  await expect(page.locator('.type')).toContainText('Est.')
  await expect(page.locator('.route')).toHaveText('8.60 ly from Sol')
  // The chart applies a reset in its next frame. Read the view after that.
  const view = () =>
    page.evaluate(async () => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const { x, y, scale } = window.fixture.stats()!
      return { x, y, scale }
    })
  const initial = await view()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('=')
  const before = await view()
  expect(before.x).not.toBe(initial.x)
  expect(before.scale).not.toBe(initial.scale)
  await review.click()
  await page.evaluate(() => {
    const f = window.fixture
    f.update(null)
    f.update(f.stars, 1)
  })
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await expect(page.locator('section small')).toContainText('Loading')
  await expect(review).toBeDisabled()
  await page.evaluate(() => window.fixture.update([]))
  await expect(page.locator('.pages small')).toHaveText('No matches')
  await expect(page.locator('.results button')).toHaveCount(0)
  await page.evaluate(() => {
    const f = window.fixture
    f.update([...f.stars].reverse())
  })
  await expect(page.locator('.identity small')).toContainText('hyg/32263')
  await expect(review).toBeEnabled()
  expect(await view()).toEqual(before)
  await input.fill('hyg/')
  await input.press('ArrowDown')
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown')
  await expect(page.locator('.pages small')).toContainText('9–16')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.results button').last()).toBeFocused()
  await input.fill('vega')
  await input.press('Enter')
  await expect(page.locator('.identity small')).toContainText('Visited')
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  expect(await page.evaluate(() => window.fixture.actions)).toEqual([
    { type: 'panel', panel: 'flight' },
  ])
})

test('only confirms the reviewed quote once and recovers from rejection', async ({ page }) => {
  const review = page.locator('.review')
  const confirm = page.locator('.confirm')
  const status = page.locator('article [role=status]')
  await review.click()
  await page.evaluate(() => {
    const f = window.fixture
    f.state.waiting = true
    f.refresh()
  })
  await expect(confirm).toBeHidden()
  await expect(review).toBeDisabled()
  await expect(status).toContainText('Checking')
  await expect(page.locator('.fuel')).toBeEmpty()
  await page.evaluate(() => {
    const f = window.fixture
    f.state.waiting = false
    f.state.fail = true
    f.refresh()
  })
  await expect(status).toContainText('unavailable')
  await page.evaluate(() => {
    const f = window.fixture
    f.state.fail = false
    f.update(f.stars, Number(f.stats()!.revision))
  })
  await review.click()
  await page.evaluate(() => (window.fixture.quote.availableKg -= 0.001))
  await confirm.click()
  await expect(status).toContainText('Quote changed')
  await page.evaluate(() => (window.fixture.state.refused = true))
  await review.click()
  await confirm.click()
  await expect(status).toContainText('failed')
  await page.evaluate(() => (window.fixture.state.refused = false))
  await review.click()
  await confirm.click()
  await page.evaluate(() => {
    const f = window.fixture
    document.querySelector<HTMLButtonElement>('.confirm')!.click()
    f.update()
    f.refresh()
  })
  await expect(review).toBeDisabled()
  await expect(status).toContainText('requested')
  const actions = await page.evaluate(() => window.fixture.actions)
  expect(actions).toHaveLength(1)
  expect(actions[0]).toMatchObject({ type: 'jump', star: { id: 'hyg/32263' } })
  await page.evaluate(() => {
    const f = window.fixture
    f.quote.blocked = 'Arrival orbit unavailable'
    f.refresh()
  })
  await expect(status).toHaveText('Arrival orbit unavailable')
  await expect(review).toBeDisabled()
  await page.evaluate(() => {
    const f = window.fixture
    f.quote.blocked = null
    f.refresh()
  })
  await expect(review).toBeEnabled()
  await review.click()
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  expect(await page.evaluate(() => window.fixture.actions)).toHaveLength(1)
})

test('legacy chart keeps its submitted quote active through a Vega switch attempt', async ({
  page,
}) => {
  await expect(page.getByRole('button', { name: 'Browse stars' })).toHaveCount(0)
  await page.getByRole('searchbox').fill('Vega')
  await page.locator('.review').click()
  await page.locator('.confirm').click()
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('.results button')!.click()
    window.fixture.quote.blocked = 'Rejected by voyage'
    window.fixture.refresh()
  })
  await expect(page.locator('strong')).toHaveText('Sirius')
  await expect(page.locator('article [role=status]')).toHaveText('Rejected by voyage')
  await page.evaluate(() => {
    window.fixture.quote.blocked = null
  })
  await page.locator('.results button').first().click()
  await expect(page.locator('strong')).toHaveText('Vega')
  await expect(page.locator('.review')).toBeEnabled()
  expect(await page.evaluate(() => window.fixture.actions)).toMatchObject([
    { type: 'jump', star: { id: 'hyg/32263' } },
  ])
})
