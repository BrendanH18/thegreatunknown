import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { returnToControls } from './flightFocus'
import { flightStorage } from './flightStorage'

// The real game, not a fixture: the flight computer plans, warps and burns on
// its own clock. Software graphics run the simulation at a fraction of real
// time, so the Low preset keeps frames short and the waits stay generous.

declare global {
  interface Window {
    autopilotSeen?: string[]
    autopilotSaid?: string[]
  }
}

const engaged = 'Autopilot engaged · steer to take over'
const off = 'Autopilot off · you have control'

async function start(page: Page, errors: string[]) {
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ scale: 0.5, preset: 'low' }),
    )
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await expect(page.locator('#space')).toBeFocused()
  await watch(page)
}

/** Every distinct state of the HUD box and the warp readout from now on, as
 * `kind|step|warp`, and every flight log message. A coast at 1000× can be over
 * within a few real seconds, and a message lasts four. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('.guidance')!
    const step = box.querySelector('.step')!
    const factor = document.querySelector('.factor')!
    const mission = document.querySelector<HTMLElement>('.mission')!
    const seen: string[] = []
    const said: string[] = []
    const note = () => {
      const shown = !box.hidden
      const entry = [
        shown ? (box.dataset.auto ?? '') : '',
        shown ? step.textContent : '',
        factor.textContent,
      ].join('|')
      if (seen.at(-1) !== entry) seen.push(entry)
      const text = mission.querySelector('.objectiveText')!.textContent
      if (mission.matches('.feedback:not([hidden])') && said.at(-1) !== text) said.push(text)
    }
    note()
    new MutationObserver(note).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['hidden', 'data-auto', 'class'],
    })
    window.autopilotSeen = seen
    window.autopilotSaid = said
  })
}

const seen = (page: Page) => page.evaluate(() => window.autopilotSeen ?? [])
const said = (page: Page) => page.evaluate(() => window.autopilotSaid ?? [])
/** Fastest warp the computer chose while coasting. */
async function coastWarp(page: Page) {
  const rates = (await seen(page))
    .map((entry) => entry.split('|'))
    .filter(([kind]) => kind === 'coasting')
    .map(([, , warp]) => parseFloat(warp!))
  return Math.max(0, ...rates.filter(Number.isFinite))
}

const parts = (page: Page) => {
  const box = page.locator('.guidance')
  return {
    box,
    heading: box.locator('.phase'),
    disengage: box.getByRole('button', { name: 'Disengage', exact: true }),
    dialog: page.getByRole('dialog', { name: 'Autopilot' }),
    factor: page.locator('.factor'),
  }
}

async function handedBack(page: Page) {
  const { box, dialog, factor } = parts(page)
  await expect(box).toBeHidden()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => said(page)).toContain(off)
  await expect(factor).toHaveText('1×')
}

