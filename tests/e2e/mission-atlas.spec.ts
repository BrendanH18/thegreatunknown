import { expect, test as base, type JSHandle } from '@playwright/test'
import type * as Fixture from '../mission-routes/atlas'

type Host = JSHandle<Awaited<ReturnType<typeof Fixture.mount>>>
const test = base.extend<{ host: Host }>({
  host: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/mission-atlas', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><canvas id="space" tabindex="0"></canvas><main></main>',
      }),
    )
    await page.goto('http://127.0.0.1:5173/mission-atlas')
    const host = await page.evaluateHandle(async () => {
      const path = '/tests/mission-routes/atlas.ts'
      const { mount }: typeof Fixture = await import(path)
      return mount()
    })
    try {
      await use(host)
    } finally {
      await host.evaluate((h) => h.dispose())
      await host.dispose()
    }
    await expect(page.locator('dialog')).toHaveCount(0)
    expect(errors).toEqual([])
  },
})

test('opens the exact return system, preserves the quote and waits for an explicit jump', async ({
  page,
  host,
}, info) => {
  const id = 'gen/1/42,-1,-2/0'
  const review = page.getByRole('button', { name: 'Review jump' })
  const confirm = page.getByRole('button', { name: 'Confirm jump' })
  await host.evaluate(({ atlas, target }) => {
    atlas.focusSystem(target.systemId)
    atlas.visible(true)
    atlas.visible(true)
  })
  await expect(page.locator('.identity small')).toHaveText(id + ' · Visited')
  await expect(page.locator('.sampleBar b')).toHaveText('ID ' + id)
  await expect(page.locator('.fuel')).toContainText('Cost ≈166.67 kg')
  await expect(review).toBeEnabled()
  await expect(confirm).toBeHidden()
  await expect(page.locator('.tgu-atlas > section canvas')).toBeFocused()
  if (process.env.TGU_ATLAS_PROOF)
    await page.screenshot({
      path: 'artifacts/ops/atlas-route/' + info.project.name + '-return.png',
    })
  await review.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(
    await host.evaluate(({ atlas, target, actions, flight }) => ({
      confirmed: atlas.confirmed(target.systemId),
      actions,
      fuel: flight.ship.fuel,
    })),
  ).toEqual({ confirmed: false, actions: [], fuel: 18_000 })

  await review.click()
  await confirm.click()
  expect(
    await host.evaluate(({ atlas, target, actions }) => ({
      confirmed: atlas.confirmed(target.systemId),
      jumps: actions.map((action) => action.type === 'jump' && action.star.id),
    })),
  ).toEqual({ confirmed: true, jumps: [id] })
  expect(
    await host.evaluate(({ atlas, target, flight }) => {
      flight.ship.fuel--
      return atlas.confirmed(target.systemId)
    }),
  ).toBe(false)
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await host.evaluate(({ atlas }) => atlas.visible(true))
  await expect(page.locator('.sampleBar b')).toHaveText('Local stars')
  await expect(page.locator('.identity small')).toHaveText('sun · Here')
})

test('a Sandbox pilot can refuel after spending the last fare', async ({ page, host }) => {
  await host.evaluate(({ atlas, target, flight }) => {
    flight.ship.fuel = 200
    atlas.focusSystem(target.systemId)
    atlas.visible(true)
  })
  await expect(page.locator('.fuel')).toContainText('Cost ≈166.67 kg · Aboard 200 kg')
  await expect(page.locator('#jump-warning')).toBeEmpty()
  await page.getByRole('button', { name: 'Review jump' }).click()
  await expect(page.locator('#jump-risk')).toBeEmpty()
  await expect(page.getByRole('button', { name: 'Confirm jump' })).toBeEnabled()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('consumes cancelled focus and checks restrictions on a warm retry', async ({
    page,
    host,
  }, info) => {
    const id = page.locator('.identity small')
    const review = page.getByRole('button', { name: 'Review jump' })
    const close = page.getByRole('button', { name: 'Return to flight' })
    await host.evaluate(({ atlas, target }) => {
      atlas.focusSystem(target.systemId)
      atlas.visible(true)
      atlas.visible(false)
      atlas.visible(true)
    })
    await expect(page.locator('.sampleBar b')).toHaveText('Local stars')
    await expect(id).toHaveText('sun · Here')
    await close.tap()
    await host.evaluate(({ atlas, journal, target }) => {
      journal.cooldown = 10
      atlas.focusSystem('hyg/16496')
      atlas.focusSystem(target.systemId)
      atlas.visible(true)
    })
    await expect(id).toHaveText('gen/1/42,-1,-2/0 · Visited')
    await expect(page.locator('article [role=status]')).toContainText('Drive cooling')
    await expect(review).toBeDisabled()
    if (process.env.TGU_ATLAS_PROOF)
      await page.screenshot({
        path: 'artifacts/ops/atlas-route/' + info.project.name + '-phone-return.png',
      })
    await host.evaluate(({ atlas }) => {
      atlas.focusSystem('hyg/71456')
      atlas.visible(true)
    })
    await expect(id).toHaveText('gen/1/42,-1,-2/0 · Visited')
    await close.tap()
    await host.evaluate(({ atlas, journal }) => {
      journal.cooldown = 0
      atlas.visible(true)
    })
    await expect(id).toContainText('hyg/71456')
    await expect(page.locator('article [role=status]')).toContainText('observation only')
    await expect(review).toBeDisabled()
    await close.tap()
    await host.evaluate(({ atlas, target }) => {
      atlas.focusSystem(target.bodyId)
      atlas.visible(true)
    })
    await expect(page.locator('.sampleBar span')).toContainText('Unknown star')
    await expect(review).toBeDisabled()
    expect(await host.evaluate(({ actions }) => actions.some((a) => a.type === 'jump'))).toBe(false)
  })
})
