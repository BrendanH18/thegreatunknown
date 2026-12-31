import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { reachable, readableAction, snap } from './view'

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
  await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
  await expect(button(page, 'Start tutorial')).toBeInViewport({ ratio: 1 })
  await snap(page, 'briefing')
  await button(page, 'Start tutorial').click()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await expect(page.locator('#space')).toBeFocused()
  await stage(page, 'scan')
  await expect(page.locator('.fuel')).toContainText('18000 kg')
}

async function arm(page: Page, touch: boolean, review = true) {
  const click = (name: string) => (touch ? button(page, name).tap() : button(page, name).click())
  await stage(page, 'scan')
  await expect(page.locator('#space')).toBeFocused()
  if (touch) {
    const strip = (await lesson(page).boundingBox())!
    const sound = (await page.locator('.flight-sound').boundingBox())!
    expect(sound.y + sound.height).toBeLessThanOrEqual(strip.y)
    await reachable(button(page, 'Skip lesson'))
    await reachable(button(page, 'Fly silent'))
  }
  await snap(page, 'scan')
  if (touch) await page.locator('.scan').tap()
  else await page.keyboard.press('f')
  await stage(page, 'scanning')
  await advance(page, 260)
  await stage(page, 'collect')
  if (touch) await page.locator('.scan').tap()
  else await page.keyboard.press('c')
  await stage(page, 'orbit')
  await snap(page, 'surveyed')
  if (touch) {
    await page.locator('.tgu .maps').tap()
    await page.locator('dialog[open] .choices button').filter({ hasText: /Orbit/ }).tap()
  } else await page.keyboard.press('m')
  await stage(page, 'edit')
  const p = orbit(page)
  const prograde = p.locator('[name="prograde"]')
  await reachable(button(page, 'Use 10 m/s'))
  await snap(page, 'edit')
  await prograde.fill('11')
  await stage(page, 'correct')
  await click('Show control')
  await expect(prograde).toBeFocused()
  await expect(prograde).toHaveAttribute('data-lesson-field', '')
  await expect(p.locator('.execute')).toBeDisabled()
  if (touch) {
    const time = p.locator('[name=time]')
    const normal = p.locator('[name=normal]')
    const radial = p.locator('[name=radial]')
    await time.fill('61')
    await normal.fill('-2')
    await radial.fill('1')
    for (const [field, label, value] of [
      [time, 'Use 60 s', '60'],
      [prograde, 'Use 10 m/s', '10'],
      [normal, 'Use 0 m/s', '0'],
      [radial, 'Use 0 m/s', '0'],
    ] as const) {
      await click('Show control')
      await expect(field).toBeFocused()
      await expect(field).toHaveAttribute('data-lesson-field', '')
      await click(label)
      await expect(field).toHaveValue(value)
      await expect(p.locator('.execute')).toBeDisabled()
    }
  } else await prograde.fill('10')
  await stage(page, 'add')
  if (touch) await reachable(button(page, 'Add burn'))
  await click('Add burn')
  await stage(page, 'compare')
  await expect(page.locator('.fuel')).toContainText('18000 kg')
  await snap(page, 'preview')
  await expect(lesson(page)).toContainText('raise it by 35.4 km')
  if (review) {
    await click('Review burn')
    await stage(page, 'consent')
    await expect(lesson(page)).toContainText('3/3 · Fly')
    await expect(lesson(page)).toContainText('uses fuel and changes your orbit')
    await expect(lesson(page).locator('.brief')).toBeFocused()
    await page.keyboard.press('Enter')
    await stage(page, 'consent')
    await reachable(button(page, 'Execute next burn'))
    await expect(p.locator('.execute')).not.toBeFocused()
    await snap(page, 'decision')
    await click('Show control')
    await expect(p.locator('.model')).toBeFocused()
    await expect(p.locator('.execute')).not.toBeFocused()
  }
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await click('Execute next burn')
  await stage(page, 'countdown')
  await snap(page, 'armed')
}

