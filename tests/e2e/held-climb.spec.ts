import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'
import { contacts, point } from './touch'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

/** Two more frames, so one of them has both started and finished. */
const drawn = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  )

// Deimos throws a fast arrival off the ground for most of a minute without
// ever landing it. The gear settles meanwhile and takes no orders.
for (const end of ['holding on', 'letting go outside the button'] as const) {
  test(`${end} during a bounce does what the pilot asks of Thrust`, async ({
    page,
    browserName,
  }) => {
    // Over a minute of flight on software graphics, five on a busy machine.
    test.setTimeout(480_000)
    await lowDetail(page)
    await page.addInitScript(installClock)
    await resume(
      page,
      JSON.parse(
        readFileSync('tests/fixtures/archive/deimos-approach.txt', 'utf8'),
      ) as FlightRecord,
    )
    await advance(page, 16)
    const deck = page.locator('.landingDeck:visible')
    if (!(await deck.count())) {
      await page.getByRole('button', { name: 'Flights', exact: true }).click()
      await page.getByRole('button', { name: 'Landing controls', exact: true }).click()
    }
    await deck.locator('.ldManual').click()
    await page.locator('.controls').tap()
    await advance(page, 1200)
    const thrust = page.locator('.axes [value=thrust]')
    const gap = async () =>
      parseFloat((await deck.locator('.ldMotion').textContent())!.match(/[\d.]+/)![0])
    while ((await gap()) > 1.2) await advance(page, 8)
    // One tick decides how high the ship bounces, and the panel only writes
    // its readings every 100 ms.
    for (let now = 1; now > 0.14; now = await gap()) {
      await advance(page, 1)
      await page.waitForTimeout(120)
      await drawn(page)
    }
    expect(await gap()).toBe(0.13)

    const at = await point(thrust, 1)
    const touch = browserName === 'chromium' ? await contacts(page) : undefined
    if (touch) await touch('touchStart', at)
    else {
      await page.mouse.move(at.x, at.y)
      await page.mouse.down()
    }
    await page.waitForTimeout(150)
    const status = deck.locator('.ldStatus')
    await advance(page, 40)
    await expect(status).toHaveText('Settling')
    await expect(thrust).toBeEnabled()
    await expect(thrust).toHaveClass(/held/)
    await expect(page.locator('.axes [value=cut]')).toBeEnabled()
    await expect(page.locator('.axes [value=pitchUp]')).toBeDisabled()
    const power = page.locator('.thrust')
    await expect(power).toHaveText('0%')

    if (end !== 'holding on') {
      const away = { ...at, y: at.y - 200 }
      if (touch) {
        await touch('touchMove', away)
        await touch('touchEnd')
      } else {
        await page.mouse.move(away.x, away.y)
        await page.mouse.up()
      }
      await advance(page, 8)
      await expect(thrust).toBeDisabled()
      await expect(thrust).not.toHaveClass(/held/)
      // A grey button takes no new press, although browsers still report one.
      if (touch) await touch('touchStart', at)
      else {
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
      }
      await page.waitForTimeout(150)
      await advance(page, 8)
      await expect(thrust).toBeDisabled()
      await expect(thrust).not.toHaveClass(/held/)
    }
    await advance(page, 4000, '.ldStatus', 'Manual')
    await expect(status).toHaveText('Manual')
    await advance(page, 120)
    await expect(power).toHaveText(end === 'holding on' ? '100%' : '0%')
    if (end === 'holding on') await expect.poll(gap).toBeGreaterThan(10)
    if (touch) await touch('touchEnd')
    else await page.mouse.up()
    await advance(page, 8)
    await expect(power).toHaveText('0%')
    await expect(thrust).not.toHaveClass(/held/)
  })
}
