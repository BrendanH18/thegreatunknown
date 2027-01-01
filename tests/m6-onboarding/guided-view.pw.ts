import { expect, test, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from './cockpit'
import { opening, reachable, readableAction, snap } from './view'

test.use(touchViewport(320, 480))

const shortPhones = [
  { width: 320, height: 480 },
  { width: 375, height: 600 },
] as const

test('Moon departure leaves the flight view clear through the first firing', async ({ page }) => {
  await departure(page, false)
})

test('Moon departure with the lesson offered keeps the cockpit clear', async ({ page }) => {
  await departure(page, true)
})

async function departure(page: Page, offered: boolean) {
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const guidance = page.locator('.guidance')
  const exit = button('Disengage')
  const speaker = page.locator('.flight-sound .soundOptions')
  const brief = page.locator('.lesson .brief')
  const scan = page.locator('.scan')
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto(offered ? '/play?mode=sol' : '/play')
  if (!offered) await button('Fly on my own').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await advance(page, 8)
  if (offered) {
    await expect(brief).toContainText('Welcome to orbit')
    await expect(brief).toContainText('Scan Earth. Try a short burn.')
    await expect(brief).toBeInViewport({ ratio: 1 })
    await reachable(button('Start lesson'))
    await reachable(button('Skip lesson'))
    expect((await page.evaluate(layout)).issues).toEqual([])
  }
  await opening(page, offered ? 'offer' : 'own', true)
  await button('Maps').tap()
  await page
    .locator('dialog.picker')
    .getByRole('button', { name: /^Autopilot/ })
    .tap()
  await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
  await expect(button('Engage')).toBeEnabled(ready)
  await button('Engage').tap()
  await advance(page, 320)
  await expect(guidance).toHaveAttribute('data-auto', 'coasting')
  await expect(guidance.locator('.ignition')).toHaveText(/^T−/)
  await expect(guidance.locator('.factor')).toHaveText('100000×')
  for (const control of [exit, speaker, button('Decrease time warp'), button('Increase time warp')])
    await reachable(control)
  // The unbroken coast label used to spill past both edges of the button.
  expect(await exit.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  if (offered) {
    await reachable(button('Start lesson'))
    await reachable(button('Skip lesson'))
    const warp = (await guidance.locator('.warp').boundingBox())!
    expect((await brief.boundingBox())!.y).toBeGreaterThan(warp.y + warp.height)
  }
  await opening(page, 'coast', true)

  const feedback = page.locator('.mission.feedback')
  async function sound(name: string, skip: string) {
    await speaker.tap()
    await snap(page, name)
    if (await feedback.isVisible()) {
      const panel = (await feedback.boundingBox())!
      const menu = (await page.locator('.flight-sound').boundingBox())!
      expect(panel.y + panel.height < menu.y || panel.x + panel.width < menu.x).toBe(true)
    }
    for (const control of [
      button('Enable sound'),
      button('Fly silent'),
      exit,
      button('Start lesson'),
      button(skip),
      button('Controls'),
    ])
      await reachable(control)
    await speaker.tap()
  }
  async function cockpitFeedback(text: string | RegExp) {
    const objective = feedback.locator('.objective')
    await expect(objective).toHaveText(text)
    expect(await objective.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)
    await expect(feedback).toBeInViewport({ ratio: 1 })
    const panel = (await feedback.boundingBox())!
    const instruments = (await guidance.boundingBox())!
    const sight = (await page.locator('.bore').boundingBox())!
    expect(panel.y).toBeGreaterThan(instruments.y + instruments.height)
    expect(panel.y + panel.height).toBeLessThan(sight.y)
    expect((await brief.boundingBox())!.y).toBeGreaterThan(sight.y + sight.height)
    for (const control of [exit, speaker, button('Pause'), button('Start lesson'), scan])
      await reachable(control)
    await reachable(page.locator('.lessonSkip'))
  }
  if (offered) {
    await sound('coast-sound', 'Skip lesson')
    await page.locator('.cycleView').tap()
    await advance(page, 8)
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    await opening(page, 'coast-cockpit', true, instrumentFace(320, 480))
    await button('Decrease time warp').tap()
    await advance(page, 8)
    for (const size of shortPhones) {
      await page.setViewportSize(size)
      await expect(brief).toContainText('Welcome to orbit')
      await cockpitFeedback('Autopilot · warp up to 10000×')
      await reachable(button('Decrease time warp'))
      await reachable(button('Increase time warp'))
      await opening(page, 'warp-' + size.width, true, instrumentFace(size.width, size.height))
    }
    // Warp moves out of the guidance panel on rotation. Check the new
    // row after a HUD update, then turn back before tapping the speaker.
    for (const size of [
      { width: 480, height: 320 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(size)
      await advance(page, 8)
      await expect(guidance).toHaveAttribute('data-auto', 'coasting')
      await expect(guidance.locator('.ignition')).toHaveText(/^T−/)
      await expect(page.locator('.warp .factor')).toHaveText('10000×')
      await expect(brief).toContainText('Welcome to orbit')
      await expect(brief).toBeInViewport({ ratio: 1 })
      for (const control of [
        exit,
        scan,
        button('Start lesson'),
        button('Skip lesson'),
        button('Decrease time warp'),
        button('Increase time warp'),
      ])
        await reachable(control)
      const name = 'coast-landscape-' + size.width
      await opening(page, name, true, instrumentFace(size.width, size.height))
      expect((await page.evaluate(layout)).issues, name).toEqual([])
    }
    await page.setViewportSize(shortPhones[0])
    await advance(page, 8)
    await sound('coast-cockpit-sound', 'Skip lesson')
    await button('Increase time warp').tap()
    await advance(page, 8)
    await expect(guidance.locator('.factor')).toHaveText('100000×')
    await page.locator('.cycleView').tap()
    await advance(page, 8)
  }
  const tips = offered ? [button('Start lesson'), button('Hide tips')] : [button('Replay lesson')]
  async function check(name: string, cockpit = false) {
    if (offered) {
      await expect(brief.locator('span')).toHaveText('Burn stays armed.')
      await expect(brief.locator('span')).toBeInViewport({ ratio: 1 })
      await expect(button('Hide tips')).toHaveAccessibleDescription(/Guidance continues/)
    }
    await expect(guidance.locator('.program')).toHaveText('Fly to Moon · Leave Earth')
    await expect(guidance.locator('div:visible small')).toHaveText([
      'Ignition',
      name === 'aligning' ? 'Duration' : 'Burn left',
      'Off axis',
      'Δv left',
    ])
    for (const reading of ['ignition', 'duration', 'pointing', 'remaining'])
      await expect(guidance.locator('.' + reading)).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
    await expect(scan).toHaveAccessibleDescription(/Saves after this burn.*Reloading/)
    for (const control of [exit, speaker, button('Pause'), ...tips, scan]) await reachable(control)
    expect((await page.evaluate(layout)).issues, name).toEqual([])
    await opening(page, name, true, cockpit ? instrumentFace(320, 480) : undefined)
  }
  await advance(page, 24_000, '.guidance[data-auto=burning]')
  await expect(guidance.locator('.ignition')).toHaveText(/^\d+\.\d s$/)
  await check('aligning')
  await advance(page, 24_000, '.guidance .ignition', 'Firing')
  await expect(guidance.locator('.ignition')).toHaveText('Firing')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await check('firing')
  await advance(page, 16)
  await check('burn')
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await check('cockpit', true)
  if (offered) {
    const sight = (await page.locator('.bore').boundingBox())!
    expect((await brief.boundingBox())!.y).toBeGreaterThan(sight.y + sight.height)
    await page.screenshot({
      path: test.info().outputPath('daylight.png'),
      style: '#space {visibility:hidden!important} html,body {background:white!important}',
    })
    await scan.tap()
    await advance(page, 8)
    await cockpitFeedback('Approach within 1000 km of Moon')
    await check('cockpit-range', true)

    // The stock Moon departure is safe. Use a copy of the live status
    // region for a terrain alert while the simulation holds this firing.
    const warning = 'Terrain risk · Check predicted path'
    const live = await feedback.evaluateHandle((node, text) => {
      const alert = node.cloneNode(true) as HTMLElement
      alert.classList.add('warning', 'critical')
      alert.querySelector('small')!.textContent = 'Flight warning'
      alert.querySelector('.objectiveText')!.textContent = text
      node.replaceWith(alert)
      return node
    }, warning)
    for (const size of shortPhones) {
      await page.setViewportSize(size)
      await cockpitFeedback(warning)
      await readableAction(feedback)
      expect((await page.evaluate(layout)).issues).toEqual([])
      await snap(page, 'cockpit-terrain-' + size.width)
    }
    await page.setViewportSize(shortPhones[0])
    await sound('cockpit-sound', 'Hide tips')
    await feedback.evaluate((alert, original) => alert.replaceWith(original), live)
    await live.dispose()

    // Scan a target in range. The dust receipt wraps even at the default
    // text size and the warning has to stay visible through collection.
    await button('Select target').tap()
    await button('Earth').tap()
    await scan.tap()
    await advance(page, 16)
    await cockpitFeedback(/^Scanning Earth/)
    await scan.locator('.surveyProgress').evaluate(async (bar) => {
      await Promise.all(bar.getAnimations().map((animation) => animation.finished))
    })
    await opening(page, 'cockpit-scan', true, instrumentFace(320, 480))
    await advance(page, 280)
    await cockpitFeedback(/Unsaved.*\+4 data/)
    await opening(page, 'cockpit-survey', true, instrumentFace(320, 480))
    await scan.tap()
    await advance(page, 8)
    for (const size of shortPhones) {
      await page.setViewportSize(size)
      await cockpitFeedback(/Unsaved.*\+2 resources/)
      await expect(page.locator('.saveWait')).toHaveText('Reload loses rewards')
      await expect(page.locator('.saveWait')).toBeInViewport({ ratio: 1 })
      await expect(scan).toHaveAccessibleDescription(
        /To centre.*Height.*288 K.*Reload loses rewards/,
      )
      expect((await page.evaluate(layout)).issues).toEqual([])
      await opening(
        page,
        'cockpit-dust-' + size.width,
        true,
        instrumentFace(size.width, size.height),
      )
    }
    await page.setViewportSize(shortPhones[0])
    await sound('cockpit-dust-sound', 'Hide tips')
    await advance(page, 260)
    await expect(feedback).toBeHidden()
    for (const reading of ['.centre', '.temperature'])
      await expect(page.locator('.target ' + reading)).toHaveCSS('clip-path', 'none')
    await button('Hide tips').tap()
    await advance(page, 8)
    await reachable(button('Replay lesson'))
    await expect(page.locator('.thrust')).toHaveText('100%')
    await reachable(exit)
  }
  await exit.tap()
  await advance(page, 8)
  await expect(guidance).toBeHidden()
  await expect(page.locator('.thrust')).toHaveText('0%')
}

test('first tutorial survey keeps Scan, Cancel, Skip and Replay accessible', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const lesson = page.locator('.lesson')
  const scan = page.locator('.scan')
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await advance(page, 8)
  await expect(lesson).toHaveAttribute('data-stage', 'scan')
  await expect(lesson).toContainText('1/3')
  await expect(lesson.locator('em')).toHaveText('Tap Scan')
  await expect(lesson.locator('span')).toContainText('journal')
  await expect(scan).not.toHaveCSS('box-shadow', 'none')
  expect((await page.evaluate(layout)).issues).toEqual([])
  await reachable(scan)
  await reachable(button('Skip lesson'))
  await opening(page, 'tutorial', true)
  await scan.tap()
  await advance(page, 208)
  await expect(scan).toHaveAccessibleName(/^Cancel/)
  await expect(lesson.locator('em')).toHaveText('Tap Cancel to stop')
  await expect(lesson).toContainText('Keep Earth selected')
  expect((await page.evaluate(layout)).issues).toEqual([])
  // The simulation is held. Let the progress bar finish its CSS transition
  // before recording the live frame and mask.
  await scan.locator('.surveyProgress').evaluate(async (bar) => {
    await Promise.all(bar.getAnimations().map((animation) => animation.finished))
  })
  await opening(page, 'scanning', true)
  await reachable(scan)
  await scan.tap()
  await advance(page, 8)
  await expect(lesson).toHaveAttribute('data-stage', 'scan')
  await button('Skip lesson').tap()
  await advance(page, 8)
  await reachable(button('Replay lesson'))
  await button('Replay lesson').tap()
  await advance(page, 8)
  await expect(lesson).toHaveAttribute('data-stage', 'scan')
  await page.locator('.cycleView').tap()
  await advance(page, 260)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  expect((await page.evaluate(layout)).issues).toEqual([])
  await opening(page, 'survey-cockpit', true, instrumentFace(320, 480))
  await scan.tap()
  await advance(page, 260)
  await expect(lesson).toHaveAttribute('data-stage', 'collect')
  await expect(lesson.locator('em')).toHaveText('Tap Collect')
  await reachable(scan)
  expect((await page.evaluate(layout)).issues).toEqual([])
  await opening(page, 'collect', true, instrumentFace(320, 480))
  await page.setViewportSize({ width: 480, height: 320 })
  await advance(page, 8)
  await expect(lesson).toContainText('Collect dust for upgrades')
  await reachable(button('Skip lesson'))
})

test('an aborted custom burn points back to the editable plan in Orbit', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const scan = page.locator('.scan')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const prograde = chart.locator('[name=prograde]')
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await scan.tap()
  await advance(page, 260)
  await scan.tap()
  await button('Open Orbit').tap()
  await prograde.fill('20')
  await button('Add burn').tap()
  await button('Execute next burn').tap()
  await advance(page, 120)
  await button('Abort burn').tap()
  await advance(page, 8)
  expect((await page.evaluate(layout)).issues).toEqual([])
  await opening(page, 'custom', true)
  await expect(page.locator('.lesson .brief')).toContainText(
    'Edit in Orbit or skip to keep your plan.',
  )
  await reachable(button('Inspect plan'))
  await reachable(button('Skip lesson'))
  await button('Inspect plan').tap()
  await expect(prograde).toHaveValue('20')
  await expect(chart.locator('[name=time]')).toHaveAttribute('data-lesson-field', '')
})
