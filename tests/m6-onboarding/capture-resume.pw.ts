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

for (const initial of [15_500, 14_400]) {
  test(`resume inside Mars's sphere and fly through capture after leaving Earth with ${initial} kg`, async ({
    page,
  }) => {
    test.setTimeout(900_000)
    page.on('pageerror', (error) => {
      throw error
    })
    const ready = { timeout: 60_000 }
    const oneJump = initial === 15_500
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const click = (name: string) => button(name).click()
    const primary = page.locator('.flight .state small:first-child')
    const fuel = page.locator('.mass')
    const factor = page.locator('.factor')
    const guidance = page.getByRole('group', { name: 'Autopilot' })
    const objective = page.locator('.objectiveText')
    const panel = page.getByRole('dialog', { name: 'Autopilot' })
    const plan = panel.getByRole('complementary', { name: 'Flight plan' })
    const engage = plan.getByRole('button', { name: 'Engage', exact: true })
    const risk = plan.getByRole('checkbox', { name: /risk of being stranded/ })
    const slot = async () => (await flightStorage(page, 'sol'))?.slot

    async function savedMars() {
      await click('Flights')
      await click('New & saved flights')
      const saved = await autosaved(page, 'sol')
      expect(saved).toMatchObject({ system: 'sun', frame: 'mars', target: 'mars', landed: false })
      return saved
    }

    async function reloadMars(
      saved: Awaited<ReturnType<typeof savedMars>>,
      note = 'Saved flight resumed',
    ) {
      await page.reload()
      await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
      await expect(objective).toHaveText(note)
      await expect(primary).toHaveText('Mars')
      await expect(button('Select target')).toHaveAccessibleDescription('Mars')
      await expect(fuel).toHaveText(Math.round(saved.fuel!) + ' kg')
      await expect(factor).toHaveText('1×')
      await expect(page.locator('.guidance')).toBeHidden()
      expect((await slot())?.digest).toBe(saved.digest)
    }

    async function flyToMars(resumed: boolean) {
      await click('Autopilot')
      await expect(panel.getByRole('radio', { name: 'Fly to…' })).toBeChecked()
      await expect(panel.getByRole('radio', { name: 'Mars', exact: true })).toBeChecked()
      const estimate = plan.locator('#route-fuel b')
      await expect(estimate).toBeVisible(ready)
      const kg = parseFloat(await estimate.innerText())
      if (resumed) {
        await expect(panel.locator('.orbitNow')).toContainText('Passing Mars')
        await expect(panel.getByRole('group', { name: 'Here · enter orbit' })).toBeVisible()
        await expect(plan.getByRole('cell', { name: 'Capture at Mars' })).toBeVisible()
        await expect(plan).not.toContainText('Leave Earth')
        await expect(plan.locator('#route-reserve')).toContainText(
          /After capture.*Aster Vale.*Flights → Space stations/,
        )
        await expect(plan.locator('#route-reserve')).not.toContainText('Before leaving')
        await snap(page, 'capture-quote')
      }
      let highPoints: number[] = []
      if (oneJump) {
        expect(kg).toBeGreaterThanOrEqual(500)
        expect(kg).toBeLessThan(501)
        if (resumed) {
          const range = /Orbit about 209 × ([\d,]+)–([\d,]+) km/.exec(await plan.innerText())
          expect(range).toBeTruthy()
          highPoints = range!.slice(1).map((s) => Number(s.replaceAll(',', '')))
        }
        await expect(engage).toHaveAccessibleDescription(/one jump only.*basic drive.*500 kg/)
        await expect(risk).toBeHidden()
      } else {
        expect(kg).toBeGreaterThanOrEqual(0)
        expect(kg).toBeLessThan(1)
        await expect(plan).toContainText('High point uncertain · corrections may cost a jump')
        await expect(plan).toContainText('may use all fuel')
        await expect(risk).toHaveAccessibleDescription(/stranded.*500 kg.*After capture/)
        await expect(risk).not.toBeChecked()
        await expect(engage).toBeDisabled()
        await risk.check()
      }
      await expect(engage).toBeEnabled()
      await engage.click()
      await expect(guidance).toBeVisible()
      return { kg, highPoints }
    }

    // The fixtures end in the Sun's frame, still outside the encounter.
    // Only the game writes the two subsequent Mars saves.
    await lowDetail(page)
    await page.addInitScript(installClock)
    const file = `tests/fixtures/archive/mars-inbound-${initial}.txt`
    await resume(page, JSON.parse(readFileSync(file, 'utf8')) as FlightRecord)
    await click('Fly silent')
    await expect(primary).toHaveText('Sun')
    const inbound = await slot()
    await flyToMars(false)
    await advance(page, 2_000, '.guidance .program', 'Set the approach to Mars')
    await expect(primary).toHaveText('Mars')
    await expect(guidance).toContainText('Set the approach to Mars')
    await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
    await expect(page.locator('.scan')).toHaveAccessibleDescription(
      /Saves after this burn.*Reloading/,
    )
    if (oneJump) {
      // Save before the first correction, while the entry quote still applies.
      await click('Disengage')
    } else {
      // Keep Autopilot engaged, including when opening the save menu.
      await advance(page, 12_000, '.guidance[data-auto="coasting"]')
      await expect(guidance).toHaveAttribute('data-auto', 'coasting')
    }
    const approach = await savedMars()
    expect(approach.revision).toBeGreaterThan(inbound!.revision!)
    if (!oneJump)
      await expect(page.locator('.flight-menu .autosave')).toContainText('Autopilot off on load')
    await snap(page, 'saved-approach')

    const interrupted = 'Autopilot off · Re-engage “Fly to Mars” to continue'
    await reloadMars(approach, oneJump ? undefined : interrupted)
    const { kg: quoted, highPoints } = await flyToMars(true)
    await advance(page, 40_000, '.guidance[data-auto="burning"] .program', 'Capture at Mars')
    await expect(guidance).toContainText('Capture at Mars')
    await advance(page, 12_000, '.guidance .ignition', 'Firing')
    await expect(guidance).toContainText('Firing')
    await expect(factor).toHaveText('1×')
    await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
    await expect(page.locator('.scan')).toHaveAccessibleDescription(
      /Saves after this burn.*Reloading/,
    )
    await advance(page, 30_000, '.guidance[hidden]')
    await expect(page.locator('.guidance')).toBeHidden()
    await expect(objective).toContainText(/^In orbit .* at Mars$/)
    await expect(primary).toHaveText('Mars')
    await expect(factor).toHaveText('1×')
    const orbit = await objective.innerText()
    if (oneJump) {
      const km = /× ([\d,]+) km/.exec(orbit)
      expect(km).toBeTruthy()
      const high = Number(km![1]!.replaceAll(',', ''))
      expect(high).toBeGreaterThanOrEqual(highPoints[0]!)
      expect(high).toBeLessThanOrEqual(highPoints[1]!)
    }
    await snap(page, 'arrival')
    await advance(page, 6 * 60)
    await expect(objective).toContainText('Low fuel · Flights → Space stations')
    const arrived = await savedMars()
    expect(arrived.revision).toBeGreaterThan(approach.revision!)
    expect(arrived.fuel).toBeGreaterThanOrEqual(quoted)
    // The risk quote allows a deeper capture. Taking the wider orbit can
    // preserve a fare even on the 14,400 kg flight.
    expect(arrived.fuel).toBeGreaterThanOrEqual(500)
    expect(arrived.fuel).toBeLessThan(550)
    const result = { initial, approach: approach.fuel, quoted, arrived: arrived.fuel, orbit }
    await writeFile(test.info().outputPath('capture.json'), JSON.stringify(result))

    await reloadMars(arrived)
    await click('Autopilot')
    await expect(panel.locator('.orbitNow')).toContainText(/Mars orbit · Pe\s.* · Ap\s/)
    await click('Return to flight')
    await click('Flights')
    await click('Space stations')
    await expect(page.locator('.dpName')).toHaveText('Aster Vale')
    await click('Quote transfer')
    await expect(button('Confirm tow')).toBeEnabled(ready)
  })
}