async function chooseAltitude(page: Page, km: string) {
  const { dialog } = parts(page)
  const input = dialog.locator('input[name=altitude]')
  await input.fill(km)
  await expect(input).toHaveAttribute('aria-invalid', 'false')
  await expect(dialog.locator('.quote')).toHaveAttribute('data-state', 'ready', {
    timeout: 30_000,
  })
  await expect(dialog.locator('h3')).toHaveText(`Change orbit to ${km} km`)
  await expect(dialog.locator('.verdict')).toHaveText(`Circular orbit at ${km} km`)
  expect(await dialog.locator('tbody tr').count()).toBeGreaterThanOrEqual(2)
  await expect(dialog.locator('tbody tr').first()).toContainText('m/s')
  await expect(dialog.getByRole('button', { name: 'Engage' })).toBeEnabled()
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('flight switches protect unsaved rewards during Autopilot alignment', async ({ page }) => {
    test.setTimeout(510_000)
    await start(page, [])
    const button = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' })
    const openFlights = async () => {
      await button('Flights').click()
      await button('New & saved flights').click()
      await expect(button('New flight')).toBeEnabled()
    }
    await openFlights()
    await button('Return to flight').click()
    await page.locator('.openAutopilot').click()
    const { dialog, box, disengage } = parts(page)
    await dialog.getByText('Change altitude', { exact: true }).click()
    await chooseAltitude(page, '600')
    await dialog.getByRole('button', { name: 'Engage' }).click()
    await expect(box).toHaveAttribute('data-auto', 'burning', { timeout: 30_000 })
    await button(/^Scan/).click()
    await button(/^Collect/).click()
    await openFlights()
    const review = page.getByRole('alertdialog')
    const check = async () => {
      await expect(review).toHaveAccessibleDescription(
        /lose.*unsaved.*survey.*Autopilot.*autosave/is,
      )
      await expect(button('Cancel')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(review).toBeHidden()
    }
    await button('New flight').click()
    await page.getByRole('radio', { name: 'Sandbox' }).check()
    await button(/^Sandbox · Earth/).click()
    await page.screenshot({ path: test.info().outputPath('switch.png') })
    await check()
    await button('Landing').click()
    await button('Practice landing').click()
    await check()
    await button('Saved flights').click()
    await button('Load Exploration · Earth').click()
    await check()
    await button('Return to flight').click()
    await button('Flights').click()
    await button('Earth Return').click()
    await button('Fresh orbit').click()
    await expect(page.locator('#return-transfer')).toContainText(
      /lose.*unsaved.*survey.*Autopilot.*autosave/is,
    )
    await expect(button('Cancel')).toBeFocused()
    await button('Cancel').click()
    // Earth Return deliberately leaves the orbit paused on cancellation.
    await button('Resume').click()
    // Follow the warning through ignition. Both rewards must be durable
    // before the pilot takes over or requests a different flight.
    await expect
      .poll(async () => (await flightStorage(page, 'sol'))?.slot, { timeout: 360_000 })
      .toMatchObject({ surveys: 1, samples: 1 })
    await disengage.click()
    await openFlights()
    await button('Load Exploration · Earth').click()
    await expect(review).not.toContainText(/unsaved/i)
    await button('Load flight').click()
    await expect(page.locator('.flight-menu')).toBeHidden({ timeout: 30_000 })
    expect((await flightStorage(page, 'sol'))?.slot).toMatchObject({ surveys: 1, samples: 1 })
  })

  test('reload explains the interrupted Autopilot trip once on desktop and phone', async ({
    page,
  }) => {
    test.setTimeout(150_000)
    await start(page, [])
    const { dialog, box, factor } = parts(page)
    await page.keyboard.press('y')
    await dialog.getByRole('radio', { name: 'Moon', exact: true }).click()
    await dialog.getByRole('button', { name: 'Engage' }).click()
    await expect(box).toHaveAttribute('data-auto', 'coasting', { timeout: 30_000 })
    // Start the reloaded flight on a controlled clock. A slow resize can
    // otherwise use up the entire ten-second notice before the phone check.
    await page.addInitScript(installClock)
    await page.reload()
    const ready = () =>
      expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
    await ready()
    const notice = page.locator('.mission .objectiveText')
    await expect(notice).toHaveText(/Autopilot off.*Moon/i)
    await expect(box).toBeHidden()
    await expect(factor).toHaveText('1×')
    await page.setViewportSize({ width: 390, height: 844 })
    await advance(page, 5 * 60)
    await expect(notice.filter({ hasText: /Autopilot off.*Moon/i })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('resume-phone.png') })
    await advance(page, 6 * 60)
    await expect(notice).not.toHaveText(/Autopilot off/i)
    // Manoeuvring jets use fuel even while turning in place.
    const mass = page.locator('.mass')
    const before = await mass.innerText()
    await page.keyboard.down('a')
    try {
      await advance(page, 60)
      await expect(mass).not.toHaveText(before)
    } finally {
      await page.keyboard.up('a')
    }
    await page.keyboard.press('p')
    await page.getByRole('button', { name: 'Flights', exact: true }).click()
    await page.getByRole('button', { name: 'New & saved flights' }).click()
    await expect(page.locator('.flight-menu .notice')).toContainText(/Autopilot off.*Moon/i)
    await page.getByRole('button', { name: 'Return to flight' }).click()
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('Select target')
    await click('Mars')
    await click('Flights')
    await click('New & saved flights')
    await expect(page.getByRole('button', { name: 'New flight' })).toBeEnabled()
    await expect(page.locator('.flight-menu .notice')).not.toContainText(/Autopilot off.*Moon/i)
    await click('Return to flight')
    await page.reload()
    await ready()
    await expect(notice).not.toHaveText(/Autopilot off/i)
  })

  test('Change altitude flies its first burn, warps the coast and Disengage hands back', async ({
    page,
  }) => {
    // About 75 simulated seconds of alignment at 1× before the first ignition.
    test.setTimeout(480_000)
    const errors: string[] = []
    await start(page, errors)
    const { box, heading, disengage, dialog, factor } = parts(page)
    await page.keyboard.press('y')
    await expect(dialog).toBeVisible()
    // The first available program, ready for arrow keys.
    await expect(dialog.getByRole('radio', { name: 'Fly to…' })).toBeFocused()
    await expect(dialog.locator('.verdict')).toHaveText('Choose a destination')
    await dialog.getByText('Change altitude', { exact: true }).click()
    await expect(dialog.getByRole('radio', { name: 'Change altitude' })).toBeChecked()
    await chooseAltitude(page, '600')
    await returnToControls(dialog.getByRole('button', { name: 'Engage' }))

    await expect(dialog).toHaveCount(0)
    await expect(page.locator('#space')).toBeFocused()
    await expect(factor).toHaveText('1×')
    await expect.poll(() => said(page)).toContain(engaged)
    await expect(box).toHaveAttribute('data-auto', 'burning', { timeout: 30_000 })
    await expect(heading).toHaveText(/^Change orbit to 600 km · \S.* · (aligning|waiting)$/)
    await expect(disengage).toBeVisible()
    await expect(box.getByText('Duration')).toBeVisible()
    // The countdown runs down with the flight.
    const ignition = box.locator('.ignition')
    const first = parseFloat((await ignition.textContent())!)
    expect(first).toBeGreaterThan(30)
    await expect
      .poll(async () => parseFloat((await ignition.textContent())!), { timeout: 20_000 })
      .toBeLessThan(first)

    await expect(heading).toHaveText(/· burning$/, { timeout: 330_000 })
    await expect(ignition).toHaveText('Firing')
    await expect(box.getByText('Burn left')).toBeVisible()
    // After the burn the computer warps towards the next one by itself.
    await expect.poll(() => coastWarp(page), { timeout: 60_000 }).toBeGreaterThan(1)
    await disengage.click()
    await handedBack(page)
    await expect(page.locator('#space')).toBeFocused()
    const order = (await seen(page)).map((entry) => entry.split('|')[0])
    expect(order.indexOf('coasting')).toBeGreaterThan(order.indexOf('burning'))
    expect(errors).toEqual([])
  })

  test('Enter engages, reopening shows the program, Escape keeps it and Cut takes over', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const errors: string[] = []
    await start(page, errors)
    const { box, heading, dialog, factor } = parts(page)

    // Escape closes without engaging and resumes the flight.
    await page.keyboard.press('y')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('#space')).toBeFocused()
    await expect(factor).toHaveText('1×')
    await expect(box).toBeHidden()

    // Keyboard only: arrows pick the program, Tab reaches its field.
    await page.keyboard.press('y')
    await expect(dialog.getByRole('radio', { name: 'Fly to…' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    const altitude = dialog.getByRole('radio', { name: 'Change altitude' })
    await expect(altitude).toBeFocused()
    await expect(altitude).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(dialog.locator('input[name=altitude]')).toBeFocused()
    await chooseAltitude(page, '600')
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(factor).toHaveText('1×')
    await expect.poll(() => said(page)).toContain(engaged)
    await expect(heading).toHaveText(/^Change orbit to 600 km · /, { timeout: 30_000 })

    // The dialog shows what is flying and offers to replace it, not to repeat it.
    await page.keyboard.press('y')
    const running = dialog.locator('.running')
    await expect(running).toBeVisible()
    await expect(running).toContainText('Flying now')
    await expect(running.locator('b')).toHaveText('Change orbit to 600 km')
    await expect(running.getByRole('status')).toHaveText(/^(Aligning|Planning the next leg)/)
    await expect(dialog.locator('.verdict')).toHaveText('Choose a program')
    await expect(dialog.getByRole('button', { name: 'Engage instead' })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Disengage' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(box).toBeVisible()
    await expect(factor).toHaveText('1×')

    // The chart tells the computer's burn from the pilot's own.
    await page.keyboard.press('m')
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    await expect(chart.getByLabel('Planned burn').locator('option').first()).toHaveText(
      /^Autopilot burn · /,
    )
    await expect(chart.locator('.validation')).toHaveText(/^The autopilot is flying this burn/)
    await expect(chart.getByRole('button', { name: 'Execute next burn' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(chart).toHaveCount(0)

    // Cut hands the ship straight back, as any steering input does.
    await expect(page.locator('#space')).toBeFocused()
    await page.keyboard.press('x')
    await handedBack(page)
    expect(errors).toEqual([])
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('Maps opens the autopilot, a refusal says why, Fly to Moon engages and Disengage returns', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const errors: string[] = []
    await start(page, errors)
    const { heading, disengage, dialog } = parts(page)
    await expect(page.locator('.openAutopilot')).toBeHidden()
    await page.getByRole('button', { name: 'Maps' }).tap()
    await page
      .locator('dialog.picker')
      .getByRole('button', { name: /^Autopilot/ })
      .tap()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('radio', { name: 'Fly to…' })).toBeChecked()
    const quote = dialog.locator('.quote')
    const engage = dialog.getByRole('button', { name: 'Engage' })
    // Each chip is its own radio, laid over the whole chip.
    const places = dialog.locator('.places')

    // Beyond the tank: refused with the numbers, and nothing to engage.
    await places.getByRole('radio', { name: 'Jupiter', exact: true }).tap()
    await expect(quote).toHaveAttribute('data-state', 'refused', { timeout: 60_000 })
    await expect(dialog.locator('h3')).toHaveText('Fly to Jupiter')
    await expect(dialog.locator('.verdict')).toHaveText(
      /^Unavailable · Needs [\d,]+ m\/s · [\d,]+ available after margins$/,
    )
    await expect(dialog.getByText('Ship Δv before margins', { exact: true })).toBeVisible()
    await expect(dialog.locator('.needed')).toHaveText(/^[\d,]+ m\/s$/)
    await expect(dialog.locator('.arrival')).toBeHidden()
    await expect(dialog.locator('.sums .bar')).toBeHidden()
    await expect(dialog.locator('table')).toBeHidden()
    await expect(engage).toBeDisabled()

    await places.getByRole('radio', { name: 'Moon', exact: true }).tap()
    await expect(dialog.locator('h3')).toHaveText('Fly to Moon')
    await expect(quote).toHaveAttribute('data-state', 'ready', { timeout: 60_000 })
    const legs = dialog.locator('tbody tr')
    expect(await legs.count()).toBeGreaterThanOrEqual(2)
    await expect(legs.filter({ hasText: 'Capture at Moon' })).toHaveCount(1)
    // Burns have a time. The margins below them are spent only if needed.
    const when = (await legs.locator('td:last-child').allTextContents()).map((text) =>
      text.replace(/T\+ \d.*/, 'T+'),
    )
    expect(when.slice(-3)).toEqual(['T+', 'if needed', 'if needed'])
    await expect(dialog.getByText('Δv with margins', { exact: true })).toBeVisible()
    await expect(dialog.locator('.sums .bar')).toBeVisible()
    await expect(dialog.locator('.arrival')).toBeVisible()
    await expect(dialog.locator('.needed')).toHaveText(/^[\d,]+ of [\d,]+ m\/s$/)
    await expect(dialog.locator('.arrival')).toHaveText(/^T\+ \d/)
    const minutes = dialog.locator('.totals').filter({ hasText: 'Time to fly' })
    await expect(minutes).toBeInViewport({ ratio: 1 })
    await expect(minutes).toContainText(/\d+–\d+ min/)
    // Returning to the same destination while paused should restore the
    // quote before this change event finishes, without engaging it.
    const previous = await quote.textContent()
    await places.getByRole('radio', { name: 'Jupiter', exact: true }).tap()
    await expect(quote).toHaveAttribute('data-state', 'refused', { timeout: 60_000 })
    await expect(minutes).toBeHidden()
    await expect(engage).toBeDisabled()
    const restored = await dialog.evaluateHandle((element) => {
      const state = { ready: false, text: '' }
      element.addEventListener(
        'change',
        () => {
          state.ready = !!element.querySelector('.engage:enabled')
          state.text = element.querySelector('.quote')?.textContent ?? ''
        },
        { once: true },
      )
      return state
    })
    await places.getByRole('radio', { name: 'Moon', exact: true }).tap()
    expect(await restored.jsonValue()).toEqual({ ready: true, text: previous })
    await restored.dispose()
    await expect(dialog).toBeVisible()
    await engage.scrollIntoViewIfNeeded()
    await expect(engage).toBeInViewport({ ratio: 1 })
    await engage.tap()

    await expect(dialog).toHaveCount(0)
    await expect(heading).toHaveText(/^Fly to Moon · /, { timeout: 30_000 })
    await expect(disengage).toBeInViewport({ ratio: 1 })
    // Days to the departure window: the computer warps without being asked.
    await expect.poll(() => coastWarp(page), { timeout: 60_000 }).toBeGreaterThan(1)
    const slower = page.getByRole('button', { name: 'Decrease time warp' })
    await slower.tap()
    await expect(page.locator('.warp small')).toHaveText(/^Max /)
    // Keep both warp arrows and Disengage clear of the first-flight buttons.
    const invitation = (await page.locator('.lessonStart').boundingBox())!
    for (const control of [slower, page.locator('.faster'), disengage]) {
      const box = (await control.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(invitation.y)
    }
    await disengage.tap()
    await handedBack(page)
    expect(errors).toEqual([])
  })
})
