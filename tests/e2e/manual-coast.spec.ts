import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from '../m6-onboarding/view'
import { lowDetail, open } from './lowDetail'
import { resume } from './resumeGuest'

test.use({ hasTouch: true })

test('a paused coast reloads at the saved position with no warp or automatic ignition', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const time = chart.locator('[name=time]')
  const speed = chart.locator('[name=prograde]')
  await page.addInitScript(installClock)
  await open(page)
  await page.keyboard.press('m')
  await time.fill('2700')
  await speed.fill('10')
  await button('Add burn').click()
  await button('Coast at 1000× and execute next burn').click()
  await advance(page, 60)
  await button('Pause').click()
  await expect(page.locator('.guidance')).toContainText('coasting · Paused')
  await button('Flights').click()
  await button('New & saved flights').click()
  const menu = page.locator('dialog.flight-menu')
  await expect(menu).toContainText('Autosaved on this device', ready)
  await expect(menu).toContainText('Burn plan loads disarmed', ready)
  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await page.keyboard.press('m')
  // The clock adapter advances only full simulation ticks, even at 1000×.
  expect(Number(await time.inputValue())).toBeCloseTo(1700, 1)
  await expect(speed).toHaveValue('10')
  await expect(button('Coast at 100× and execute next burn')).toBeEnabled()
})

test('Orbit keeps a steering reserve and explains an older plan for the whole tank', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const { ship, time } = record.voyage.snapshot
  // 1,000 kg carries 680.3 m/s.
  Object.assign(ship.velocity, { x: 0, y: 1595 })
  ship.fuel = 1000
  Object.assign(record.voyage.snapshot, {
    nodes: [{ time: time + 900, prograde: 679, normal: 0, radial: 0 }],
  })
  await lowDetail(page)
  await resume(page, record)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const speed = chart.locator('[name=prograde]')
  const note = chart.locator('.validation')
  await expect(speed).toHaveValue('679')
  await expect(chart.locator('.forecast')).toContainText('Forecast ready', { timeout: 60_000 })
  await expect(chart.locator('.execute')).toBeDisabled()
  await expect(note).toHaveText('Plan exceeds available Δv · keeps 25 m/s for steering')
  await expect(chart.locator('.budget')).toHaveText('Δv  679.0 / 655.3 m/s')
  await page.screenshot({ path: test.info().outputPath('older-plan.png') })
  await speed.fill('680')
  await expect(note).toHaveText('Plan exceeds available Δv · keeps 25 m/s for steering')
  await expect(button('Update burn')).toBeDisabled()
  // Any cheaper plan is allowed, even one that still uses some of the reserve.
  await speed.fill('656')
  await expect(note).toHaveText('Draft burn')
  await expect(button('Update burn')).toBeEnabled()
  await speed.fill('655')
  await expect(note).toHaveText('Draft burn')
  await button('Update burn').click()
  await expect(chart.locator('.execute')).toBeEnabled({ timeout: 60_000 })
  await expect(note).toBeEmpty()
})

test('Orbit deletes a burn from a plan that is over the limit', async ({ page }) => {
  test.setTimeout(120_000)
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const { ship, time } = record.voyage.snapshot
  // 1,000 kg carries 680.3 m/s, of which 655 m/s can be planned.
  Object.assign(ship.velocity, { x: 0, y: 1595 })
  ship.fuel = 1000
  const burn = (after: number, prograde: number) => ({
    time: time + after,
    prograde,
    normal: 0,
    radial: 0,
  })
  Object.assign(record.voyage.snapshot, { nodes: [burn(900, 665), burn(1800, 1)] })
  await lowDetail(page)
  await resume(page, record)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const speed = chart.locator('[name=prograde]')
  const budget = chart.locator('.budget')
  const remove = chart.locator('.remove')
  await expect(budget).toContainText('666.0 / 655.3 m/s')
  await chart.getByRole('combobox', { name: 'Planned burn' }).selectOption({ index: 1 })
  await expect(speed).toHaveValue('1')
  await expect(remove).toBeEnabled()
  await page.screenshot({ path: test.info().outputPath('over-limit.png') })
  await remove.click()
  // What is left is still over the limit, and can go too.
  await expect(budget).toContainText('665.0 / 655.3 m/s')
  await expect(speed).toHaveValue('665')
  await remove.click()
  await expect(budget).toContainText('0.0 / 655.3 m/s')
})

