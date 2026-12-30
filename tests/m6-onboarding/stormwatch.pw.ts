import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ viewport: { width: 1152, height: 736 } })

test('an ordinary departure shows how to get high enough for Saturn', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await lowDetail(page)
  const file = 'tasks/ops/gameplay-repair/G16/evidence/ordinary-release.json'
  await resume(page, JSON.parse(readFileSync(file, 'utf8')) as FlightRecord)
  await page.getByRole('button', { name: 'Fly silent' }).click()
  await page.keyboard.press('y')
  const computer = page.getByRole('dialog', { name: 'Autopilot' })
  await computer.getByRole('radio', { name: 'Saturn', exact: true }).click()
  const verdict = computer.locator('.verdict')
  await expect(verdict).toContainText(
    /Unavailable.*high orbit.*Stormwatch.*Flights → Space stations/,
  )
  await expect(verdict).toBeInViewport({ ratio: 1 })
  await expect(computer.locator('.engage')).toBeDisabled()
  await snap(page, 'lift-directions')
})

test('a returning pilot can leave Stormwatch, fly to Shepherd and file for six merit', async ({
  page,
}) => {
  test.setTimeout(1_200_000)
  page.on('pageerror', (error) => {
    throw error
  })
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  const slot = async () => (await flightStorage(page, 'sol'))?.slot
  const primary = page.locator('.flight .state small:first-child')
  const fuel = page.locator('.mass')
  const factor = page.locator('.factor')
  const guidance = page.locator('.guidance')
  const office = page.getByRole('dialog', { name: 'Missions' })

  async function reload() {
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  }

  async function missions() {
    // The station also has its own controls for saved flights.
    const tools = page.getByRole('navigation', { name: 'Flight tools' })
    await tools.getByRole('button', { name: 'Flights' }).click()
    const menu = page.getByRole('dialog', { name: 'Flights', exact: true })
    await menu.getByRole('button', { name: 'Missions' }).click()
    await expect(office).toBeVisible(ready)
  }

  await page.addInitScript(installClock)
  await lowDetail(page)
  // G16 earned this berth, the engine upgrades and the first station call.
  // Supply just the starting checkpoint. Every reload uses the game's autosave.
  const file = 'tasks/ops/gameplay-repair/G16/evidence/stormwatch.json'
  await resume(page, JSON.parse(readFileSync(file, 'utf8')) as FlightRecord)

  await test.step('Review the lift, pay 500 kg and resume in high orbit', async () => {
    await expect(page.locator('.dpName')).toHaveText('Stormwatch')
    expect(await slot()).toMatchObject({ berth: 'jupiter', fuel: 18000, surveys: 5 })
    await click('Quote high orbit')
    await expect(page.locator('.dpTrip')).toHaveText('6,000,000 km above Jupiter')
    await expect(page.locator('.dpFuelLabel + b')).toHaveText('500 kg')
    await expect(page.locator('.dpRemaining b')).toHaveText('17,500 kg')
    await snap(page, 'quote')
    await click('Confirm departure')
    await expect(page.locator('.mission')).toContainText(/Jupiter high orbit · 18\.\d days elapsed/)
    await snap(page, 'release')
    await expect(fuel).toHaveText('17500 kg')
    await expect
      .poll(slot, ready)
      .toMatchObject({ frame: 'jupiter', berth: undefined, fuel: 17500 })
    await reload()
    await click('Fly silent')
    await expect(primary).toHaveText('Jupiter')
    await expect(page.locator('.alt')).toHaveText('6.000')
    await expect(page.locator('.altUnit')).toHaveText('Gm')
    await expect(fuel).toHaveText('17500 kg')
    await snap(page, 'resumed')
  })

  await test.step('Fly to Saturn with fast coasts and normal burns', async () => {
    await page.keyboard.press('y')
    const computer = page.getByRole('dialog', { name: 'Autopilot' })
    await computer.getByRole('radio', { name: 'Saturn', exact: true }).click()
    const engage = computer.locator('.engage')
    await expect(engage).toBeEnabled(ready)
    await expect(computer.locator('#route-fuel b')).toHaveText('1,100 kg')
    await snap(page, 'route')
    await engage.click()
    await expect(guidance).toBeVisible()
    const fast = 'Fast-forward transfer coasts'
    await advance(page, 20_000, `.faster[aria-label="${fast}"], .guidance[hidden]`)
    await expect(factor).toHaveText('100000×')
    await snap(page, 'fast-available')
    await click(fast)
    await expect(factor).toHaveText('Fast')
    await click('Cancel fast coasts')
    await expect(factor).toHaveText('100000×')
    await advance(page, 8)
    await page.keyboard.press('BracketRight')
    await expect(factor).toHaveText('Fast')
    await snap(page, 'coast')

    // The computer brakes for the departure burn, then resumes the fast
    // coast without further input. Stop on handover even if the route fails.
    await advance(page, 20_000, '.guidance[data-auto="burning"], .guidance[hidden]')
    await expect(guidance).toHaveAttribute('data-auto', 'burning')
    await expect(factor).toHaveText('1×')
    await snap(page, 'departure')
    await advance(page, 60_000, '.factor', 'Fast')
    await expect(factor).toHaveText('Fast')
    await snap(page, 'outbound')
    await advance(page, 150_000, '.guidance[hidden]')
    await expect(guidance).toBeHidden()
    await expect(page.locator('.objectiveText')).toContainText(/^In orbit/)
    await expect(primary).toHaveText('Saturn')
    await expect(factor).toHaveText('1×')
    await expect(button('Increase time warp')).toBeEnabled()
    await snap(page, 'saturn')
  })

  await test.step('Take the local tow, capture Shepherd and service the ship', async () => {
    const remaining = parseFloat(await fuel.innerText())
    expect(remaining).toBeGreaterThanOrEqual(1100)
    await click('Flights')
    await click('Space stations')
    await expect(page.locator('.dpName')).toHaveText('Shepherd')
    await click('Quote transfer')
    await expect(button('Confirm tow')).toBeEnabled(ready)
    await snap(page, 'tow')
    await click('Confirm tow')
    await expect(button('Capture')).toBeDisabled()
    await click('Guided approach')
    await expect(button('Guided approach')).toHaveAttribute('aria-pressed', 'true')
    await click('Pace')
    await click('Pace')
    await advance(page, 3600, '.dpCapture:enabled')
    await expect(button('Capture')).toBeEnabled()
    await snap(page, 'approach')
    await click('Capture')
    await expect(button('Service ship')).toBeEnabled()
    await expect.poll(slot, ready).toMatchObject({ berth: 'saturn', surveys: 5 })
    expect((await slot())!.fuel).toBeLessThan(remaining)
    await click('Service ship')
    await expect.poll(slot, ready).toMatchObject({ berth: 'saturn', surveys: 5, fuel: 18000 })
    await expect(page.locator('.dpState')).toHaveText('Fuel 18,000 kg')
    await snap(page, 'serviced')
  })

  await test.step('File from the berth and reopen the saved report', async () => {
    await expect(page.locator('.dpMissions')).toHaveAccessibleDescription('File report')
    await page.locator('.dpMissions').click()
    await expect(office).toBeVisible(ready)
    await expect(office).toContainText('Station to station')
    await expect(office).toContainText('Ready to file')
    await expect(office.locator('.standing')).toHaveText('Surveyor · 2 merit')
    await snap(page, 'complete')
    const serviced = await slot()
    await click('File report')
    await expect(office.locator('.standing')).toHaveText('Navigator · 8 merit')
    await click('Back to flight')
    await expect
      .poll(async () => (await slot())?.revision, ready)
      .toBeGreaterThan(serviced!.revision!)
    await reload()
    await expect(page.locator('.dpName')).toHaveText('Shepherd')
    await expect(page.locator('.dpState')).toHaveText('Fuel 18,000 kg')
    await missions()
    await expect(office.locator('.standing')).toHaveText('Navigator · 8 merit')
    await expect(button('Active')).toBeHidden()
    await click('Reports')
    const report = office.getByRole('button', { name: /Station to station/ })
    await expect(report).toHaveAccessibleDescription('+6 merit')
    await report.click()
    await expect(office.locator('article li strong')).toHaveText([
      'Dock at Stormwatch',
      'Dock at Shepherd',
    ])
    await snap(page, 'reported')
  })
})
