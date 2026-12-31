import { expect, test, type Locator, type Page } from '@playwright/test'
import { measure } from '../../tools/flight-access/pause-credits/measure'
import { advance, installClock } from '../lunar/clock'
import { opening, reachable, snap } from '../m6-onboarding/view'

async function open(page: Page) {
  page.on('pageerror', (error) => {
    throw error
  })
  // As in the lunar replay, keep the submitted frame still for each
  // live/mask pair. The separate readout suite runs at natural speed.
  await page.addInitScript(installClock)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 8)
}

test('the first survey leaves the ship in view', async ({ page }, info) => {
  await open(page)
  const touch = !!info.project.use.hasTouch
  const press = async (node: Locator) => {
    if (touch) await node.tap()
    else {
      await node.click()
      await page.mouse.move(0, 0)
    }
  }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const scan = page.locator('.target .scan')
  const offer = page.locator('.lesson[data-stage=offer]')
  const sound = page.locator('.flight-sound')
  const options = sound.locator('.soundOptions')
  const lessons = {
    offer: ['Scan Earth and try a short burn', 'Start lesson'],
    surveyed: ['Collect orbital dust to continue.', 'Resume lesson'],
    sampled: ['Plan a short burn in Orbit.', 'Open Orbit'],
  } as const
  async function frame(name: string, stage: keyof typeof lessons) {
    await opening(page, name, touch)
    expect((await page.evaluate(measure)).errors, name).toEqual([])
    const [message, action] = lessons[stage]
    await expect(offer.getByRole('status')).toContainText(message)
    await reachable(button(action))
    await reachable(button('Skip lesson'))
    await reachable(scan)
  }

  await expect(page.locator('.entry')).toContainText('Vacuum')
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  await expect(page.locator('.centre')).toHaveText('6771 km')
  await expect(page.locator('.height')).toHaveText('400.0 km')
  await frame('offer', 'offer')
  await press(scan)
  await advance(page, 208)
  await expect(scan).toHaveAccessibleName(/^Cancel · [1-9]\d%( F)?$/)
  await expect(page.locator('.objective')).toHaveText(
    'Scanning Earth · ocean · scan again to cancel',
  )
  await frame('scan', 'offer')
  await advance(page, 60)
  await expect(scan).toHaveAccessibleName(/^Collect( C)?$/)
  await frame('discovery', 'surveyed')
  await press(scan)
  await advance(page, 8)
  await expect(page.locator('.objective')).toContainText('+2 resources')
  await frame('collected', 'sampled')
  await press(page.locator('.cycleView'))
  await page.keyboard.down('Space')
  await advance(page, 16)
  await expect(page.locator('.thrust')).toHaveText('100%')
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await frame('powered', 'sampled')
  await page.keyboard.up('Space')
  await advance(page, 16)
  await expect(page.locator('.thrust')).toHaveText('0%')

  if (await options.isVisible()) {
    await reachable(options)
    await press(options)
    await snap(page, 'options')
  }
  await reachable(button('Enable sound'))
  await reachable(button('Fly silent'))
  await press(button('Enable sound'))
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await press(button('Settings'))
  await press(page.locator('label.palette'))
  await press(button('Done'))
  await expect(page.locator('.tgu')).toHaveClass(/safe/)
  await advance(page, 260)
  await frame('cockpit-safe', 'sampled')
  await press(button('Pause'))
  const credits = page.locator('#credits summary')
  await press(credits)
  await expect(page.locator('#credits')).toHaveJSProperty('open', true)
  expect((await page.evaluate(measure)).errors).toEqual([])
  await snap(page, 'credits')
  await press(credits)
  await press(button('Resume'))
  await press(button('Skip lesson'))
  await reachable(button('Replay lesson'))
  await opening(page, 'replay', touch)
})

test('the lesson explains Moon travel before the choice to arm or decline', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'short', 'Check the smallest editor')
  await open(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const scan = page.locator('.scan')
  await button('Start lesson').tap()
  await scan.tap()
  await advance(page, 260)
  await expect(scan).toHaveAccessibleName('Collect')
  await scan.tap()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'orbit')
  await page.keyboard.press('m')
  const prograde = chart.locator('input[name=prograde]')
  await expect(chart.locator('.lesson')).toHaveAttribute('data-stage', 'edit')
  await prograde.fill('10')
  await expect(chart.locator('.lesson')).toHaveAttribute('data-stage', 'add')
  await button('Add burn').tap()
  await button('Review burn').tap()
  const brief = chart.locator('.lesson[data-stage=consent] .brief')
  await expect(brief).toBeInViewport({ ratio: 1 })
  await expect(brief).toContainText('You can still go to the Moon afterwards. Return to decline.')
  await expect(brief).toContainText('Before 400.0 · Preview 435.4')
  await reachable(button('Return to flight'))
  await button('Show control').tap()
  await expect(chart.locator('.model')).toBeFocused()
  await reachable(button('Execute next burn'))
  await expect(prograde).toHaveValue('10')
  await snap(page, 'consent')
  await button('Return to flight').tap()
  await expect(chart).toBeHidden()
  await advance(page, 16)
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.locator('.mass')).toHaveText('18000 kg')
})