test('Orbit executes a covered burn and explains a later one beyond the forecast', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await open(page)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const button = (name: string) => chart.getByRole('button', { name, exact: true })
  const time = chart.locator('[name=time]')
  const speed = chart.locator('[name=prograde]')
  const note = chart.locator('.validation')
  const ready = { timeout: 60_000 }
  await time.fill('60')
  await speed.fill('10')
  await button('Add burn').click()
  await expect(chart.locator('.execute')).toBeEnabled(ready)
  await button('+ New').click()
  await time.fill('1e308')
  await speed.fill('10')
  await expect(note).toHaveText('Choose a time within two years.')
  await expect(button('Add burn')).toBeDisabled()
  await expect(chart.locator('.clock')).toHaveText('From now over 100 years · Δv in m/s')
  await time.fill('9999999')
  await expect(note).toHaveText('Draft burn')
  await button('Add burn').click()
  await expect(chart.locator('.forecast')).toHaveText(
    'Partial path · 1 of 2 burns covered · Forecast limit reached',
    ready,
  )
  await expect(note).toHaveText('Forecast ends before burn 2')
  await expect(chart.locator('.execute')).toBeEnabled()
  await page.screenshot({ path: test.info().outputPath('distant.png') })
  await chart.locator('.execute').click()
  await expect(page.locator('.guidance')).toContainText('aligning', ready)
})

test('Orbit names the coast and keeps speed and Abort available at a distant burn', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const guidance = page.getByRole('group', { name: 'Burn guidance' })
  const factor = page.locator('.factor')
  await page.addInitScript(installClock)
  await open(page)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('[name=time]').fill('2700')
  await chart.locator('[name=prograde]').fill('10')
  await button('Add burn').click()
  const execute = button('Coast at 1000× and execute next burn')
  await expect(execute).toBeEnabled()
  await execute.scrollIntoViewIfNeeded()
  await reachable(execute)
  await snap(page, 'execute')
  await execute.click()
  await advance(page, 12)
  await expect(guidance).toContainText('Burn armed · coasting')
  await expect(factor).toHaveText('1000×')
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await snap(page, 'coast')

  await page.setViewportSize({ width: 375, height: 667 })
  const slower = button('Decrease time warp')
  const faster = button('Increase time warp')
  const abort = button('Abort burn')
  await expect(guidance.locator('.warp')).toBeVisible()
  for (const control of [slower, faster, abort]) await reachable(control)
  await slower.tap()
  await advance(page, 12)
  await expect(factor).toHaveText('100×')
  await snap(page, 'slowed')
  await faster.tap()
  await advance(page, 12)
  await expect(factor).toHaveText('1000×')
  await abort.tap()
  await advance(page, 12)
  await expect(guidance).toBeHidden()
  await expect(factor).toHaveText('1×')
  await page.keyboard.press('m')
  await expect(chart.locator('[name=prograde]')).toHaveValue('10')
  await expect(execute).toBeEnabled()
  await execute.tap()
  await advance(page, 160)
  await expect(guidance).toContainText('Guidance · aligning')
  await expect(factor).toHaveText('1×')
  await expect(guidance.locator('.ignition')).toHaveText(/^39\.\d s$/)
  await snap(page, 'align')
  await page.locator('.controls').tap()
  await button('Heading holds').tap()
  const holds = page.getByRole('dialog', { name: 'Heading holds' })
  await expect(holds).toHaveAccessibleDescription('Choosing a hold cancels the burn.')
  await expect(holds.locator('[aria-current]')).toHaveCount(0)
  await expect(button('Cancel')).toBeFocused()
  await expect(page.locator('.tgu > header .warp')).toBeHidden()
  await expect(page.locator('.mission')).toContainText('approaching burn')
  await reachable(holds.getByRole('button', { name: 'Abort burn' }))
  await snap(page, 'choose-hold')
  await page.keyboard.press('Enter')
  await expect(holds).toBeHidden()
  await expect(guidance).toContainText('Guidance · aligning')
  await expect(page.locator('.state small:last-child')).toHaveText('Guided')
  await button('Heading holds').tap()
  await button('Prograde · along velocity').tap()
  await advance(page, 12)
  await expect(guidance).toBeHidden()
  await expect(page.locator('.state small:last-child')).toHaveText('prograde')
  await expect(page.locator('.objectiveText')).toContainText('Burn cancelled by manual hold')
})

