import { expect, test, type Page } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from './cockpit'
import { opening, reachable, snap, steeringTray } from './view'

test.use(touchViewport(320, 480))

async function openingLesson(page: Page, offered = false) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const lesson = page.locator('.lesson')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const guidance = page.locator('.guidance')
  const feedback = page.locator('.mission.feedback .objective')
  const stage = (name: string) => expect(lesson).toHaveAttribute('data-stage', name)

  async function frame(name: string, face?: ReturnType<typeof instrumentFace>) {
    await opening(page, name, true, face)
    expect((await page.evaluate(layout)).issues, name).toEqual([])
    await expect(lesson.locator('.brief')).toBeInViewport({ ratio: 1 })
    await reachable(button('Pause'))
    for (const action of await lesson.locator('button:visible').all()) await reachable(action)
    if (await guidance.isVisible()) {
      await reachable(button('Abort burn'))
      await expect(button('Hide tips')).toHaveAccessibleDescription(
        offered || (await lesson.getAttribute('data-stage')) === 'busy'
          ? 'Guidance continues when you hide these tips.'
          : /Guidance continues.*Abort burn/,
      )
      for (const reading of ['ignition', 'duration', 'pointing', 'remaining'])
        await expect(guidance.locator('.' + reading)).toBeInViewport({ ratio: 1 })
    }
  }

  async function portraits(name: string) {
    await frame(name)
    await page.setViewportSize({ width: 390, height: 844 })
    await advance(page, 8)
    await frame('tall-' + name)
    await page.setViewportSize({ width: 320, height: 480 })
    await advance(page, 8)
  }

  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto(offered ? '/play?mode=sol' : '/play')
  if (!offered) await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  return { button, lesson, chart, guidance, feedback, stage, frame, portraits }
}

async function survey(page: Page, offered = false) {
  const flight = await openingLesson(page, offered)
  const { stage, lesson, feedback } = flight
  await page.locator('.scan').tap()
  await advance(page, 260)
  await stage(offered ? 'offer' : 'collect')
  await page.locator('.scan').tap()
  await advance(page, 8)
  await stage(offered ? 'offer' : 'orbit')
  await expect(lesson).toContainText('Dust collected')
  await expect(feedback).toContainText('Earth orbital dust')
  return flight
}

test('a pending save leaves the short phone lesson and reward readable', async ({ page }) => {
  await slowReward(page, false)
})

test('a pending save leaves the short phone invitation and reward readable', async ({ page }) => {
  await slowReward(page, true)
})

async function delayVerification(page: Page) {
  // Keep the ordinary save in verification through both rewards. A fast
  // disk can otherwise clear the warning before the first measurement.
  return page.evaluateHandle(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    let finish!: () => void
    const waiting = new Promise<void>((resolve) => (finish = resolve))
    crypto.subtle.digest = async (algorithm, data) => {
      await waiting
      return digest(algorithm, data)
    }
    return () => {
      crypto.subtle.digest = digest
      finish()
    }
  })
}

for (const offered of [false, true]) {
  const kind = offered ? 'invitation' : 'lesson'
  test(`Moon coast after collecting dust keeps the ${kind} and sound controls clear`, async ({
    page,
  }) => {
    const { button, stage, lesson, feedback, guidance } = await openingLesson(page, offered)
    const verify = await delayVerification(page)
    const scan = page.locator('.scan')
    const warning = page.locator('.saveWait')
    await scan.tap()
    await advance(page, 260)
    await scan.tap()
    await advance(page, 8)
    await expect(feedback).toContainText(/Unsaved.*Earth orbital dust/)

    // Switching targets replaces the receipt, but cannot verify the save.
    await button('Select target').tap()
    await button('Moon').tap()
    await advance(page, 8)
    await stage(offered ? 'offer' : 'target')
    await expect(feedback).toBeHidden()
    await expect(warning).toBeInViewport({ ratio: 1 })
    await opening(page, 'selected', true)
    await verify.evaluate((finish) => finish())
    await expect(warning).toBeHidden()

    await button('Maps').tap()
    await page
      .locator('dialog.picker')
      .getByRole('button', { name: /^Autopilot/ })
      .tap()
    await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
    await button('Engage').tap()
    await advance(page, 40)
    await expect(guidance).toHaveAttribute('data-auto', 'coasting')
    await expect(lesson).toContainText('Target → Earth')
    if (offered)
      await expect(button('Resume lesson')).toHaveAccessibleDescription(
        'Select Earth to continue the lesson.',
      )
    const stop = button('Disengage')
    const speaker = page.locator('.flight-sound .soundOptions')
    for (const cockpit of [false, true]) {
      if (cockpit) {
        await page.locator('.cycleView').tap()
        await advance(page, 8)
      }
      const name = cockpit ? 'cockpit' : 'chase'
      await opening(page, name, true, cockpit ? instrumentFace(320, 480) : undefined)
      await speaker.tap()
      await advance(page, 8)
      await snap(page, name + '-sound')
      expect((await page.evaluate(layout)).issues).toEqual([])
      for (const control of [
        button('Pause'),
        stop,
        button('Enable sound'),
        button('Fly silent'),
        speaker,
        ...(await lesson.locator('button:visible').all()),
      ])
        await reachable(control)
      await speaker.tap()
      await advance(page, 8)
    }
    await stop.tap()
    await advance(page, 8)
    await expect(guidance).toBeHidden()
  })
}