test('a refused turn stays visible below Execute in the planner', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await page.keyboard.press('m')
  const chart = orbit(page)
  await chart.locator('[name=time]').fill('5')
  await chart.locator('[name=prograde]').fill('10')
  await button(page, 'Add burn').click()
  await button(page, 'Execute next burn').click()
  const notice = chart.locator('.message')
  await expect(notice).toContainText('Not enough time to turn')
  await expect(notice).toBeInViewport({ ratio: 0.99 })
})

test('steering too late to turn back offers a later lesson burn before arming', async ({
  page,
}) => {
  await page.addInitScript(installClock)
  await ready(page)
  await arm(page, false)
  // A 1.5 s pitch and 5.3 s of free spin leave the ship about 130° off
  // course with 17 s to ignition. Use the original burn after the takeover.
  await advance(page, 2142)
  await page.keyboard.down('w')
  await advance(page, 90)
  await page.keyboard.up('w')
  await advance(page, 318)
  await button(page, 'Review saved burn').click()
  await stage(page, 'compare')
  await button(page, 'Execute next burn').click()
  await stage(page, 'late')
  await expect(lesson(page)).toContainText('Not enough time to turn')
  await expect(page.locator('.guidance')).toBeHidden()
  await snap(page, 'turn-refused')
  await button(page, 'Use 60 s').click()
  await stage(page, 'update')
  await button(page, 'Update burn').click()
  await stage(page, 'compare')
  await button(page, 'Execute next burn').click()
  await stage(page, 'countdown')
  await advance(page, 3700)
  await stage(page, 'check')
})

test('a late abort offers the same burn and remembers success before opening the results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(installClock)
  await ready(page)
  await arm(page, false)
  await advance(page, 1500)
  await button(page, 'Abort burn').click()
  await stage(page, 'stopped')
  const review = button(page, 'Review saved burn')
  await reachable(review)
  await snap(page, 'late-stop')
  // Both the CTA background and its label used to be dark blue here.
  await readableAction(review)
  await review.click()
  await stage(page, 'compare')
  await button(page, 'Return to flight').click()
  await advance(page, 120)
  await stage(page, 'stopped')
  await reachable(review)
  if (test.info().project.name === 'webkit') {
    await page.keyboard.press('m')
    await stage(page, 'review')
  } else {
    await review.click()
    await stage(page, 'compare')
  }
  await expect(orbit(page).locator('.execute')).toBeEnabled()
  await expect(page.locator('.guidance')).toBeHidden()
  await snap(page, 'late-compare')
  await button(page, 'Execute next burn').click()
  await stage(page, 'countdown')
  await advance(page, 2330)
  await stage(page, 'check')
  await expect(lesson(page)).toContainText('Apoapsis raised by 35.4 km')
  await snap(page, 'late-result')
  await page.reload()
  await stage(page, 'replay')
  await reachable(button(page, 'Replay lesson'))
})