async function firstReading(page: Page) {
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const objective = page.locator('.objectiveText')
  const normal = chart.locator('[name=normal]')
  const course = button('Survey course')
  const fill = button('Fill draft')
  await page.setViewportSize({ width: 320, height: 480 })
  await lowDetail(page)
  await page.addInitScript(installClock)
  // In surfaceSurvey.test.ts, take log.snapshot() just before the Enceladus
  // reload with one bearing. Seed 1, 30° S, First light filed, Cut at Up
  // 100 m/s, then Scan after reaching 3 km Pad gap.
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/enceladus-bearing.txt', 'utf8'),
  ) as FlightRecord
  await resume(page, record)
  await advance(page, 5 * 60)
  await expect(objective).toContainText('Orbit → Survey course', { timeout: 15_000 })
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await button('Maps').tap()
  await button(/^Orbit/).tap()
  await reachable(course)
  await expect(button('Moon course')).toBeHidden()
  await course.tap()
  return { button, chart, objective, course, normal, fill }
}

test('a missed survey turn points the pilot to Approach from the flight warning', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const { button, chart, objective, fill } = await firstReading(page)
  await fill.tap()
  await button('Add burn').tap()
  await expect(chart.locator('.execute')).toBeEnabled()
  await button('Return to flight').tap()
  await advance(page, 5 * 60)
  await expect(objective).toContainText('Impact risk · Orbit → Review burn')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'survey-review')
  for (let i = 0; i < 4; i++) await button('Increase time warp').tap()
  await advance(page, 120 * 60, '.objectiveText', 'Burn missed')
  await expect(objective).toContainText('Burn missed · Prepare to land')
  await advance(page, 5 * 60)
  await expect(objective).toContainText('Impact risk · Prepare to land')
  await expect(page.locator('.factor')).toHaveText('1×')
  for (let i = 0; i < 4; i++) await button('Increase time warp').tap()
  await advance(page, 25 * 60, '.objectiveText', 'Landing controls → Approach')
  await advance(page, 6 * 60)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(objective).toContainText('Impact risk · Landing controls → Approach')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'survey-approach')
  await button('Flights').tap()
  await button('Landing controls').tap()
  await page.locator('.ldAuto').tap()
  await button('Approach').tap()
  await advance(page, 24)
  await expect(page.locator('.ldMission')).not.toContainText('Auto → Approach')
  await snap(page, 'survey-recovery')
})

test('Survey course turns the climb above Enceladus into a second bearing', async ({ page }) => {
  test.setTimeout(180_000)
  const { button, chart, objective, course, normal, fill } = await firstReading(page)

  // A fresh suggestion must leave the pilot's edits alone until Reset.
  await normal.fill('17')
  await expect(fill).toBeDisabled()
  await expect(normal).toHaveValue('17')
  await button('Reset').tap()
  // Centre the instructions between the proposed burn and its button.
  await chart.locator('.courseNext').scrollIntoViewIfNeeded()
  // The More cue rests on the last row until the pilot scrolls on.
  await chart.locator('.editor').evaluate((list) => list.scrollBy(0, 16))
  const offer = chart.locator('.courseEpoch')
  await expect(offer).toBeInViewport({ ratio: 0.99 })
  await reachable(fill)
  const quote = await offer.innerText()
  await snap(page, 'survey-course')
  await fill.tap()
  await expect(button('Add burn')).toBeEnabled()
  const sideways = await normal.inputValue()
  expect(Math.abs(Number(sideways))).toBeGreaterThan(0)
  expect(quote).toContain(`Normal ${sideways} m/s`)
  await expect(chart.locator('.execute')).toBeDisabled()
  await button('Add burn').tap()
  const execute = button('Coast at 100× and execute next burn')
  await expect(execute).toBeEnabled()
  await expect(chart.locator('.forecast')).toContainText('1 of 1 burns covered')
  await expect(course).toBeHidden()
  await expect(normal).toHaveValue(sideways)
  const summary = chart.locator('.burnSummary')
  await expect(summary).toContainText(`Normal ${sideways} m/s`)
  await chart.locator('.approval').scrollIntoViewIfNeeded()
  await reachable(execute)
  await expect(summary).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'survey-burn')

  await execute.tap()
  await advance(page, 12)
  await expect(page.locator('.factor')).toHaveText('100×')
  await advance(page, 120 * 60, '.objectiveText', 'Burn complete')
  await expect(objective).toContainText('Burn complete')
  await expect(page.locator('.factor')).toHaveText('1×')
  for (let i = 0; i < 4; i++) await button('Increase time warp').tap()
  await advance(page, 40 * 60, '.objectiveText', 'Return to 1×')
  await expect(objective).toContainText('Return to 1×')
  for (let i = 0; i < 4; i++) await button('Decrease time warp').tap()
  await advance(page, 16)
  await button(/^Scan/).tap()
  await advance(page, 5 * 60)
  await expect(objective).toContainText('Reading recorded')
  await button('Flights').tap()
  await button('Missions').tap()
  const office = page.getByRole('dialog', { name: 'Missions', exact: true })
  await expect(office).toContainText('Two bearings')
  await button('File report').tap()
  await expect(office).toContainText('Navigator · 5 merit')
})

