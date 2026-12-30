import { expect, test } from '@playwright/test'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ viewport: { width: 1152, height: 736 } })

test('a stock Earth pilot can survey the Moon, jump, resume and reach Meridian without a tow', async ({
  page,
}) => {
  test.setTimeout(1_200_000)
  page.on('pageerror', (error) => {
    throw error
  })
  const ready = { timeout: 60_000 }
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name: string | RegExp) => button(name).click()
  const primary = page.locator('.flight .state small:first-child')
  const fuel = page.locator('.mass')
  const slot = async () => (await flightStorage(page, 'sol'))?.slot
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas' })
  const lalande = 'hyg/53879'

  async function returnAdvice(cooling: boolean) {
    const hint = page.locator('.objectiveText')
    const name = cooling ? 'cooldown' : 'last-fare'
    await expect(hint).toHaveText(
      cooling ? 'Drive cooling · Wait in flight' : 'Maps → Galaxy → Sol · Review jump',
    )
    await expect(hint).toBeInViewport({ ratio: 0.99 })
    await snap(page, name)
    await click('Flights')
    await click('New & saved flights')
    await click('Survey guide')
    await expect(page.locator('.sg-body')).toBeVisible()
    await expect(page.locator('[data-guide="reason"]')).toContainText(
      cooling ? /500 kg.*unpaused flight/ : /500 kg.*Maps → Galaxy → Sol/,
    )
    if (cooling) await expect(page.locator('[data-guide="unmet"]')).toContainText('s remaining')
    await snap(page, name + '-guide')
    await click('Return to flight')
  }

  async function sample(world: string) {
    await expect(primary).toHaveText(world)
    await expect(button('Select target')).toHaveAccessibleDescription(world)
    await click(/^Scan/)
    await advance(page, 5 * 60)
    await click(/^Collect/)
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
  }

  async function flyTo(world: string) {
    await page.keyboard.press('y')
    await page.getByRole('radio', { name: world, exact: true }).click()
    const computer = page.getByRole('dialog', { name: 'Autopilot' })
    const engage = computer.locator('.engage')
    await expect(engage).toBeEnabled(ready)
    if (world === 'Earth') {
      await expect(computer.locator('#route-reserve')).toContainText('Far Lantern')
      await snap(page, 'return-quote')
    }
    await engage.click()
    const guidance = page.locator('.guidance')
    await expect(guidance).toBeVisible()
    // The flight computer selects warp and flies every burn. Stop the
    // clock as soon as it hands back control, even on an aborted transfer.
    await advance(page, 150_000, '.guidance[hidden]')
    await expect(guidance).toBeHidden()
    await expect(page.locator('.objectiveText')).toContainText(/^In orbit/)
    await expect(primary).toHaveText(world)
    await expect(page.locator('.factor')).toHaveText('1×')
  }

  async function jump(system: string, remaining: number) {
    await click('Review jump')
    await click('Confirm jump')
    await expect(atlas).toBeHidden(ready)
    await expect(fuel).toHaveText(Math.round(remaining) + ' kg', ready)
    await expect.poll(slot, ready).toMatchObject({
      mode: 'sol',
      system,
      surveys: 2,
      fuel: expect.closeTo(remaining, 4),
    })
  }

  await page.addInitScript(installClock)
  await lowDetail(page)
  await page.goto('/play')
  await click('Fly on my own')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await click('Fly silent')
  await expect(fuel).toHaveText('18000 kg')
  await sample('Earth')

  await test.step('Fly to the Moon and collect a second sample', async () => {
    await flyTo('Moon')
    await sample('Moon')
    // Let the sample receipt clear before checking the pilot's next objective.
    await advance(page, 6 * 60)
    const hint = page.locator('.objectiveText')
    await expect(hint).toBeVisible()
    await expect(hint).toContainText(/Earth.*Space stations/)
    await expect(page.locator('.mission small')).toHaveText('Objective')
    await snap(page, 'moon')
  })

  const home = await test.step('Fly directly home and buy the jump drive', async () => {
    await flyTo('Earth')
    await expect(page.locator('.mission small')).toHaveText('Flight log')
    await advance(page, 5 * 60)
    for (const [name, width, height] of [
      ['home', 1152, 736],
      ['home-portrait', 320, 480],
      ['home-landscape', 568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      const label = page.locator('.mission small')
      const hint = page.locator('.objectiveText')
      await expect(label).toHaveText('Survey complete')
      await expect(label).toBeInViewport({ ratio: 0.99 })
      await expect(hint).toHaveText('Low fuel · Flights → Space stations')
      await expect(hint).toBeInViewport({ ratio: 0.99 })
      await snap(page, name)
    }
    await page.setViewportSize({ width: 1152, height: 736 })
    await click('Flights')
    await click('Upgrades')
    const funds = page.locator('.funds')
    await expect(funds).toHaveText('10 data · 4 resources')
    await click('Review jump drive')
    await click('Buy upgrade')
    await expect(funds).toHaveText('8 data · 3 resources')
    await click('Return to flight')
    await expect.poll(slot, ready).toMatchObject({ system: 'sun', frame: 'earth', surveys: 2 })
    const remaining = (await slot())!.fuel!
    expect(remaining).toBeGreaterThanOrEqual(1100)
    await expect(fuel).toHaveText(Math.round(remaining) + ' kg')
    return remaining
  })

  await test.step('Jump to Lalande 21185 and resume there with the drive cooling', async () => {
    await page.keyboard.press('g')
    await atlas.locator(`.results button[data-id="${lalande}"]`).click(ready)
    await jump(lalande, home - 500)
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(fuel).toHaveText(Math.round(home - 500) + ' kg')
    await page.keyboard.press('g')
    await expect(atlas.locator('.epoch')).toContainText('Lalande 21185', ready)
    await click('Sol')
    await expect(atlas.locator('article [role=status]')).toContainText(/cooling/i)
    await expect(button('Review jump')).toBeDisabled()
    await snap(page, 'resumed')
    await click('Return to flight')
  })

  await test.step('Wait out the cooldown and pay for the jump to Sol', async () => {
    await advance(page, 6 * 60)
    await returnAdvice(true)
    await advance(page, 55 * 60)
    await page.setViewportSize({ width: 390, height: 844 })
    await returnAdvice(false)
    await page.setViewportSize({ width: 1152, height: 736 })
    await click('Open map')
    await page
      .getByRole('dialog', { name: 'Maps' })
      .getByRole('button', { name: /^Galaxy/ })
      .click()
    await click('Sol')
    await jump('sun', home - 1000)
    await expect(primary).toHaveText('Earth')
    await advance(page, 6 * 60)
    await expect(page.locator('.mission small')).toHaveText('Survey complete')
    await expect(page.locator('.objectiveText')).toContainText('Space stations')
  })

  await test.step('Pay for the Meridian transfer, dock and refill', async () => {
    await click('Flights')
    await click('Space stations')
    await expect(page.locator('.dpName')).toHaveText('Meridian')
    await click('Quote transfer')
    await expect(button('Confirm transfer')).toBeEnabled(ready)
    await expect(button('Confirm tow')).toBeHidden()
    const cost = parseFloat(
      (await page.locator('.dpFuelLabel + b').innerText()).replaceAll(',', ''),
    )
    expect(cost).toBeGreaterThan(0)
    await snap(page, 'meridian')
    await click('Confirm transfer')
    // Check the paid transfer separately from fuel spent by approach jets.
    // The station shows the charge to 0.01 kg and the tank to the nearest kg.
    const atStation = home - 1000 - cost
    const tank = page.locator('.dpState')
    await expect(button('Guided approach')).toBeEnabled()
    const shown = Number((await tank.innerText()).replaceAll(',', '').match(/\d+/)?.[0])
    expect(Math.abs(shown - atStation)).toBeLessThanOrEqual(0.505)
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
    await expect.poll(slot, ready).toMatchObject({ berth: 'earth', surveys: 2 })
    expect((await slot())!.fuel).toBeLessThan(atStation)
    await click('Service ship')
    await expect.poll(slot, ready).toMatchObject({ berth: 'earth', fuel: 18000, surveys: 2 })
    await expect(tank).toHaveText('Fuel 18,000 kg')
    await snap(page, 'serviced')
  })
})
