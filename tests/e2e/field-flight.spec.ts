import { expect, test, type Page } from '@playwright/test'
import { testPilot } from './testPilot.ts'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const walking = (page: Page) => page.getByRole('region', { name: 'Surface expedition' })

test('walk to an outcrop, save outside, restore on a second device and board', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(360000)
  const errors: string[] = []
  const pilot = info.project.name === 'chromium' ? await testPilot() : undefined
  const capture = async (p: Page, view: string) => {
    if (process.env.FIELD_CAPTURE)
      await p.screenshot({
        path: 'artifacts/expansion/field/live/' + info.project.name + '-' + view + '.png',
      })
  }
  async function open(p: Page) {
    p.on('pageerror', (error) => errors.push(error.message))
    await p.addInitScript(() => {
      localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({
          preset: 'low',
          scale: 0.5,
          bindings: { pitchUp: 'KeyI', rollLeft: 'KeyU' },
        }),
      )
    })
    // Start fresh on the second device to exercise the manual transfer
    // and Load controls independently of the automatic resume path.
    if (pilot) {
      await pilot.signIn(p)
      if (p !== page) await button(p, 'New flight').click()
    } else await p.goto('/play?mode=sol')
    await expect(p.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  }
  try {
    await page.setViewportSize({ width: 1280, height: 760 })
    await open(page)
    const click = (name: string) => button(page, name).click()
    await click('Fly silent')
    await click('Flights')
    await click('New & saved flights')
    await click('Landing')
    await page.getByLabel('Seed', { exact: true }).fill('1')
    await click('Practice landing')
    await click('Start flight')
    const lander = page.locator('.landingDeck:visible')
    await expect(lander.locator('.ldBody')).toHaveText('Moon', ready)
    await lander.locator('.ldSettle').click()
    await lander.locator('.ldPace').click()
    await expect(button(page, 'Step outside')).toBeEnabled({ timeout: 160000 })
    const fuel = await lander.locator('.ldFuel').innerText()
    await click('Flights')
    await click('Missions')
    await click('Ground truth')
    await click('Accept mission')
    await click('Back to flight')
    await expect(lander.locator('.ldMission')).toContainText('Step outside', ready)
    await expect(lander.locator('.ldMission')).toBeInViewport()
    await click('Step outside')
    await expect(walking(page)).toBeVisible()
    await expect(button(page, 'Flying silently · Sound options')).toBeInViewport()
    await expect(walking(page).locator('.ldHint')).toContainText('Walk within 2.5 m', ready)
    await expect(button(page, 'Launch')).toBeHidden()
    const sample = button(page, 'Collect sample')
    await expect(sample).toBeDisabled()
    await click('Face target')
    await capture(page, 'egress')
    await expect(button(page, 'Walk forward').locator('kbd')).toHaveText('I')
    await expect(button(page, 'Strafe left')).toHaveAttribute('aria-keyshortcuts', 'U')
    await page.locator('#space').focus()
    const forward = button(page, 'Walk forward')
    await page.keyboard.down('w')
    await expect(forward).not.toHaveClass(/held/)
    await page.keyboard.up('w')
    await page.keyboard.down('i')
    try {
      await expect(forward).toHaveClass(/held/)
      await expect(sample).toBeEnabled(ready)
    } finally {
      await page.keyboard.up('i')
    }
    await expect(button(page, 'Board')).toBeDisabled()
    await expect(walking(page).locator('.ldHint')).toHaveText('Collect sample', ready)
    await sample.click()
    await expect(sample).toBeDisabled()
    await capture(page, 'sample')
    await click('Field log')
    await expect(button(page, 'Close field log')).toBeVisible()
    const entry = page.getByRole('dialog', { name: 'Field log' }).getByRole('listitem')
    await expect(entry).toHaveCount(1)
    await expect(entry).toContainText('Moon')
    await expect(entry).toContainText('orange glass beads')
    const description = await entry.innerText()
    await capture(page, 'log')
    await click('Close field log')
    await click('Flights')
    await click('New & saved flights')
    await click('Save flight')
    await expect(page.locator('.flight-menu > .notice')).toContainText(
      pilot ? 'Cloud copy confirmed' : 'Flight saved on this device',
      ready,
    )
    if (pilot) {
      const record = await pilot.saved('sandbox')
      expect(record.expedition.walker.bodyId).toBe('moon')
      expect(record.expedition.samples).toHaveLength(1)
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
      const tap = (name: string) => button(p, name).tap()
      await open(p)
      await tap('Flights')
      if (pilot) {
        await tap('Account & saves')
        await expect(p.getByLabel('Save mode')).toHaveValue('sandbox', ready)
        await tap('Restore from cloud')
        await tap('Import save')
        await expect(p.getByRole('dialog', { name: 'Account & saves' })).toContainText(
          'Choose Saved flights',
          ready,
        )
        await tap('Saved flights')
      } else await tap('New & saved flights')
      // Stable Chrome caches the failed import. The next Load must
      // retry the deck with its styles and leave the original slot alone.
      if (info.project.name === 'chrome' || info.project.name === 'dev') {
        await p.route(/\/assets\/landing-[\w-]+\.js$/, (route) => route.abort(), { times: 1 })
        await tap('Load Sandbox')
        await tap('Load flight')
        await expect(p.locator('.flight-menu > .notice')).toContainText(
          'Surface download interrupted',
          ready,
        )
        await expect(walking(p)).toHaveCount(0)
      }
      await tap('Load Sandbox')
      await tap('Load flight')
      await expect(walking(p)).toBeVisible(ready)
      await expect(p.locator('.landingDeck:visible')).toHaveCSS('position', 'fixed')
      const board = button(p, 'Board')
      await expect(board).toBeDisabled()
      await tap('Flights')
      await tap('Missions')
      const mission = p.getByRole('dialog', { name: 'Missions', exact: true })
      await expect(mission).toContainText('Ground truth')
      await expect(mission).toContainText('1 of 3 complete')
      await capture(p, 'mission')
      await tap('Back to flight')
      await tap('Field log')
      const restored = p.getByRole('dialog', { name: 'Field log' }).getByRole('listitem')
      await expect(restored).toHaveText(description, { useInnerText: true })
      await tap('Close field log')
      await tap('Guide to ship')
      await tap('Face target')
      await capture(p, 'return')
      const key = button(p, 'Walk forward')
      await key.hover()
      await p.mouse.down()
      try {
        await expect(board).toBeEnabled(ready)
      } finally {
        await p.mouse.up()
      }
      await capture(p, 'boarding')
      await board.tap()
      await expect(walking(p)).toBeHidden()
      await expect(button(p, 'Field log')).toContainText('1 sample')
      const instruction = p.locator('.landingDeck:visible .ldMission')
      await expect(instruction).toContainText('Step outside', ready)
      await expect(instruction).toBeInViewport()
      await capture(p, 'phone-mission')
      await tap('Field log')
      await expect(restored).toHaveText(description, { useInnerText: true })
      await tap('Close field log')
      await expect(p.locator('.landingDeck:visible .ldFuel')).toHaveText(fuel)
      await tap('Launch')
      await expect(p.locator('.landingDeck:visible .ldMotion')).toContainText('Up', ready)
      await expect(p.locator('.landingDeck:visible .ldFuel')).not.toHaveText(fuel, ready)
      expect(errors).toEqual([])
    } finally {
      await mobile.close()
    }
  } finally {
    await pilot?.close()
  }
})
