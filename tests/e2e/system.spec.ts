import { expect, test } from '@playwright/test'
import { touchViewport } from './touch'

const ready = { timeout: 60_000 }

test.describe('System chart on a short phone', () => {
  test.use(touchViewport(320, 568))

  test('a journal alias keeps the selected ID and cannot shadow another world', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const tap = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
    const open = async () => {
      await tap('Open map')
      await tap(/^System/)
    }
    async function rename(from: RegExp, to: string) {
      await tap('Flights')
      await tap('Flight journal')
      await tap('Surveyed 1')
      await tap(from)
      await tap('Rename')
      await page.getByLabel('New alias').fill(to)
      await tap('Apply alias')
      await expect(page.locator('.flight-journal article h3')).toHaveText(to)
      await tap('Return to flight')
    }

    await page.goto('/play?mode=sandbox')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await tap(/^Scan/)
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeVisible(ready)
    await rename(/^Earth /, 'Blue Lantern')
    const feedback = page.locator('.mission:visible .objectiveText')
    await tap('Frame target · Blue Lantern')
    await expect(feedback).toHaveText('Camera facing Blue Lantern')
    await open()
    const chart = page.getByRole('dialog', { name: 'System chart' })
    const search = chart.getByRole('searchbox')
    const selected = chart.locator('.selection strong')
    const rows = chart.locator('.results button')
    await search.fill('blue lantern')
    await expect(selected).toHaveText('Blue Lantern (Earth)')
    await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')
    await search.fill('Earth')
    await expect(rows.first()).toHaveAccessibleName(/^Blue Lantern \(Earth\)/)
    await tap('Return to flight')
    await rename(/^Blue Lantern /, 'Moon')
    const alias = 'Earth (alias Moon)'
    await expect(page.locator('.choose')).toHaveAccessibleDescription(alias)
    await tap('Frame target · ' + alias)
    await expect(feedback).toHaveText('Camera facing ' + alias)
    await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
    await open()
    await search.fill('Moon')
    await expect(selected).toHaveText(alias)
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toHaveAccessibleName(/^Moon \d/)
    await expect(rows.last()).toHaveAccessibleName(/^Earth \(alias Moon\) \d/)
    await expect(rows.last()).toHaveAttribute('aria-pressed', 'true')
    await expect(rows.first()).toBeInViewport({ ratio: 0.95 })
    await expect(rows.last()).toBeInViewport({ ratio: 0.95 })
    await tap('Focus')
    const epoch = chart.locator('.epoch')
    await expect(epoch.locator('span')).toContainText(alias)
    // Just wide enough for the frame name and clock used to join the
    // two, reading as one word. Leave room or wrap onto separate lines.
    const width = await epoch.evaluate((row) => {
      const a = row.querySelector('span')!.getBoundingClientRect()
      const b = row.querySelector('time')!.getBoundingClientRect()
      return Math.ceil(innerWidth + a.right - b.left) + 2
    })
    await page.setViewportSize({ width, height: 568 })
    const frame = (await epoch.locator('span').boundingBox())!
    const time = (await epoch.locator('time').boundingBox())!
    expect(time.y >= frame.y + frame.height || time.x >= frame.x + frame.width + 8).toBe(true)
    await page.setViewportSize({ width: 320, height: 568 })
    await rows.first().tap()
    await expect(selected).toHaveText('Moon')
    await tap('Return to flight')
    await expect(page.locator('.choose')).toHaveAttribute('value', 'moon')
    await tap('Frame target · Moon')
    await expect(feedback).toHaveText('Moon is behind ' + alias)
    await open()
    await search.fill('Moon')
    await rows.last().tap()
    await tap('Return to flight')
    await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
  })
})

test('a different transfer preview hides first-hop advice without changing the target', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('/play?mode=sol')
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.press('n')
  const search = page.getByRole('searchbox')
  await search.fill('Phobos')
  await search.press('Enter')
  await expect(page.locator('.selection strong')).toHaveText('Phobos')
  await page.keyboard.press('Escape')
  await expect(page.locator('.choose')).toHaveAttribute('value', 'phobos')
  await page.keyboard.press('y')
  const pilot = page.getByRole('dialog', { name: 'Autopilot' })
  const hop = pilot.locator('.hop')
  await expect(hop).toHaveText('Phobos · fly to Mars first')
  await pilot.getByRole('radio', { name: 'Moon', exact: true }).click()
  await expect(pilot.locator('h3')).toHaveText('Fly to Moon')
  await expect(hop).toBeHidden()
  await expect(pilot.getByRole('button', { name: 'Engage' })).toBeEnabled(ready)
  await pilot.getByRole('radio', { name: 'Mars', exact: true }).click()
  await expect(hop).toBeVisible()
  await pilot.getByRole('radio', { name: 'Moon', exact: true }).click()
  await expect(hop).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.choose')).toHaveAttribute('value', 'phobos')
})