test('a pending save keeps the warning when the receipt clears or the target changes', async ({
  page,
}) => {
  const { button, frame, stage, feedback } = await openingLesson(page)
  const resume = await delayVerification(page)
  const scan = page.locator('.scan')
  const warning = page.locator('.saveWait')
  await scan.tap()
  await advance(page, 260)
  await scan.tap()
  await advance(page, 8)
  await expect(feedback).toContainText(/Unsaved.*Earth orbital dust/)
  await expect(scan.locator('.temperature')).not.toHaveCSS('clip-path', 'none')

  await advance(page, 630)
  await expect(feedback).toBeHidden()
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(scan.locator('.temperature')).toHaveCSS('clip-path', 'none')
  await expect(scan.locator('.surveyLimit')).toHaveCSS('clip-path', 'none')
  await frame('expired-pending')

  await button('Select target').tap()
  await button('Moon').tap()
  await advance(page, 8)
  await stage('target')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.target .centre')).toHaveCSS('clip-path', 'none')
  await expect(scan.locator('.surveyLimit')).toContainText('Too far')
  await frame('moon-pending')
  await button('Select target').tap()
  await button('Earth').tap()
  await advance(page, 8)
  await stage('orbit')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(scan.locator('.temperature')).toHaveCSS('clip-path', 'none')
  await frame('returned-pending')
  await resume.evaluate((finish) => finish())
  await expect(warning).toBeHidden()
})

async function slowReward(page: Page, offered: boolean) {
  const { frame, stage, feedback, button } = await openingLesson(page, offered)
  const scan = page.locator('.scan')
  const warning = page.locator('.saveWait')
  async function reward(name: string) {
    for (const field of ['.heightLabel', '.height']) {
      const reading = page.locator('.target ' + field)
      await expect(reading).toHaveCSS('clip-path', 'none')
      await expect(reading).toBeInViewport({ ratio: 1 })
    }
    await frame(name)
  }
  const resume = await delayVerification(page)
  await scan.tap()
  await advance(page, 260)
  await stage(offered ? 'offer' : 'collect')
  if (offered) await reachable(button('Resume lesson'))
  await expect(feedback).toContainText(/Unsaved.*\+4 data/)
  await expect(warning).toHaveText('Rewards unsaved')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(scan.locator('.surveyLimit')).toHaveText('In range · 0–500 km')
  await expect(scan.locator('.surveyLimit')).toBeInViewport({ ratio: 1 })
  await expect(scan).toHaveAccessibleDescription(/To centre.*6771 km.*288 K.*Rewards unsaved/)
  await reachable(scan)
  const position = await scan.boundingBox()
  await reward('survey-pending')
  await scan.tap()
  await advance(page, 8)
  await stage(offered ? 'offer' : 'orbit')
  await expect(feedback).toContainText(/Unsaved.*Earth orbital dust.*\+2 resources/)
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(scan).toHaveAccessibleDescription(/Sample collected.*Wait to reload/)
  await reachable(scan)
  expect(await scan.boundingBox()).toEqual(position)
  await reachable(button('Open Orbit'))
  await reward('sample-pending')
  if (!offered) {
    await button('Increase time warp').tap()
    await advance(page, 8)
    await stage('coast')
    await expect(warning).toBeInViewport({ ratio: 1 })
    await reward('coast-pending')
    await button('Decrease time warp').tap()
    await advance(page, 8)
    await stage('orbit')
  }
  await resume.evaluate((finish) => finish())
  await expect(warning).toBeHidden()
  await expect(feedback).not.toContainText('Unsaved')
  await reachable(scan)
  expect(await scan.boundingBox()).toEqual(position)
  await expect(scan.locator('.temperature')).toBeInViewport({ ratio: 1 })
  await expect(scan.locator('.surveyLimit')).toBeInViewport({ ratio: 1 })
  await reward('sample-verified')
}

