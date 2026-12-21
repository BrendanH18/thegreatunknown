import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from './view'

// The I205 pilot, using the production entry. Only rAF time is scheduled.
test.use({ viewport: { width: 880, height: 540 } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const lesson = (page: Page) => page.locator('.lesson')
const orbit = (page: Page) => page.getByRole('dialog', { name: 'Orbit planner' })
const stage = (page: Page, step: string) => expect(lesson(page)).toHaveAttribute('data-stage', step)

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  await page.addInitScript(() =>
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    ),
  )
})

async function ready(page: Page) {
  await page.goto('/play')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await expect(page.locator('#space')).toBeFocused()
  await stage(page, 'offer')
  await expect(page.locator('.fuel')).toContainText('18000 kg')
}

async function arm(page: Page, touch: boolean) {
  const click = (name: string) => (touch ? button(page, name).tap() : button(page, name).click())
  await click('Start lesson')
  await stage(page, 'scan')
  await expect(page.locator('#space')).toBeFocused()
  await snap(page, 'scan')
  if (touch) await page.locator('.scan').tap()
  else await page.keyboard.press('f')
  await stage(page, 'scanning')
  await advance(page, 260)
  await stage(page, 'collect')
  if (touch) await page.locator('.scan').tap()
  else await page.keyboard.press('c')
  await stage(page, 'orbit')
  if (touch) {
    await page.locator('.tgu .maps').tap()
    await page.locator('dialog[open] .choices button').filter({ hasText: /Orbit/ }).tap()
  } else await page.keyboard.press('m')
  await stage(page, 'edit')
  const p = orbit(page)
  const prograde = p.locator('[name="prograde"]')
  await prograde.fill('11')
  await stage(page, 'correct')
  await expect(p.locator('.execute')).toBeDisabled()
  await prograde.fill('10')
  await stage(page, 'add')
  await click('Add burn')
  await stage(page, 'compare')
  await expect(page.locator('.fuel')).toContainText('18000 kg')
  await snap(page, 'preview')
  await click('I compared Ap')
  await stage(page, 'consent')
  await expect(lesson(page)).toContainText('3/3 · Fly')
  await expect(lesson(page)).toContainText('uses fuel and changes your orbit')
  await click('Show control')
  await expect(p.locator('.model')).toBeFocused()
  await expect(p.locator('.execute')).not.toBeFocused()
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await click('Execute next burn')
  await stage(page, 'countdown')
  await snap(page, 'armed')
}