test('finite burn compares its committed turning radius to the one-burn forecast', async ({
  page,
}) => {
  test.setTimeout(650_000)
  await page.addInitScript(installClock)
  await ready(page)
  await arm(page, false)
  await advance(page, 1800)
  await expect(lesson(page)).toContainText('Watch for a higher apoapsis after the burn')
  await advance(page, 1440)
  await expect(lesson(page)).toContainText('Watch your speed at zero')
  await advance(page, 344)
  await stage(page, 'firing')
  await snap(page, 'ignition')
  await advance(page, 100)
  await stage(page, 'check')
  await expect(lesson(page)).toContainText('Apoapsis raised by 35.4 km')
  await expect(page.locator('.objective')).toContainText('Burn complete')
  await page.keyboard.press('m')
  await stage(page, 'done')
  const text = await lesson(page).innerText()
  expect(text).toContain('3/3 · Fly')
  expect(text).toContain('Lesson complete')
  expect(text).toContain('You raised your apoapsis by 35.4 km')
  expect(text).toContain('preview a Moon trip in Maps → Autopilot')
  const manual = orbit(page).locator('.manualMoon')
  const instructions = manual.locator('summary')
  await expect(instructions).toBeVisible()
  await expect(manual.locator('p')).toBeHidden()
  await instructions.click()
  await expect(manual.locator('p')).toBeVisible()
  await expect(manual).toContainText('This device keeps your previous Exploration · Earth flight')
  await expect(manual).toContainText('stock engine. Allow up to 250 kg for steering.')
  await expect(manual).toContainText('Orbit → Moon course')
  await instructions.click()
  const kilograms = parseInt((await page.locator('.mass').textContent()) ?? '', 10)
  expect(kilograms).toBeLessThan(17_998)
  expect(kilograms).toBeGreaterThan(17_900)
  const match =
    /Before ([\d.]+).*Preview ([\d.]+).*Measured ([\d.]+).*\(([-\d.]+) m vs preview\)/s.exec(text)
  expect(match).toBeTruthy()
  const [before, predicted, actual, residual] = match!.slice(1).map(Number)
  expect(text).toContain('km above Earth')
  expect(before).toBeCloseTo(400, 0)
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
    await reachable(button(page, 'Preview Moon trip'))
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
  await button(page, 'Preview Moon trip').click()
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
  test('executing straight from the preview earns the same first burn on touch', async ({
    page,
  }) => {
    test.setTimeout(650_000)
    await page.addInitScript(installClock)
    await ready(page)
    await arm(page, true, false)
    await advance(page, 3684)
    await stage(page, 'check')
    await snap(page, 'complete')
    await page.locator('.tgu .maps').tap()
    await page.locator('dialog[open] .choices button').filter({ hasText: /Orbit/ }).tap()
    await stage(page, 'done')
    await expect(lesson(page)).toContainText('You raised your apoapsis by 35.4 km')
    await expect(orbit(page).locator('.execute')).toBeDisabled()
    await snap(page, 'direct-result')
    await button(page, 'Finish lesson').tap()
    await stage(page, 'replay')
    await expect(orbit(page)).toBeHidden()
    await expect(page.locator('#space')).toBeFocused()
    await expect(page.locator('.guidance')).toBeHidden()
  })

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
      for (const name of ['Recentre camera', 'Abort burn', 'Hide tips'])
        await reachable(button(page, name))
      const speaker = page.locator('.flight-sound .soundOptions')
      await reachable((await speaker.isVisible()) ? speaker : button(page, 'Fly silent'))
      await button(page, 'Recentre camera').tap()
      await stage(page, 'countdown')
      await snap(page, 'countdown-' + width)
    }
    await page.setViewportSize({ width: 390, height: 720 })
    await advance(page, 80)
    await button(page, 'Abort burn').tap()
    await stage(page, 'stopped')
    await expect(page.locator('.fuel')).toContainText(/1799[89]|18000/)
    await expect(page.locator('#space')).toBeFocused()
    const sound = (await page.locator('.flight-sound').boundingBox())!
    const strip = (await lesson(page).boundingBox())!
    const feedback = (await page.locator('.objective').boundingBox())!
    expect(sound.y + sound.height).toBeLessThanOrEqual(strip.y)
    expect(strip.y + strip.height).toBeLessThanOrEqual(feedback.y)
    await snap(page, 'aborted')
    await page.keyboard.press('m')
    await stage(page, 'review')
    await expect(orbit(page).locator('.forecast')).toContainText('1 of 1 burns covered')
    await expect(lesson(page)).not.toContainText('Measured')
    await expect(button(page, 'Try again')).toBeHidden()
    await orbit(page).locator('[name=normal]').fill('3')
    await stage(page, 'reset')
    await button(page, 'Show control').tap()
    await reachable(button(page, 'Reset'))
    await expect(button(page, 'Reset')).not.toBeFocused()
    await button(page, 'Reset').tap()
    await stage(page, 'review')
    await expect(orbit(page).locator('.forecast')).toContainText('1 of 1 burns covered')
    await reachable(button(page, 'Review saved burn'))
    await button(page, 'Clear all burns').scrollIntoViewIfNeeded()
    await reachable(button(page, 'Clear all burns'))
    await expect(button(page, 'Clear all burns')).not.toBeFocused()
    await snap(page, 'review')
    await button(page, 'Clear all burns').tap()
    await stage(page, 'retry')
    await snap(page, 'retry')
    await button(page, 'Try again').tap()
    await stage(page, 'edit')
    await expect(orbit(page).locator('.execute')).toBeDisabled()
    await expect(lesson(page)).not.toContainText('Measured')
  })
})
