import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { autosaved } from '../e2e/flightAutosave'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ viewport: { width: 1280, height: 800 } })

test('a first survey at Venus pays for a drive and a route home to Meridian', async ({ page }) => {
  await returnFromVenus(page, false)
})

test('a pilot who bought an engine at Venus can trade it after reload and fly home', async ({
  page,
}) => {
  await returnFromVenus(page, true)
})

async function returnFromVenus(page: Page, engineFirst: boolean) {
  test.setTimeout(1_200_000)
  page.on('pageerror', (error) => {
    throw error
  })
  const ready = { timeout: 60_000 }
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name: string | RegExp) => button(name).click()
  const slot = async () => (await flightStorage(page, 'sol'))?.slot
  const primary = page.locator('.flight .state small:first-child')
  const fuel = page.locator('.mass')
  const panel = page.getByRole('dialog', { name: 'Autopilot' })
  const engage = panel.locator('.engage')
  const guidance = page.locator('.guidance')
  const log = page.locator('.objectiveText')
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas' })
  const evidence: Record<string, number | string> = {
    route: engineFirst ? 'Engine first, then trade for drive' : 'Drive first',
  }

  async function openMap(name: RegExp) {
    await click('Open map')
    await page.getByRole('dialog', { name: 'Maps' }).getByRole('button', { name }).click()
  }

  async function coastTo(end: 'Apoapsis' | 'Periapsis') {
    await openMap(/^Autopilot/)
    await panel.getByRole('radio', { name: 'Coast to' }).click()
    await panel.getByRole('radio', { name: new RegExp('^' + end) }).click()
    await expect(panel.locator('.verdict')).toContainText(end + ' at')
    await expect(panel.locator('.needed')).toHaveText(/^0 of /)
    await engage.click()
    await expect(guidance).toBeVisible()
    await advance(page, 25_000, '.guidance[hidden]')
    await expect(log).toContainText(end + ' at')
  }

  async function paidJump(name: string, system: string, before: number) {
    await expect(atlas.locator('.identity strong')).toHaveText(name, ready)
    await click('Review jump')
    const review = page.getByRole('dialog', { name: 'Jump to ' + name + '?' })
    await expect(review).toContainText('Cost 500 kg')
    await click('Confirm jump')
    await expect(atlas).toBeHidden(ready)
    await expect.poll(slot, ready).toMatchObject({
      mode: 'sol',
      system,
      surveys: 1,
      fuel: expect.closeTo(before - 500, 4),
    })
    const remaining = (await slot())!.fuel!
    await expect(fuel).toHaveText(Math.round(remaining) + ' kg')
    evidence[name + ' fuel (kg)'] = remaining
    return remaining
  }

  await page.addInitScript(installClock)
  await lowDetail(page)
  await page.goto('/play')
  await click('Fly on my own')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await click('Fly silent')
  await expect(primary).toHaveText('Earth')
  await expect(fuel).toHaveText('18000 kg')

  const arrival = await test.step('Fly straight to Venus without surveying Earth', async () => {
    await openMap(/^Autopilot/)
    await panel.getByRole('radio', { name: 'Venus', exact: true }).click()
    await expect(engage).toBeEnabled(ready)
    await expect(panel.locator('#route-fuel b')).toHaveText('1,100 kg')
    await expect(panel.locator('#route-reserve')).toContainText(
      /No station at Venus.*two jumps.*500 kg/,
    )
    evidence.quote = await panel.locator('.needed').innerText()
    await snap(page, 'quote')
    await engage.click()
    await expect(guidance).toBeVisible()
    const fast = 'Fast-forward transfer coasts'
    await advance(page, 20_000, `.faster[aria-label="${fast}"], .guidance[hidden]`)
    await click(fast)
    // Stop at handover even if Autopilot aborts. The first low pass
    // is short enough that a late check can miss the survey window.
    await advance(page, 150_000, '.guidance[hidden]')
    await expect(guidance).toBeHidden()
    await expect(log).toContainText(/^In orbit .* at Venus$/)
    evidence.orbit = await log.innerText()
    await expect(primary).toHaveText('Venus')
    await expect(page.locator('.factor')).toHaveText('1×')
    await snap(page, 'arrival')
    await advance(page, 360)
    await expect(log).toContainText(/Scan for jump drive data|Scan near periapsis/)
    evidence.objective = await log.innerText()
    await click('Flights')
    await click('New & saved flights')
    const saved = await autosaved(page, 'sol')
    expect(saved).toMatchObject({ frame: 'venus', target: 'venus', surveys: 0 })
    expect(saved.fuel).toBeGreaterThanOrEqual(1100)
    evidence.venusFuelKg = saved.fuel!
    await click('Survey guide')
    await expect(page.locator('.sg-body')).toBeVisible()
    evidence.arrivalGuide = await page.locator('.survey-guide').innerText()
    await snap(page, 'guide')
    await click('Return to flight')
    return saved.fuel!
  })

  await test.step('Check the direct route and local service before spending', async () => {
    await click('Select target')
    await click('Earth')
    await advance(page, 360)
    evidence.earthTarget = await log.innerText()
    await openMap(/^Autopilot/)
    await panel.getByRole('radio', { name: 'Earth', exact: true }).click()
    const verdict = panel.locator('.verdict')
    await expect(verdict).toContainText(/Unavailable.*m\/s/, ready)
    await expect(verdict).toContainText(/Scan Venus.*jump drive.*back to Sol/)
    await expect(engage).toBeDisabled()
    evidence.return = await verdict.innerText()
    await snap(page, 'refused')
    await click('Return to flight')
    await click('Flights')
    await click('Space stations')
    await expect(page.locator('.dpMessage')).toContainText('No station here')
    await click('Close station')
    await click('Select target')
    await click('Venus')
    await advance(page, 8)
  })

  await test.step('Scan Venus and recover a missed dust pass without burning fuel', async () => {
    await expect(button('Select target')).toHaveAccessibleDescription('Venus')
    await click(/^Scan/)
    await advance(page, 300)
    await expect(button(/^Collect/)).toBeVisible()
    await coastTo('Apoapsis')
    await advance(page, 360)
    await expect(log).toHaveText('Collect dust near periapsis')
    await click(/^Collect/)
    await expect(log).toContainText('Approach within 500 km of Venus')
    await coastTo('Periapsis')
    await click(/^Collect/)
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
    await advance(page, 360)
    await expect(log).toHaveText('Flights → Upgrades → Jump drive 1')
    await click('Flights')
    await click('New & saved flights')
    await click('Survey guide')
    await expect(page.locator('.sg-body')).toBeVisible()
    evidence.sampleGuide = await page.locator('.survey-guide').innerText()
    await click('Return to flight')
  })

  await test.step('Buy the drive with Venus earnings alone and resume with it fitted', async () => {
    await click('Flights')
    await click('Upgrades')
    const funds = page.locator('.funds')
    await expect(funds).toHaveText('4 data · 2 resources')
    if (engineFirst) {
      await click('Review main engine')
      await expect(page.locator('.flight-journal dialog')).toContainText('before your next survey')
      await click('Buy upgrade')
      await expect(funds).toHaveText('1 data · 1 resource')
      await click('Return to flight')
      await click('Flights')
      await click('New & saved flights')
      await autosaved(page, 'sol')
      await page.reload()
      await expect(primary).toHaveText('Venus', ready)
      await advance(page, 360)
      await expect(log).toContainText('Trade for jump drive')
      await click('Flights')
      await click('Upgrades')
      await click('Review trade-in')
      const trade = page.getByRole('dialog', { name: 'Trade for Jump drive 1' })
      await expect(trade).toContainText('Credit · 3 data · 1 resource')
      await expect(trade).toContainText('Remaining · 2 data · 1 resource')
      await snap(page, 'trade')
      await click('Cancel')
      await expect(funds).toHaveText('1 data · 1 resource')
      await click('Review trade-in')
      await click('Confirm trade-in')
      await expect(button('Review trade-in')).toHaveCount(0)
    } else {
      await click('Review jump drive')
      await expect(page.getByRole('dialog', { name: 'Jump drive · Level 1' })).toContainText(
        'Spend 2 data · 1 resource',
      )
      await snap(page, 'drive')
      await click('Buy upgrade')
    }
    await expect(funds).toHaveText('2 data · 1 resource')
    await click('Return to flight')
    await click('Flights')
    await click('New & saved flights')
    const purchased = await autosaved(page, 'sol')
    expect(purchased).toMatchObject({ frame: 'venus', surveys: 1, fuel: arrival })
    await click('Survey guide')
    await expect(page.locator('.survey-guide')).toContainText('Return to Earth by jump drive')
    evidence.afterPurchase = await page.locator('.survey-guide').innerText()
    await snap(page, 'how-to-return')
    await click('Return to flight')
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(primary).toHaveText('Venus')
    await expect(button('Select target')).toHaveAccessibleDescription('Venus')
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
    await advance(page, 360)
    await expect(log).toContainText(/Galaxy.*another star.*Sol/)
  })

  const home = await test.step('Pay both fares and return to Earth after cooldown', async () => {
    await openMap(/^Galaxy/)
    await button(/^Lalande 21185/).click(ready)
    const away = await paidJump('Lalande 21185', 'hyg/53879', arrival)
    await openMap(/^Galaxy/)
    await click('Sol')
    await expect(atlas.locator('article [role=status]')).toContainText(/cooling.*60 s/, ready)
    await expect(button('Review jump')).toBeDisabled()
    await snap(page, 'cooldown')
    await click('Return to flight')
    await advance(page, 360)
    await expect(log).toContainText('Drive cooling')
    await advance(page, 55 * 60)
    await expect(log).toContainText('Maps → Galaxy → Sol')
    await snap(page, 'return-to-sol')
    await openMap(/^Galaxy/)
    await click('Sol')
    const remaining = await paidJump('Sol', 'sun', away)
    await expect(primary).toHaveText('Earth')
    return remaining
  })

  await test.step('Reach a serviced berth with the remaining fuel', async () => {
    await advance(page, 360)
    evidence.homeObjective = await log.innerText()
    await click('Flights')
    await click('Space stations')
    await expect(page.locator('.dpName')).toHaveText('Meridian')
    await click('Quote transfer')
    await expect(button('Confirm transfer')).toBeEnabled(ready)
    const cost = parseFloat(await page.locator('.dpFuelLabel + b').innerText())
    expect(cost).toBeGreaterThan(0)
    expect(cost).toBeLessThan(home)
    evidence.meridianTransferKg = cost
    await snap(page, 'meridian')
    await click('Confirm transfer')
    const afterTransfer = Number((await page.locator('.dpState').innerText()).match(/\d+/)?.[0])
    // Transfer price rounds to hundredths and the tank to whole kilograms.
    expect(Math.abs(afterTransfer - (home - cost))).toBeLessThanOrEqual(0.505)
    await click('Guided approach')
    await click('Pace')
    await click('Pace')
    await advance(page, 3600, '.dpCapture:enabled')
    await click('Capture')
    await expect.poll(slot, ready).toMatchObject({ berth: 'earth', surveys: 1 })
    const docked = (await slot())!.fuel!
    expect(docked).toBeGreaterThan(0)
    expect(docked).toBeLessThan(home - cost)
    evidence.dockedFuelKg = docked
    await click('Service ship')
    await expect.poll(slot, ready).toMatchObject({ berth: 'earth', fuel: 18_000, surveys: 1 })
    await page.reload()
    await expect(page.locator('.dpName')).toHaveText('Meridian', ready)
    await expect(page.locator('.dpMode')).toHaveText('Berthed')
    await expect(page.locator('.dpState')).toHaveText('Fuel 18,000 kg')
    await snap(page, 'serviced')
    await writeFile(test.info().outputPath('venus.json'), JSON.stringify(evidence, null, 2))
  })
}