test('an unarmed plan can expire and a partial burn still needs a new plan', async ({ page }) => {
  const { button, lesson, chart, guidance, stage, portraits } = await survey(page)
  await button('Open Orbit').tap()
  await button('Use 10 m/s').tap()
  await chart.locator('[name=time]').fill('3')
  await button('Add burn').tap()
  await stage('compare')
  await button('Return to flight').tap()
  await advance(page, 8)
  await stage('busy')
  await expect(lesson).toContainText('Nothing is armed')
  await reachable(button('Review saved burn'))
  await portraits('saved')
  await advance(page, 200)
  await stage('expired')
  await expect(lesson).toContainText('T+60 s')
  await portraits('expired')
  await button('Open Orbit').tap()
  await stage('replan')
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await advance(page, 3600, '.lesson[data-stage=firing]')
  await stage('firing')
  await button('Abort burn').tap()
  await advance(page, 8)
  await stage('stopped')
  await expect(guidance).toBeHidden()
  await expect(lesson).toContainText('Check orbit and fuel')
  await expect(button('Review saved burn')).toBeHidden()
  await portraits('partial')
})

const screens = {
  portrait: [
    { width: 320, height: 480 },
    { width: 360, height: 780 },
    { width: 390, height: 844 },
  ],
  landscape: [
    { width: 480, height: 320 },
    { width: 568, height: 320 },
    { width: 844, height: 390 },
  ],
  tablet: [
    { width: 600, height: 800 },
    { width: 720, height: 540 },
    { width: 540, height: 720 },
  ],
  large: [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1280, height: 720 },
  ],
}

// Separate runs leave enough simulation ticks for both kinds of feedback
// during the same one-second burn, even when the browser draws slowly.
for (const profile of ['portrait', 'landscape', 'tablet', 'large'] as const)
  test(`cockpit feedback stays clear of the lesson through burn completion · ${profile}`, async ({
    page,
  }) => cockpitLesson(page, profile))

async function armCockpitLesson(page: Page) {
  const flight = await survey(page)
  const { button, guidance } = flight
  await button('Open Orbit').tap()
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await button('Review burn').tap()
  await button('Execute next burn').tap()
  await advance(page, 8)
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await expect(guidance).toHaveAccessibleName('Burn guidance')
  return flight
}

test('sound and Abort stay separate while steering in the first lesson', async ({
  page,
  browserName,
}) => {
  const { button, guidance, stage } = await armCockpitLesson(page)
  await button('Controls').tap()
  const sound = page.locator('.flight-sound')
  if (!(await button('Enable sound').isVisible())) await sound.locator('.soundOptions').tap()
  await button('Enable sound').tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')

  async function check(name: string, width: number, height: number) {
    await advance(page, 4)
    await stage('countdown')
    await steeringTray(page, name, instrumentFace(width, height))
    expect((await page.evaluate(layout)).issues, name).toEqual([])
    await reachable(button('Pause'))
    await reachable(button('Abort burn'))
    for (const action of await sound.locator('button:visible').all()) await reachable(action)
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await check('lesson-sound-wide', 1280, 720)
  await page.setViewportSize({ width: 375, height: 812 })
  if (browserName === 'chromium') {
    // The home indicator pushes all four rows of keys towards the instruments.
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 44, bottom: 34, left: 0, right: 0 },
    })
    await expect(page.locator('.tgu')).toHaveCSS('bottom', '34px')
  }
  await check('lesson-sound-phone', 375, 812)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await check('lesson-sound-interrupted', 375, 812)
  await button('Resume sound').tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await button('Mute').tap()
  await expect(guidance).toBeVisible()
  await button('Abort burn').tap()
  await advance(page, 8)
  await expect(guidance).toBeHidden()
})

