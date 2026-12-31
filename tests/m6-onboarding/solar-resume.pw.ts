import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { autosaved } from '../e2e/flightAutosave'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ viewport: { width: 1280, height: 800 } })

const solarCoast = () =>
  JSON.parse(readFileSync('tests/fixtures/archive/mars-solar-12900.txt', 'utf8')) as FlightRecord

test('a restored solar coast points back to the selected destination', async ({ page }) => {
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, solarCoast())
  await page.getByRole('button', { name: 'Fly silent' }).click()
  await advance(page, 660)
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Select target' })).toHaveAccessibleDescription(
    'Mars',
  )
  // At this width the Autopilot button is an unlabelled icon.
  await expect(page.locator('.objectiveText')).toHaveText(
    'Maps → Autopilot · Review course in Fly to…',
  )
  await snap(page, 'solar-course')
})

test('resume the first solar coast from 12,900 kg at Earth and pay for Mars capture', async ({
  page,
}) => {
  test.setTimeout(900_000)
  page.on('pageerror', (error) => {
    throw error
  })
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  const primary = page.locator('.flight .state small:first-child')
  const fuel = page.locator('.mass')
  const factor = page.locator('.factor')
  const guidance = page.locator('.guidance')
  const objective = page.locator('.objectiveText')
  const panel = page.getByRole('dialog', { name: 'Autopilot' })
  const plan = panel.getByRole('complementary', { name: 'Flight plan' })
  const slot = async () => (await flightStorage(page, 'sol'))?.slot

  async function engageMars(evidence: string) {
    await click('Autopilot')
    await expect(panel.getByRole('radio', { name: 'Mars', exact: true })).toBeChecked()
    const verdict = plan.locator('.verdict')
    await expect(verdict).toContainText(/Capture at risk.*may fly past.*may use all fuel/, ready)
    await expect(verdict).toBeInViewport({ ratio: 1 })
    await expect(verdict).not.toContainText(/Orbit about|departure/)
    await expect(plan.locator('#route-legs tbody tr td:first-child')).toHaveText([
      'Capture at Mars',
      'Corrections',
      'Steering reserve',
    ])
    await expect(plan.locator('.needed')).toHaveText('1,260 of 1,260 m/s')
    await expect(plan.locator('#route-fuel b')).toHaveText('0 kg')
    const risk = plan.getByRole('checkbox', { name: /fly past and be stranded/ })
    const engage = plan.getByRole('button', { name: 'Engage', exact: true })
    await expect(risk).toHaveAccessibleDescription(
      /miss orbit.*stranded.*500 kg.*If you reach orbit.*Aster Vale/,
    )
    await expect(risk).not.toBeChecked()
    await expect(engage).toBeDisabled()
    await snap(page, evidence)
    await risk.check()
    await expect(engage).toBeEnabled()
    await engage.click()
    await expect(guidance).toBeVisible()
  }

  async function saveAndReload(frame: 'Sun' | 'Mars', previous: number) {
    await click('Flights')
    await click('New & saved flights')
    const saved = await autosaved(page, 'sol')
    expect(saved).toMatchObject({ frame: frame.toLowerCase(), target: 'mars', landed: false })
    expect(saved.revision).toBeGreaterThan(previous)
    if (frame === 'Sun') {
      await expect(page.locator('.flight-menu .autosave')).toContainText('Autopilot off on load')
      await snap(page, 'coast')
    }
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(objective).toHaveText('Saved flight resumed')
    await expect(primary).toHaveText(frame)
    await expect(button('Select target')).toHaveAccessibleDescription('Mars')
    await expect(fuel).toHaveText(Math.round(saved.fuel!) + ' kg')
    await expect(factor).toHaveText('1×')
    await expect(guidance).toBeHidden()
    expect((await slot())?.digest).toBe(saved.digest)
    return saved
  }

  // One seed at the first Sun-frame tick. The game writes both later saves.
  await lowDetail(page)
  await page.addInitScript(installClock)
  const record = solarCoast()
  await resume(page, record)
  await click('Fly silent')
  const start = await slot()
  await expect(primary).toHaveText('Sun')
  await engageMars('initial-quote')
  await advance(page, 24)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  const coast = await saveAndReload('Sun', start!.revision!)
  expect(coast.digest).not.toBe(start!.digest)
  expect(coast.fuel).toBe(record.voyage.snapshot.ship.fuel)

  await engageMars('risk')
  await advance(page, 3_000, '.guidance[data-auto="burning"]')
  await expect(primary).toHaveText('Sun')
  await expect(guidance).toContainText('Correct course to Mars')
  await advance(page, 12_000, '.guidance .ignition', 'Firing')
  await expect(guidance).toContainText('Firing')
  await expect(factor).toHaveText('1×')
  await advance(page, 12_000, '.faster[aria-label="Fast-forward transfer coasts"]')
  const corrected = parseFloat(await fuel.innerText())
  expect(corrected).toBeLessThan(coast.fuel! - 1)
  await click('Fast-forward transfer coasts')
  await expect(factor).toHaveText('Fast')
  await advance(page, 40_000, '.guidance[data-auto="burning"] .program', 'Capture at Mars')
  await expect(primary).toHaveText('Mars')
  await expect(guidance).toContainText('Capture at Mars')
  const capture = parseFloat(await fuel.innerText())
  expect(capture).toBeGreaterThan(1_800)
  await advance(page, 12_000, '.guidance .ignition', 'Firing')
  await expect(guidance).toContainText('Firing')
  await expect(factor).toHaveText('1×')
  await advance(page, 30_000, '.guidance[hidden]')
  await expect(guidance).toBeHidden()
  await expect(objective).toContainText(/^In orbit .* at Mars$/)
  const orbit = await objective.innerText()
  // G54's uninterrupted control ends at 210 × 117,799 km with 31.87 kg.
  // Recomputing the correction changes the far side slightly.
  const heights = /(\d+) × ([\d,]+) km/.exec(orbit)
  expect(heights).toBeTruthy()
  expect(Math.abs(Number(heights![1]) - 210)).toBeLessThan(2)
  expect(Math.abs(Number(heights![2]!.replaceAll(',', '')) / 117_799 - 1)).toBeLessThan(0.01)
  await snap(page, 'arrival')
  await advance(page, 360)
  await expect(objective).toContainText('Low fuel · Flights → Space stations')
  const arrived = await saveAndReload('Mars', coast.revision!)
  expect(Math.abs(arrived.fuel! - 31.87)).toBeLessThan(0.1)
  await click('Autopilot')
  await expect(panel.locator('.orbitNow')).toContainText(/Mars orbit · Pe\s.* · Ap\s/)
  await click('Return to flight')
  await click('Flights')
  await click('Space stations')
  await expect(page.locator('.dpName')).toHaveText('Aster Vale')
  await click('Quote transfer')
  await expect(button('Confirm tow')).toBeEnabled(ready)
  await expect(page.locator('.dpRemaining b')).toHaveText('40 kg')
  await snap(page, 'tow')
  await click('Confirm tow')
  await click('Guided approach')
  await click('Pace')
  await click('Pace')
  await advance(page, 3_600, '.dpCapture:enabled')
  await click('Capture')
  await expect.poll(slot, ready).toMatchObject({ berth: 'mars' })
  const docked = (await slot())!.fuel!
  expect(docked).toBeGreaterThan(0)
  expect(docked).toBeLessThan(40)
  await click('Service ship')
  await expect.poll(slot, ready).toMatchObject({ berth: 'mars', fuel: 18_000 })
  await page.reload()
  await expect(page.locator('.dpName')).toHaveText('Aster Vale', ready)
  await expect(page.locator('.dpState')).toHaveText('Fuel 18,000 kg')
  await snap(page, 'serviced')
  await writeFile(
    test.info().outputPath('solar.json'),
    JSON.stringify({ coast: coast.fuel, corrected, capture, arrived: arrived.fuel, orbit, docked }),
  )
})