test('finite burn compares its committed turning radius to the one-burn forecast', async ({
  page,
}) => {
  test.setTimeout(650_000)
  await page.addInitScript(installClock)
  await ready(page)
  await arm(page, false)
  await advance(page, 3584)
  await stage(page, 'firing')
  await snap(page, 'ignition')
  await advance(page, 100)
  await stage(page, 'check')
  await expect(page.locator('.objective')).toContainText('Burn complete')
  await page.keyboard.press('m')
  await stage(page, 'done')
  const text = await lesson(page).innerText()
  expect(text).toContain('3/3 · Fly')
  expect(text).toContain('Lesson complete')
  expect(text).toMatch(/You raised the far side of your orbit by 35\.\d\d km/)
  expect(text).toContain('save first')
  expect(text).toContain('stock engine and a full tank')
  expect(text).toContain('Review a Moon transfer in Autopilot')
  expect(text).toContain('advanced manual burns')
  expect(text).toContain('Orbit → Moon course')
  const kilograms = parseInt((await page.locator('.mass').textContent()) ?? '', 10)
  expect(kilograms).toBeLessThan(17_998)
  expect(kilograms).toBeGreaterThan(17_900)
  const match =
    /Before ([\d.]+).*Preview ([\d.]+).*Measured ([\d.]+).*\(([-\d.]+) m vs preview\)/s.exec(text)
  expect(match).toBeTruthy()
  const [before, predicted, actual, residual] = match!.slice(1).map(Number)
  expect((actual! - before!) * 1000).toBeGreaterThan(35_000)
  expect((actual! - before!) * 1000).toBeLessThan(35_800)
  expect(Math.abs(residual!)).toBeLessThan(1)
  expect(Math.abs(actual! - predicted!)).toBeLessThan(0.011)
  console.log(text, await page.locator('.fuel').innerText())
  await snap(page, 'measured')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await reachable(button(page, 'Finish lesson'))
    await reachable(button(page, 'Fly to the Moon'))
    await reachable(button(page, 'Return to flight'))
    await expect(lesson(page).locator('.brief')).toBeInViewport({ ratio: 1 })
    await snap(page, 'measured-' + width)
  }
  await page.setViewportSize({ width: 880, height: 540 })

  // A new draft is the pilot's own plan, even when it matches the lesson.
  const chart = orbit(page)
  await expect(chart.locator('.forecast')).toContainText('Forecast ready')
  const fuel = await page.locator('.fuel').innerText()
  for (const value of ['10', '11', '10']) {
    await chart.locator('[name="prograde"]').fill(value)
    await stage(page, 'busy')
    await expect(chart.locator('.execute')).toBeDisabled()
    await expect(lesson(page)).not.toContainText('Choose Add burn')
  }
  await snap(page, 'held-draft')
  await chart.getByRole('button', { name: 'Reset', exact: true }).click()
  await stage(page, 'done')
  expect(await lesson(page).innerText()).toBe(text)
  await button(page, 'Return to flight').click()
  await stage(page, 'done')
  await advance(page, 60)
  await page.keyboard.press('m')
  await expect(chart.locator('.forecast')).toContainText('Forecast ready')
  await stage(page, 'done')
  expect(await lesson(page).innerText()).toBe(text)
  await expect(page.locator('.fuel')).toHaveText(fuel, { useInnerText: true })
  await expect(chart.locator('.execute')).toBeDisabled()
  await snap(page, 'held-result')
  await button(page, 'Fly to the Moon').click()
  const computer = page.getByRole('dialog', { name: 'Autopilot' })
  await expect(computer.getByRole('radio', { name: 'Fly to…' })).toBeChecked()
  await expect(computer.getByRole('radio', { name: 'Moon', exact: true })).toBeChecked()
  await expect(button(page, 'Engage')).toBeEnabled({ timeout: 60000 })
  await snap(page, 'moon-transfer')
  await button(page, 'Return to flight').click()
  await expect(page.locator('.tgu .name')).toHaveText('Earth')
  await expect(page.locator('.tgu .mass')).toHaveText(kilograms + ' kg')
  await stage(page, 'replay')
  await page.keyboard.press('m')
  await button(page, 'Replay lesson').click()
  await stage(page, 'edit')
  await expect(lesson(page)).not.toContainText('Measured')
  await expect(page.locator('.fuel')).toHaveText(fuel, { useInnerText: true })
})

test.describe('compact', () => {
  test.use({ viewport: { width: 390, height: 720 }, hasTouch: true })
  test('touch pilot aborts before ignition, retains the original plan and sees no success', async ({
    page,
  }) => {
    await page.addInitScript(installClock)
    await ready(page)
    await arm(page, true)
    for (const [width, height] of [
      [320, 480],
      [480, 320],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const name of ['Recenter camera', 'Abort burn', 'Skip lesson'])
        await reachable(button(page, name))
      const speaker = page.locator('.flight-sound .soundOptions')
      await reachable((await speaker.isVisible()) ? speaker : button(page, 'Fly silent'))
      await button(page, 'Recenter camera').tap()
      await stage(page, 'countdown')
      await snap(page, 'countdown-' + width)
    }
    await page.setViewportSize({ width: 390, height: 720 })
    await advance(page, 80)
    await button(page, 'Abort burn').tap()
    await stage(page, 'stopped')
    await expect(page.locator('.fuel')).toContainText(/1799[89]|18000/)
    await expect(page.locator('#space')).toBeFocused()
    await snap(page, 'aborted')
    await page.keyboard.press('m')
    await stage(page, 'review')
    await expect(orbit(page).locator('.forecast')).toContainText('1 of 1 burns covered')
    await expect(lesson(page)).not.toContainText('Measured')
  })
})