async function cockpitLesson(page: Page, profile: keyof typeof screens) {
  const { button, lesson, guidance, feedback, stage, frame } = await armCockpitLesson(page)
  const inspect = page.getByRole('button', { name: /^Inspect/ })
  const log = page.locator('.mission.feedback')
  const speaker = page.locator('.flight-sound .soundOptions')
  const narrow = { width: 320, height: 640 }
  const views = screens[profile]

  async function message(name: string, text: string | RegExp, sizes = views) {
    const complete = name === 'complete'
    for (const { width, height } of sizes) {
      await page.setViewportSize({ width, height })
      // Fit all eight Inspect and warp captures inside the one-second firing.
      await advance(page, 6)
      await expect(feedback).toBeVisible()
      await expect(feedback).toHaveText(text, { useInnerText: true })
      await expect(log).toBeInViewport({ ratio: 1 })
      expect(
        await feedback.evaluate(
          (el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth,
        ),
      ).toBe(true)
      const panel = (await log.boundingBox())!
      const tip = (await lesson.boundingBox())!
      const sight = (await page.locator('.bore').boundingBox())!
      if (complete) {
        await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
        await expect(guidance).toBeHidden()
        const result = lesson.locator('.brief b')
        await expect(result).toBeInViewport({ ratio: 1 })
        await expect(result).toHaveText('Apoapsis raised by 35.4 km', { useInnerText: true })
        await reachable(button('Open Orbit'))
        await reachable(button('Skip lesson'))
        await reachable(button('Decrease time warp'))
        await reachable(button('Increase time warp'))
      } else if (profile === 'portrait') {
        const instruments = (await guidance.boundingBox())!
        expect(panel.y).toBeGreaterThan(instruments.y + instruments.height)
      }
      if (profile === 'large') {
        expect(tip.y + tip.height).toBeLessThan(height * (complete ? 0.23 : 0.2))
        if (!complete) {
          const instruments = (await guidance.boundingBox())!
          expect(instruments.x + instruments.width).toBeLessThanOrEqual(tip.x)
          expect(instruments.y + instruments.height).toBeLessThan(height * 0.2)
        }
        if (width === 1280) expect(panel.x + panel.width).toBeLessThan(width / 2 - height * 0.3)
        else {
          expect(panel.y).toBeGreaterThan(height * 0.44)
          expect(panel.x + panel.width).toBeLessThan(sight.x)
        }
      } else if (complete && height === 480) {
        // Warp returns below the sight. Both messages fit above the readouts.
        expect(tip.y + tip.height).toBeLessThan(panel.y)
        expect(panel.y + panel.height).toBeLessThan(height * 0.3)
      } else if (profile === 'portrait') {
        // The physical display starts around 28% down the portrait frame.
        expect(panel.y + panel.height).toBeLessThan(height * 0.28)
        expect(tip.y).toBeGreaterThan(sight.y + sight.height)
      }
      await reachable(inspect)
      if (name.startsWith('burning')) {
        await expect(page.locator('.thrust')).toHaveText('100%')
        await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
        await expect(page.locator('.surveyLimit')).toHaveText('Sample collected')
      }
      if (profile !== 'portrait' ? !(await speaker.isVisible()) : complete && height > 600) {
        await reachable(button('Enable sound'))
        await reachable(button('Fly silent'))
      } else await reachable(speaker)
      await frame(`${name}-${width}x${height}`, instrumentFace(width, height))
      const shortFiring = width === 320 && height === 480 && name === 'burning-inspect'
      if (shortFiring) {
        for (const reading of ['.centre', '.temperature'])
          await expect(page.locator('.target ' + reading)).toHaveCSS('clip-path', 'none')
      }
      if (complete || shortFiring) {
        const daylight = complete
          ? `complete-daylight-${width}x${height}.png`
          : 'feedback-daylight.png'
        await page.screenshot({
          path: test.info().outputPath(daylight),
          style: '#space {visibility:hidden!important} html,body {background:white!important}',
        })
      }
    }
    await page.setViewportSize({ width: 320, height: 480 })
  }

  for (const [phase, status] of [
    ['aligning', 'Aligning'],
    ['waiting', 'Waiting for ignition'],
    ['burning', 'Firing'],
  ] as const) {
    if (phase === 'waiting') await advance(page, 1500)
    if (phase === 'burning') await advance(page, 2200, '.lesson[data-stage=firing]')
    await stage(phase === 'burning' ? 'firing' : 'countdown')
    await expect(guidance.locator('.step')).toHaveText(phase)
    await expect(page.locator('.thrust')).toHaveText(phase === 'burning' ? '100%' : '0%')
    if (phase === 'waiting') await page.keyboard.press('KeyF')
    else await inspect.tap()
    // Also check the full firing explanation on a wide, short screen
    // and a narrow, tall one. Both keep the longer lesson text.
    const sizes =
      phase === 'burning' && profile === 'portrait'
        ? [...views, { width: 390, height: 480 }, narrow]
        : views
    await message(phase + '-inspect', /^Earth · .* · already surveyed$/, sizes)
    // The warp arrows give way to Abort, but the shortcut still works.
    await page.keyboard.press('BracketRight')
    await message(phase + '-warp', status + ' · time warp locked at 1×')
  }
  await expect(page.locator('.thrust')).toHaveText('100%')
  await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
  await advance(page, 120)
  await stage('check')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await message(
    'complete',
    'Burn complete · 0.000 m/s remaining',
    profile === 'portrait' ? [...views, narrow] : views,
  )
}

const split = { width: 471, height: 511 }
// End at the narrow split so the tap exercises the original Abort overlap.
const customViews = [
  ...screens.large,
  { width: 800, height: 540 },
  { width: 720, height: 540 },
  { width: 320, height: 480 },
  { width: 390, height: 640 },
  { width: 390, height: 844 },
  split,
]

// Rotate across the inline warp breakpoint while the command stays live.
// In a distant start the lesson is absent, even when tips were never hidden.
for (const start of ['distant', 'offer', 'replay'] as const) {
  for (const automatic of [false, true]) {
    const kind = automatic ? 'autopilot' : 'manual'
    test(`cockpit guidance stays clear through coast and burn · ${start} · ${kind}`, async ({
      page,
    }) => {
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const guidance = page.locator('.guidance')
      const stop = button(automatic ? 'Disengage' : 'Abort burn')
      const lesson = page.locator('.lesson')
      const setup = start === 'distant' ? '/play?mode=unknown&galaxy=42' : '/play?mode=sol'
      await lowDetail(page)
      await page.addInitScript(installClock)
      await page.setViewportSize(split)
      await page.goto(setup)
      await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', {
        timeout: 60_000,
      })
      await advance(page, 8)
      if (start === 'replay') await button('Skip lesson').tap()
      if (start === 'distant') await expect(lesson).toHaveCount(0)
      else await expect(lesson).toHaveAttribute('data-stage', start)
      await page.locator('.cycleView').tap()
      await advance(page, 8)
      await expect(page.locator('.tgu')).toHaveClass(/cockpit/)

      async function check(phase: 'burn' | 'coast') {
        const views = start === 'distant' ? [...screens.landscape, ...customViews] : customViews
        for (const { width, height } of views) {
          await page.setViewportSize({ width, height })
          await advance(page, 8)
          const label = `${start}-${kind}-${phase}-${width}x${height}`
          await expect(guidance).toBeVisible()
          if (phase === 'coast') {
            await expect(guidance).toHaveAttribute('data-auto', 'coasting')
            await expect(guidance.locator('.warp')).toHaveCount(width <= 470 ? 1 : 0)
            await reachable(button('Decrease time warp'))
            await reachable(button('Increase time warp'))
          } else {
            if (automatic) await expect(guidance).toHaveAttribute('data-auto', 'burning')
            else await expect(guidance.locator('.remaining')).toHaveText('20.00 m/s')
            for (const reading of ['ignition', 'duration', 'pointing', 'remaining'])
              await expect(guidance.locator('.' + reading)).toBeInViewport({ ratio: 1 })
          }
          const face = instrumentFace(width, height)
          await opening(page, label, true, face)
          expect.soft((await page.evaluate(layout)).issues, label).toEqual([])
          await reachable(stop)
          await reachable(button('Pause'))
          for (const action of await lesson.locator('button:visible').all()) await reachable(action)

          // Keep the same armed flight while opening the steering keys.
          // The lesson occupies the right column only on taller screens.
          const trayViews = automatic
            ? [390, 768, 1280, split.width]
            : [390, 800, 1024, split.width]
          if (width === 390 && height !== 844) continue
          if (start !== (automatic ? 'offer' : 'distant') || !trayViews.includes(width)) continue
          await button('Controls').tap()
          await advance(page, 8)
          await steeringTray(page, label, face)
          expect.soft((await page.evaluate(layout)).issues, label + ' with controls').toEqual([])
          await reachable(stop)
          if (width === split.width || width === 1024 || width === 390) {
            const sound = page.locator('.flight-sound .soundOptions')
            await sound.tap()
            await expect(sound).toHaveAttribute('aria-expanded', 'true')
            await reachable(stop)
            expect.soft((await page.evaluate(layout)).issues, label + ' with sound').toEqual([])
            // After enabling audio the strip stays on screen even though
            // the disclosure is closed. Mute must not trigger Abort.
            if (phase === 'coast' && !automatic) {
              await button('Enable sound').tap()
              await expect(page.locator('.flight-sound')).toHaveAttribute('data-phase', 'enabled')
              await reachable(stop)
              await reachable(button('Mute'))
              await steeringTray(page, label + '-enabled', face)
              expect.soft((await page.evaluate(layout)).issues, label + ' with Mute').toEqual([])
              await button('Mute').tap()
              await expect(guidance).toHaveAttribute('data-auto', 'coasting')
              await expect(sound).toBeVisible()
            } else await sound.tap()
          }
          await button('Controls').tap()
          await advance(page, 8)
        }
      }

      await button('Maps').tap()
      const picker = page.locator('dialog.picker')
      if (automatic) {
        await picker.getByRole('button', { name: /^Autopilot/ }).tap()
        await page.getByText('Change altitude', { exact: true }).tap()
        await button('Engage').tap()
        await advance(page, 120)
        await check('burn')
        await advance(page, 8500, '.guidance[data-auto=coasting]')
        await check('coast')
      } else {
        await picker.getByRole('button', { name: /^Orbit/ }).tap()
        const chart = page.getByRole('dialog', { name: 'Orbit planner' })
        // Each rotation and drawer transition advances up to 133 s at
        // 1,000×. Leave time for the last sound check before alignment.
        await chart.locator('[name=time]').fill('3300')
        await chart.locator('[name=prograde]').fill('20')
        await button('Add burn').tap()
        await chart.getByRole('button', { name: /execute next burn/i }).tap()
        await advance(page, 8)
        await check('coast')
        await advance(page, 8500, '.guidance:not([hidden], [data-auto])')
        await check('burn')
      }
      await stop.tap()
      await advance(page, 8)
      await expect(guidance).toBeHidden()
      if (!automatic) await expect(page.locator('.mission.feedback')).toContainText('Burn aborted')
    })
  }
}

