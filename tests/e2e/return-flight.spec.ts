import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

const ready = { timeout: 60_000 }

async function sandbox(page: Page, info: TestInfo) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name: string | RegExp) => button(name).click()
  const office = page.getByRole('dialog', { name: 'Missions', exact: true })
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
  const panel = async (name: string) => {
    await click('Flights')
    await click(name)
  }
  const capture = async (name: string) => {
    if (process.env.FIELD_CAPTURE)
      await page.screenshot({
        path: 'artifacts/expansion/missions/live/' + info.project.name + '-' + name + '.png',
      })
  }
  const jump = async (system: string, fuel: number) => {
    await expect(button('Review jump')).toBeEnabled(ready)
    await click('Review jump')
    await click('Confirm jump')
    await expect(atlas).toHaveCount(0, ready)
    await expect(button('Flights')).toBeVisible(ready)
    await expect
      .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
      .toMatchObject({ version: 7, mode: 'sandbox', system, fuel: expect.closeTo(fuel, 2) })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  await panel('New & saved flights')
  await click('New flight')
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await page.getByLabel('Seed', { exact: true }).fill('1')
  await click(/^Sandbox · Earth/)
  await click('Start flight')
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  async function leaveSol() {
    await page.locator('#space').focus()
    await page.keyboard.press('g')
    await expect(atlas.locator('.sampleBar span')).toContainText('local', ready)
    const search = atlas.getByRole('searchbox')
    if (!(await search.isVisible())) await atlas.getByText('Filter list').click()
    await search.fill('hyg/16496')
    await search.press('Enter')
    await expect(atlas.locator('.identity small')).toContainText('hyg/16496')
    await jump('hyg/16496', 18000 - 500 / 3)
  }
  return { button, click, office, atlas, panel, capture, jump, leaveSol, errors }
}

test('an unscanned field assignment can find Sol without earning a return survey', async ({
  page,
}, info) => {
  test.setTimeout(175_000)
  const { click, button, panel, office, atlas, leaveSol, errors } = await sandbox(page, info)
  await panel('Missions')
  await click('Ground truth')
  await click('Accept mission')
  // A shortcut can follow Back before the next animation frame. Check the
  // focus handoff in the same task so a fast render cannot hide a missed key.
  const returned = await button('Back to flight').evaluate((back: HTMLButtonElement) => {
    back.click()
    return { focused: document.activeElement?.id, open: !!document.querySelector('dialog[open]') }
  })
  expect(returned).toEqual({ focused: 'space', open: false })
  await leaveSol()
  await panel('Missions')
  await expect(button('Find Sol in Galaxy')).toBeVisible(ready)
  await expect(office).toContainText('0 of 3 complete')
  await click('Returns')
  await expect(office).toContainText('Visit and scan another world')
  await click('Active')
  await click('Find Sol in Galaxy')
  await expect(atlas.locator('.identity small')).toContainText('sun · Visited', ready)
  await expect(button('Confirm jump')).toBeHidden()
  expect(errors).toEqual([])
})

test('follow a renamed world home, pay for both jumps and file a return reading', async ({
  page,
}, info) => {
  test.setTimeout(290_000)
  const { button, click, office, atlas, panel, capture, jump, leaveSol, errors } = await sandbox(
    page,
    info,
  )
  await click(/^Scan/)
  await expect(button(/^Collect/)).toBeEnabled(ready)
  // Leave the dust untouched. The return reading must take priority
  // on this one-button HUD, then restore the normal Collect command.
  await panel('Flight journal')
  await click('Surveyed 1')
  await click(/^Earth earth/)
  await click('Rename')
  await page.getByLabel('New alias').fill('Blue Lantern')
  await click('Apply alias')
  await expect(page.getByRole('article', { name: 'Record details' })).toContainText('Blue Lantern')
  await click('Return to flight')
  await expect(button('Select target')).toHaveAccessibleDescription('Blue Lantern')
  const mass = page.locator('.tgu .mass')
  await expect(mass).toHaveText('18000 kg')
  await leaveSol()
  await expect(mass).toHaveText('17833 kg')
  await panel('Missions')
  await click('Returns')
  await office.getByRole('searchbox').fill('earth')
  await click(/^Blue Lantern/)
  await expect(office).toContainText('Return signal')
  await expect(office.locator('.insignia')).toContainText('Blue Lantern · Sol')
  await expect(office.locator('.insignia')).toContainText('Catalogue name · Earth')
  await expect(office.locator('code')).toHaveCount(0)
  await capture('returns')
  await click('Accept mission')
  await expect(office).toContainText('0 of 1 complete')
  await click('Find Sol in Galaxy')
  await expect(atlas.locator('.identity small')).toContainText('sun', ready)
  await expect(button('Confirm jump')).toBeHidden()
  await capture('return-route')
  await page.keyboard.press('Escape')
  await expect(atlas).toHaveCount(0)
  await expect(button('Flights')).toBeVisible()
  // The atlas and the mission office pause flight time. The flight HUD
  // switches from a live cooldown to the return route when the drive is ready.
  await expect(page.locator('.tgu:visible .objectiveText')).toContainText(
    'Find the return system',
    { timeout: 100000 },
  )
  await panel('Missions')
  await click('Find Sol in Galaxy')
  await expect(atlas.locator('.identity small')).toContainText('sun', ready)
  await expect(button('Review jump')).toBeEnabled(ready)
  const quote = await atlas.locator('.fuel').innerText()
  expect(quote).toContain('Cost ≈166.67 kg')
  await click('Review jump')
  await atlas.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(atlas.locator('.identity small')).toContainText('sun · Visited')
  await expect(atlas.locator('.fuel')).toHaveText(quote, { useInnerText: true })
  await jump('sun', 18000 - 1000 / 3)
  await expect(mass).toHaveText('17667 kg')
  await panel('Missions')
  await click('Target Blue Lantern')
  await expect(button('Select target')).toHaveAccessibleDescription('Blue Lantern')
  await click(/^Scan/)
  await expect(button(/^Collect/)).toBeEnabled(ready)
  await panel('Missions')
  await expect(office).toContainText('Ready to file')
  await click('File report')
  await expect(office).toContainText('Surveyor · 3 merit')
  await click(/^Return signal/)
  await expect(office).toContainText('Blue Lantern')
  await expect(office.locator('.insignia')).toContainText('Catalogue name · Earth')
  await capture('return-report')
  await click('Back to flight')
  await panel('New & saved flights')
  const slot = await autosaved(page, 'sandbox')
  expect(slot).toMatchObject({ system: 'sun', frame: 'earth', target: 'earth', surveys: 1 })
  await click('Load Sandbox')
  await click('Load flight')
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await expect(button('Select target')).toHaveAccessibleDescription('Blue Lantern')
  await expect(mass).toHaveText('17667 kg')
  await panel('Missions')
  await expect(office).toContainText('Surveyor · 3 merit')
  await click('Reports')
  await expect(button(/^Return signal/)).toHaveCount(1)
  expect(errors).toEqual([])
})
