import { expect, test, type Page } from '@playwright/test'
import { testPilot } from './testPilot.ts'

const ready = { timeout: 60_000 }
const button = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' })
const office = (p: Page) => p.getByRole('dialog', { name: 'Missions', exact: true })
const hud = (p: Page) => p.locator('.tgu:visible .objectiveText')

test('file First light and resume Two bearings on another screen', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(320_000)
  const pilot = info.project.name === 'chromium' ? await testPilot() : undefined
  const errors: string[] = []
  async function open(p: Page) {
    p.on('pageerror', (error) => errors.push(error.message))
    await p.addInitScript(() => {
      localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({ preset: 'low', scale: 0.5 }),
      )
    })
    // Start fresh on the second device to exercise the manual transfer
    // and Load controls independently of the automatic resume path.
    if (pilot) {
      await pilot.signIn(p)
      if (p !== page) await button(p, 'New flight').click()
    } else await p.goto(p === page ? '/play' : '/play?mode=sol')
    await expect(p.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  }
  async function capture(p: Page, name: string) {
    if (process.env.FIELD_CAPTURE)
      await p.screenshot({
        path: 'artifacts/expansion/missions/live/' + info.project.name + '-' + name + '.png',
      })
  }
  async function board(p: Page) {
    await button(p, 'Flights').click()
    await button(p, 'Missions').click()
    await expect(office(p)).toBeVisible(ready)
  }
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const click = (name: string | RegExp) => button(page, name).click()
    if (info.project.name === 'chrome' || info.project.name === 'dev') {
      await page.route(/\/assets\/missionTools-[\w-]+\.js$/, (route) => route.abort(), { times: 1 })
      await click('Flights')
      await click('Missions')
      await expect(hud(page)).toContainText('Missions unavailable', ready)
    }
    await click('Pause')
    await board(page)
    await click('First light')
    await expect(office(page)).toContainText('Cadet · 0 merit')
    await capture(page, 'board')
    await click('Accept mission')
    await expect(office(page)).toContainText('0 of 2 complete')
    await click('Abandon mission')
    await expect(button(page, 'Confirm abandonment')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(button(page, 'Confirm abandonment')).toBeHidden()
    await expect(office(page)).toContainText('First light')
    await click('Back to flight')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await click('Resume')
    await click(/^Scan/)
    await expect(button(page, /^Collect/)).toBeEnabled(ready)
    await click(/^Collect/)
    await expect(button(page, /^Inspect/)).toBeEnabled()
    await board(page)
    await expect(office(page)).toContainText('Ready to file')
    await capture(page, 'complete')
    await click('File report')
    await expect(office(page)).toContainText('Surveyor · 2 merit')
    await expect(button(page, 'File report')).toHaveCount(0)
    await click('Board')
    await expect(button(page, 'First light')).toHaveCount(0)
    await expect(button(page, 'Special delivery')).toHaveCount(0)
    await click('Station to station')
    await expect(office(page)).toContainText('Lunar field missions')
    await click('Two bearings')
    await click('Accept mission')
    await click('Back to flight')
    await click(/^Scan/)
    await expect(hud(page)).toContainText('First bearing recorded', ready)
    await click(/^Scan/)
    await expect(hud(page)).toContainText('Coast at least 45°')
    await click('Flights')
    await click('New & saved flights')
    await click('Save flight')
    await expect(page.locator('.flight-menu > .notice')).toContainText(
      pilot ? 'Cloud copy confirmed' : 'Flight saved on this device',
      ready,
    )
    if (pilot) {
      const record = await pilot.saved('sol')
      expect(record.version).toBe(7)
      expect(record.missions).toMatchObject({
        reports: [{ kind: 'survey' }],
        active: { kind: 'baseline', proofs: [{ type: 'reading', bodyId: 'earth' }] },
      })
    }

    const storageState = pilot ? undefined : await page.context().storageState({ indexedDB: true })
    const baseURL = new URL(page.url()).origin
    await page.close()
    const mobile = await browser.newContext({
      baseURL,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
      ...(storageState && { storageState }),
    })
    try {
      const p = await mobile.newPage()
      const tap = (name: string | RegExp) => button(p, name).tap()
      await open(p)
      await tap('Flights')
      if (pilot) {
        await tap('Account & saves')
        await expect(p.getByLabel('Save mode')).toHaveValue('sol', ready)
        await tap('Restore from cloud')
        await tap('Import save')
        await expect(p.getByRole('dialog', { name: 'Account & saves' })).toContainText(
          'Choose Saved flights',
          ready,
        )
        await tap('Saved flights')
      } else await tap('New & saved flights')
      await tap('Load Sol Campaign')
      await tap('Load flight')
      await expect(p.locator('dialog.flight-menu')).toHaveCount(0, ready)
      await board(p)
      await expect(office(p)).toContainText('1 of 2 complete')
      await expect(office(p)).toContainText('Surveyor · 2 merit')
      await capture(p, 'phone-active')
      await tap('Rank')
      await expect(office(p)).toContainText('Navigator')
      await capture(p, 'phone-rank')
      await p.setViewportSize({ width: 844, height: 390 })
      await tap('Active')
      await expect(office(p).locator('li[aria-current=step] strong')).toBeInViewport()
      await expect(button(p, 'Abandon mission')).toBeInViewport()
      await capture(p, 'short-active')
      await tap('Back to flight')
      await p.setViewportSize({ width: 390, height: 844 })
      for (let i = 0; i < 4; i++) await tap('Increase time warp')
      await expect(p.locator('.factor')).toHaveText('100×')
      await expect(hud(p)).toContainText('Return to 1×', ready)
      for (let i = 0; i < 4; i++) await tap('Decrease time warp')
      await expect(p.locator('.factor')).toHaveText('1×')
      await tap(/^Scan/)
      await expect(button(p, /^Inspect/)).toBeEnabled(ready)
      await board(p)
      await tap('File report')
      await expect(office(p)).toContainText('Navigator · 5 merit')
      await tap(/^Two bearings/)
      await expect(office(p)).toContainText('Filed')
      await capture(p, 'phone-report')
      await tap('Back to flight')
      await tap('Flights')
      await tap('Upgrades')
      await expect(p.getByRole('dialog', { name: 'Flight journal' }).locator('.funds')).toHaveText(
        '4 data · 2 resources',
      )
      await tap('Return to flight')
      await tap('Flights')
      await tap('New & saved flights')
      await tap('Save flight')
      await tap('Replace save')
      await expect(p.locator('.flight-menu > .notice')).toContainText(
        pilot ? 'Cloud copy confirmed' : 'Flight saved on this device',
        ready,
      )
      if (pilot) {
        const stored = await pilot.saved('sol')
        expect(stored.missions.active).toBeNull()
        expect(stored.missions.reports).toMatchObject([
          { kind: 'survey' },
          { kind: 'baseline', proofs: [{ type: 'reading' }, { type: 'reading' }] },
        ])
      }
      await tap('Load Sol Campaign')
      await tap('Load flight')
      await expect(p.locator('dialog.flight-menu')).toHaveCount(0, ready)
      await board(p)
      await expect(office(p)).toContainText('Navigator · 5 merit')
      await expect(button(p, 'Two bearings')).toHaveCount(0)
      await tap('Reports')
      await expect(button(p, /^Two bearings/)).toHaveCount(1)
      await expect(button(p, /^First light/)).toHaveCount(1)
      await tap('Back to flight')
      expect(errors).toEqual([])
    } finally {
      await mobile.close()
    }
  } finally {
    await pilot?.close()
  }
})