async function armCustomBurn(page: Page, state: 'busy' | 'offer') {
  await page.setViewportSize(split)
  const flight = await survey(page, state === 'offer')
  const { button, chart, lesson, stage } = flight
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  // Go through Maps so the invitation can stay unanswered.
  await button('Maps').tap()
  await page.getByRole('button', { name: /^Orbit/ }).tap()
  await chart.locator('[name=prograde]').fill('20')
  await button('Add burn').tap()
  await button('Execute next burn').tap()
  await advance(page, 120)
  await stage(state)
  await expect(lesson).toContainText('Hiding tips keeps the burn armed.')
  if (state === 'offer') await expect(button('Start lesson')).toBeVisible()
  return flight
}

for (const state of ['busy', 'offer'] as const) {
  test(`Abort stops a custom burn in the cockpit · ${state}`, async ({ page }) => {
    const { button, guidance, frame, feedback } = await armCustomBurn(page, state)
    for (const { width, height } of [{ width: 600, height: 800 }, ...customViews]) {
      await page.setViewportSize({ width, height })
      await advance(page, 8)
      await expect(guidance).toBeVisible()
      await frame(`${state}-${width}x${height}`, instrumentFace(width, height))
    }
    const abort = (await button('Abort burn').boundingBox())!
    await page.touchscreen.tap(abort.x + abort.width / 2, abort.y + abort.height / 2)
    await advance(page, 8)
    await expect(guidance).toBeHidden()
    await expect(feedback).toContainText('Burn aborted')
    await reachable(button('Inspect plan'))
    for (const { width, height } of customViews) {
      await page.setViewportSize({ width, height })
      await advance(page, 5)
      await frame(`${state}-tapped-${width}x${height}`, instrumentFace(width, height))
    }
  })

  test(`Hide tips keeps the armed cockpit clear until Abort · ${state}`, async ({ page }) => {
    const { button, guidance, stage, feedback, frame } = await armCustomBurn(page, state)
    async function replayFrame(name: 'hidden' | 'aborted' | 'coast', sizes = customViews) {
      await stage('replay')
      for (const { width, height } of sizes) {
        await page.setViewportSize({ width, height })
        await advance(page, 5)
        const label = `${state}-${name}-${width}x${height}`
        await reachable(button('Replay lesson'))
        await reachable(button('Pause'))
        if (name === 'hidden') await reachable(button('Abort burn'))
        await opening(page, label, true, instrumentFace(width, height))
        expect((await page.evaluate(layout)).issues, label).toEqual([])
      }
    }

    await button('Hide tips').tap()
    await advance(page, 8)
    await expect(feedback).toBeVisible()
    await expect(feedback).toContainText('Burn armed')
    await expect(guidance.locator('.remaining')).toHaveText('20.00 m/s')
    await replayFrame('hidden')

    await button('Abort burn').tap()
    await advance(page, 8)
    await expect(guidance).toBeHidden()
    await expect(feedback).toBeVisible()
    await expect(feedback).toContainText('Burn aborted')
    await replayFrame('aborted')
    await advance(page, 360)
    await expect(page.locator('.mission:not(.feedback) .objective')).toBeVisible()
    // The objective takes over from the short-lived log and may wrap.
    await replayFrame('coast', [{ width: 390, height: 640 }, split])

    await button('Replay lesson').tap()
    await advance(page, 8)
    await stage('busy')
    await reachable(button('Inspect plan'))
    await frame(`${state}-replayed`, instrumentFace(split.width, split.height))
  })
}