test('Rate above Approach range keeps the way back to Cut in view after Abort', async ({
  page,
}) => {
  test.setTimeout(360_000)
  const { button, objective, fill } = await firstReading(page)
  await fill.tap()
  await button('Add burn').tap()
  await button('Coast at 100× and execute next burn').tap()
  await advance(page, 120 * 60, '.ignition', 'Firing')
  await expect(page.locator('.ignition')).toHaveText('Firing')
  // Fly about 60% of this 14.7 s turn. The remaining drift needs Rate.
  await advance(page, 528)
  await button('Abort burn').tap()
  await advance(page, 5 * 60)
  for (let i = 0; i < 4; i++) await button('Increase time warp').tap()
  // Stop early, well above the altitude where Approach becomes available.
  await advance(page, 832)
  for (let i = 0; i < 4; i++) await button('Decrease time warp').tap()
  await advance(page, 60)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.altUnit')).toHaveText('km')
  expect(Number(await page.locator('.alt').textContent())).toBeGreaterThan(5)
  await button('Flights').tap()
  await button('Landing controls').tap()
  const deck = page.locator('.landingDeck:visible')
  await deck.locator('.ldRate').tap()
  await advance(page, 60)
  await deck.locator('.ldZero').tap()
  await advance(page, 45 * 60, '.ldMission', 'Cut · Coast to 4.5 km')
  await expect(deck.locator('.ldMission')).toContainText('Cut · Coast to 4.5 km')
  await advance(page, 5 * 60)
  await snap(page, 'rate-open')
  await deck.locator('.ldClose').tap()
  await advance(page, 5 * 60)
  await snap(page, 'rate-closed')
  await expect(objective).toHaveText('Impact risk · Landing controls → Cut and coast')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await expect(page.locator('.thrust')).toHaveText('<1%')
  await page.locator('.controls').tap()
  await button(/Stop rotation/).tap()
  await advance(page, 12)
  await expect(objective).toContainText('Heading holds off')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'rate-refusal')
  await page.locator('.controls').tap()
  await advance(page, 5 * 60)
  await expect(objective).toHaveText('Impact risk · Landing controls → Cut and coast')
  await button('Flights').tap()
  await button('Landing controls').tap()
  await reachable(deck.locator('.ldCut'))
  await deck.locator('.ldCut').tap()
  await advance(page, 24)
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
  await deck.locator('.ldClose').tap()
  await advance(page, 24)
  await expect(page.locator('.thrust')).toHaveText('0%')

  // Coast to 4.5 km, then re-engage Rate. Its drift goal should stay
  // visible when the pilot closes the landing controls.
  for (let i = 0; i < 3; i++) await button('Increase time warp').tap()
  await advance(page, 120 * 60, '.objectiveText', 'Landing controls → Zero rates')
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(objective).toContainText('Landing controls → Zero rates')
  await button('Flights').tap()
  await button('Landing controls').tap()
  await deck.locator('.ldRate').tap()
  await advance(page, 60)
  await deck.locator('.ldZero').tap()
  await advance(page, 6 * 60)
  await expect(deck.locator('.ldMission')).toContainText('Drift goal')
  await deck.locator('.ldClose').tap()
  await advance(page, 5 * 60)
  await snap(page, 'drift-closed')
  await expect(objective).toHaveText('Impact risk · Drift goal ≤75 m/s')
  await expect(objective).toBeInViewport({ ratio: 0.99 })

  // Zero rates can command no thrust while gravity slows a climb.
  // Thrust would take control away from Rate, which is still braking.
  await button('Flights').tap()
  await button('Landing controls').tap()
  const vertical = deck.locator('input[type=range]')
  // A short +2 m/s climb stays below the 4.5 km handover.
  await vertical.fill('2')
  await advance(page, 8 * 60)
  await deck.locator('.ldZero').tap()
  await deck.locator('.ldClose').tap()
  await advance(page, 6 * 60)
  await expect(page.locator('.thrust')).toHaveText('0%')
  expect(Number(await page.locator('.alt').textContent())).toBeLessThan(4.5)
  await snap(page, 'rate-coasting')
  await expect(objective).toHaveText('Impact risk · Drift goal ≤75 m/s')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
})
