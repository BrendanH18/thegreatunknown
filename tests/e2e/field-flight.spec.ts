import { expect, test, type Page } from '@playwright/test'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { enter, openPhone, restore, testPilot } from './testPilot.ts'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const walking = (page: Page) => page.getByRole('region', { name: 'Surface expedition' })

test('walk to an outcrop, restore the autosaved excursion on another device and board', async ({
  page,
  browser,
}, info) => {
  // Leave time for the powered climb, hover and ascent after boarding.
  test.setTimeout(480_000)
  const errors: string[] = []
  const pilot = info.project.name === 'chromium' ? await testPilot() : undefined
  const collect = info.project.name === 'webkit' ? 'J' : 'C'
  const capture = async (p: Page, view: string) => {
    if (process.env.FIELD_CAPTURE)
      await p.screenshot({
        path: 'artifacts/expansion/field/live/' + info.project.name + '-' + view + '.png',
      })
  }
  async function open(p: Page) {
    p.on('pageerror', (error) => errors.push(error.message))
    await p.addInitScript((collect) => {
      localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({
          preset: 'low',
          scale: 0.5,
          bindings: { pitchUp: 'KeyI', rollLeft: 'KeyU', collect: 'Key' + collect },
        }),
      )
    }, collect)
    await enter(p, p !== page, pilot)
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
    await expect(sample).toHaveAttribute('aria-keyshortcuts', collect)
    await expect(sample.locator('kbd')).toHaveText(collect)
    // Pressing a stick or the left trigger while walking must not leave a
    // flight warning behind the deck. Brisk pace confirms a real pad poll.
    const pad = await page.evaluateHandle(() => {
      const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }))
      const pad = {
        index: 0,
        id: 'test',
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons,
      }
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
      return (pressed: number[]) => {
        buttons.forEach((button, index) => {
          button.pressed = pressed.includes(index)
          button.value = Number(button.pressed)
        })
      }
    })
    const brisk = button(page, 'Brisk pace')
    await page.keyboard.press('Backquote')
    await expect(page.locator('.telemetry')).toContainText('padStatus ready', ready)
    await pad.evaluate((set) => set([6, 8, 10, 11]))
    await expect(page.locator('.telemetry')).toContainText('padIndex 0')
    await pad.evaluate((set) => set([6, 7, 8, 10, 11]))
    await expect(brisk).toHaveAttribute('aria-pressed', 'true')
    expect(await page.locator('.objectiveText').textContent()).not.toContain('Board the ship')
    await expect(walking(page).locator('.ldHint')).toContainText('Walk within 2.5 m')
    await pad.evaluate((set) => set([]))
    await expect(brisk).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Backquote')
    await page.keyboard.press(collect.toLowerCase())
    await expect(walking(page).locator('.ldHint')).toContainText('Move within 2.5 m')
    await capture(page, 'out-of-reach')
    await click('Face target')
    await capture(page, 'egress')
    await expect(button(page, 'Walk forward').locator('kbd')).toHaveText('I')
    await expect(button(page, 'Strafe left')).toHaveAttribute('aria-keyshortcuts', 'U')
    await page.locator('#space').focus()
    const forward = button(page, 'Walk forward')
    await page.keyboard.down('w')
    await expect(forward).not.toHaveClass(/held/)
    await page.keyboard.up('w')
    // A quick tap already takes a short step.
    const walked = walking(page).locator('.ldPlace span')
    await expect(walked).toContainText('0.0 m walked')
    await forward.click()
    await expect(walked).not.toContainText('0.0 m walked')
    await expect(walked).toContainText('0.0 m/s')
    await page.keyboard.down('i')
    try {
      await expect(forward).toHaveClass(/held/)
      await expect(sample).toBeEnabled(ready)
    } finally {
      await page.keyboard.up('i')
    }
    await expect(button(page, 'Board')).toBeDisabled()
    await expect(walking(page).locator('.ldHint')).toHaveText('Collect sample', ready)
    await capture(page, 'in-reach')
    if (pilot) await sample.click()
    else {
      await pad.evaluate((set) => set([9]))
      await expect(walking(page)).toBeHidden()
      await pad.evaluate((set) => set([]))
      await page.keyboard.press(collect.toLowerCase())
      await page.keyboard.press('Shift+' + collect.toLowerCase())
      await page.keyboard.press('Escape')
      await expect(sample).toBeEnabled()
      if (collect !== 'C') await page.keyboard.press('c')
      await expect(button(page, 'Field log')).toContainText('0/4 sites')
      await page.keyboard.down('Shift')
      await expect(brisk).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('Escape')
      await expect(walking(page)).toBeHidden()
      await page.keyboard.press(collect.toLowerCase())
      await page.keyboard.press('Escape')
      await page.keyboard.up('Shift')
      await expect(sample).toBeEnabled()
      await expect(brisk).toHaveAttribute('aria-pressed', 'false')
      await page.keyboard.down('Shift')
      await expect(brisk).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.down(collect.toLowerCase())
      await page.keyboard.down(collect.toLowerCase())
      await page.keyboard.up(collect.toLowerCase())
      await page.keyboard.up('Shift')
    }
    await expect(sample).toBeDisabled()
    await expect(button(page, 'Field log')).toContainText('1/4 sites')
    await expect(walking(page).locator('.ldHint')).toContainText('orange glass beads')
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
    const slot = await autosaved(page, 'sandbox', !!pilot)
    expect(slot).toMatchObject({ frame: 'moon', landed: true })
    await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(/Exploring Moon/)
    if (pilot) {
      const record = await pilot.saved('sandbox', slot.digest)
      expect(record.expedition.walker.bodyId).toBe('moon')
      expect(record.expedition.samples).toHaveLength(1)
    }
    const mobile = await openPhone(page, browser, pilot)
    try {
      const p = await mobile.newPage()
      const tap = (name: string) => button(p, name).tap()
      await open(p)
      const excursion = await restore(p, 'sandbox', pilot)
      if (!pilot) expect(excursion.digest).toBe(slot.digest)
      await expect(button(p, 'Load Sandbox')).toHaveAccessibleDescription(/Exploring Moon/, ready)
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
        expect((await flightStorage(p, 'sandbox'))?.slot).toEqual(excursion)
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
      await expect(instruction).toContainText('Mission · Step outside', ready)
      await expect(instruction).toBeInViewport()
      await capture(p, 'phone-mission')
      await tap('Field log')
      await expect(restored).toHaveText(description, { useInnerText: true })
      await tap('Close field log')
      await expect(p.locator('.landingDeck:visible .ldFuel')).toHaveText(fuel)
      const panel = p.locator('.landingDeck:visible')
      const help = panel.locator('.ldHelp')
      await expect(help).toContainText('Launch sets a 3 m/s climb')
      await tap('Launch')
      await expect(panel.locator('.ldMotion')).toContainText('Up', ready)
      await expect(panel.locator('.ldFuel')).not.toHaveText(fuel, ready)
      await expect(help).toContainText('Auto → To orbit')
      await expect(help).not.toContainText('0.5 m/s down')
      await expect(instruction).toContainText('Mission · Land on clear ground to collect a sample')
      await help.scrollIntoViewIfNeeded()
      await capture(p, 'phone-climb')
      await p.setViewportSize({ width: 1170, height: 832 })
      await expect(panel.locator('.ldMotion b').nth(1)).toHaveText('3.00', ready)
      await capture(p, 'climb')
      await tap('Pause')
      await expect(panel.locator('.ldForecast')).toHaveText('Impact risk without thrust')
      await capture(p, 'paused-climb')
      await tap('Resume')
      await tap('Zero rates')
      await expect(help).toContainText('Hover uses fuel')
      await expect(panel.locator('.ldMotion b').nth(1)).toHaveText('0.00', ready)
      await capture(p, 'hover')
      await tap('Auto ▾')
      await tap('To orbit')
      await expect(panel.locator('.ldStatus')).toHaveText('To orbit', ready)
      await expect(help).toContainText('final burn')
      await expect(panel.locator('.ldPower')).toHaveText('100.0%', ready)
      await capture(p, 'ascent')
      await tap('Cut thrust')
      await expect(panel.locator('.ldStatus')).toHaveText('Manual')
      await expect(panel.locator('.ldPower')).toHaveText('0.0%')
      await expect(panel.getByRole('slider')).toHaveValue('0')
      expect(errors).toEqual([])
    } finally {
      await mobile.close()
    }
  } finally {
    await pilot?.close()
  }
})