test('time warp, a saved burn and missed ignition leave the split-screen cockpit clear', async ({
  page,
}) => {
  const { button, chart, stage, frame } = await survey(page)
  const width = 471
  const height = 511
  await page.setViewportSize({ width, height })
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  const face = instrumentFace(width, height)
  await button('Increase time warp').tap()
  await advance(page, 8)
  await stage('coast')
  await frame('coast-warp', face)
  await button('Decrease time warp').tap()
  await advance(page, 8)
  await stage('orbit')
  await button('Open Orbit').tap()
  await button('Use 10 m/s').tap()
  await chart.locator('[name=time]').fill('3')
  await button('Add burn').tap()
  await button('Return to flight').tap()
  await advance(page, 8)
  await stage('busy')
  await frame('busy', face)
  await advance(page, 200)
  await stage('expired')
  await frame('expired', face)
  await button('Open Orbit').tap()
  await stage('replan')
})

test('the cockpit stays clear after collecting dust, aborting and finishing the lesson', async ({
  page,
}) => {
  const { button, lesson, feedback, stage, frame } = await survey(page)
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  const sizes = [
    { width: 320, height: 610 },
    { width: 360, height: 740 },
    { width: 390, height: 560 },
    { width: 390, height: 480 },
    { width: 436, height: 535 },
    { width: 390, height: 664 },
    { width: 471, height: 511 },
    { width: 720, height: 540 },
    { width: 1280, height: 720 },
  ]
  async function capture(name: string) {
    await stage(name)
    await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
    for (const { width, height } of sizes) {
      await page.setViewportSize({ width, height })
      await advance(page, 8)
      await expect(feedback).toBeVisible()
      await frame(`${name}-${width}x${height}`, instrumentFace(width, height))
      const log = (await page.locator('.mission.feedback').boundingBox())!
      const panel = (await lesson.boundingBox())!
      expect
        .soft(
          log.y >= panel.y + panel.height ||
            panel.y >= log.y + log.height ||
            log.x >= panel.x + panel.width ||
            panel.x >= log.x + log.width,
          `${name} and flight log at ${width}x${height} overlap`,
        )
        .toBe(true)
    }
    await page.setViewportSize({ width: 320, height: 480 })
    await advance(page, 8)
  }
  await capture('orbit')
  await button('Open Orbit').tap()
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await button('Execute next burn').tap()
  await advance(page, 120)
  await button('Abort burn').tap()
  await advance(page, 8)
  await expect(feedback).toContainText('Burn aborted')
  await capture('stopped')
  await button('Review saved burn').tap()
  await button('Execute next burn').tap()
  await advance(page, 3700)
  await stage('check')
  await button('Open Orbit').tap()
  await button('Return to flight').tap()
  await advance(page, 8)
  await page.getByRole('button', { name: /^Inspect/ }).tap()
  await advance(page, 8)
  await capture('done')
  await button('Finish lesson').tap()
  await stage('replay')
})

test('a pilot can stop, retime and finish the lesson burn on a short phone', async ({ page }) => {
  const { button, lesson, chart, guidance, feedback, stage, frame, portraits } = await survey(page)
  await portraits('orbit')
  await button('Open Orbit').tap()
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await stage('compare')
  await expect(lesson).toContainText('raise it by 35.4 km')
  await snap(page, 'preview')
  await button('Review burn').tap()
  await stage('consent')
  await expect(lesson).toContainText('uses fuel and changes your orbit')
  await button('Execute next burn').tap()
  await advance(page, 8)
  await stage('countdown')
  await expect(lesson).toContainText('Steering cancels')
  await frame('armed')
  await button('Pause').tap()
  await stage('frozen')
  await expect(lesson).toContainText('Resume continues guidance. Abort cancels it.')
  await snap(page, 'paused')
  await button('Resume').tap()
  await stage('countdown')
  await advance(page, 120)
  await button('Abort burn').tap()
  await advance(page, 8)
  await stage('stopped')
  await expect(guidance).toBeHidden()
  await expect(lesson).toContainText('Nothing armed')
  await expect(feedback).toContainText('Burn aborted')
  await portraits('stopped')

  await button('Review saved burn').tap()
  await stage('compare')
  await button('Edit plan').tap()
  const time = chart.locator('[name=time]')
  await time.fill('61')
  await stage('correct')
  await expect(time).toHaveAttribute('data-lesson-field', '')
  await snap(page, 'correct')
  await button('Use 60 s').tap()
  await expect(time).toHaveValue('60')
  await button('Update burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await advance(page, 1500)
  await stage('countdown')
  await expect(lesson).toContainText('higher apoapsis')
  await frame('coast')
  await page.setViewportSize({ width: 390, height: 844 })
  await advance(page, 8)
  await expect(lesson).toContainText('higher apoapsis after the burn')
  await frame('tall')
  await page.setViewportSize({ width: 320, height: 480 })
  await advance(page, 1600)
  await expect(lesson).toContainText('Watch your speed at zero')
  await frame('near')
  await advance(page, 600, '.lesson[data-stage=firing]')
  await stage('firing')
  await expect(lesson).toContainText('Δv left')
  await expect(lesson).toContainText('Abort')
  await expect(guidance.locator('.ignition')).toHaveText('Firing')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await expect(page.locator('.saveWait')).toHaveText('Saves after this burn')
  await frame('firing')
  await page.screenshot({
    path: test.info().outputPath('daylight.png'),
    style: '#space {visibility:hidden!important} html,body {background:white!important}',
  })
  await page.locator('.cycleView').tap()
  await advance(page, 8)
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await stage('firing')
  await frame('cockpit')
  const sight = (await page.locator('.bore').boundingBox())!
  expect((await lesson.boundingBox())!.y).toBeGreaterThan(sight.y + sight.height)
  const speaker = page.locator('.flight-sound .soundOptions')
  await speaker.tap()
  await snap(page, 'cockpit-sound')
  for (const action of ['Enable sound', 'Fly silent', 'Abort burn', 'Hide tips', 'Pause'])
    await reachable(button(action))
  await speaker.tap()
  await page.locator('.cycleView').tap()
  await page.setViewportSize({ width: 390, height: 844 })
  await advance(page, 8)
  await stage('firing')
  await frame('tall-firing')
  await page.setViewportSize({ width: 320, height: 480 })
  await advance(page, 120)
  await stage('check')
  await expect(lesson).toContainText('Apoapsis raised by 35.4 km')
  await expect(feedback).toContainText('Burn complete')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await portraits('check')
  await button('Open Orbit').tap()
  await stage('done')
  await expect(lesson).toContainText('You raised your apoapsis by 35.4 km')
  await expect(chart.locator('.altitudeDetail strong')).toHaveText(['400.0', '435.4', '435.4'])
  await snap(page, 'measured')
  await button('Return to flight').tap()
  await advance(page, 8)
  await stage('done')
  await reachable(button('Preview Moon trip'))
  await frame('done')
  await page.setViewportSize({ width: 390, height: 844 })
  await advance(page, 8)
  await expect(lesson).toContainText('You raised your apoapsis by 35.4 km')
  await frame('tall-done')
  await page.setViewportSize({ width: 320, height: 480 })
  await advance(page, 8)
  await expect(lesson).toContainText('You raised your apoapsis by 35.4 km')
  await button('Finish lesson').tap()
  await stage('replay')
})
