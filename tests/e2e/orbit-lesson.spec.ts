import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from '../m6-onboarding/view'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { expectCue, pressCue } from './scrollCue'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

async function openLesson(page: Page) {
  await lowDetail(page)
  await page.addInitScript(installClock)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const stage = (name: string) =>
    expect(page.locator('.lesson')).toHaveAttribute('data-stage', name, { timeout: 45_000 })
  await page.goto('/play')
  await button('Start tutorial').tap()
  await stage('scan')
  await page.locator('.scan').tap()
  await stage('scanning')
  await advance(page, 260)
  await stage('collect')
  await page.locator('.scan').tap()
  await stage('orbit')
  await page.keyboard.press('m')
  await stage('edit')
  return { button, chart, stage }
}

test('the first burn compares live altitudes and keeps arming separate from editing', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const { button, chart, stage } = await openLesson(page)
  await button('Use 10 m/s').tap()
  await stage('add')
  await reachable(button('Add burn'))
  await button('Add burn').tap()
  await stage('compare')

  const inset = chart.locator('.altitudeDetail')
  const execute = button('Execute next burn')
  await expect(chart.locator('.brief')).toBeFocused()
  await expect(inset.locator('.rise')).toContainText('+35.4 km predicted')
  await expect(inset.locator('.altitudeScale > span')).toHaveText(['Before', 'Preview'])
  await expect(inset.locator('strong')).toHaveText(['400.0', '435.4'])
  await expect(inset.locator('.limits span')).toHaveText(['395', '440'])
  const positions = await inset.locator('i').evaluateAll((tracks) =>
    tracks.map((track) => {
      const left = getComputedStyle(track, '::after').left
      return left.endsWith('%') ? parseFloat(left) / 100 : parseFloat(left) / track.clientWidth
    }),
  )
  expect(positions[0]).toBeCloseTo(5 / 45, 2)
  expect(positions[1]).toBeCloseTo(40.4 / 45, 2)
  await expect(chart.locator('.legend')).toContainText('Drag to adjust burn time')
  await expect(execute).toBeEnabled()
  await reachable(button('Review burn'))
  await button('Review burn').tap()
  await stage('consent')
  await page.keyboard.press('Enter')
  await stage('consent')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [480, 320],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    await button('Show control').tap()
    await expect(chart.locator('.model')).toBeFocused()
    await expect(inset).toBeInViewport({ ratio: 0.99 })
    await reachable(execute)
    await reachable(button('Return to flight'))
    await expect(chart.locator('.remove, .clearPlan').filter({ visible: true })).toHaveCount(0)
  }
  await button('Edit plan').tap()
  await expect(chart.locator('.pick select')).toBeFocused()
  await expect(button('Delete')).toBeVisible()
  await expect(button('Clear all burns')).toBeVisible()
  await chart.locator('[name=normal]').fill('1')
  await expect(inset).toBeHidden()
  await expect(execute).toBeHidden()
  await expect(chart.locator('.execute')).toBeDisabled()
  await button('Return to flight').tap()
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(page.locator('.mass')).toHaveText('18000 kg')
})

test('the lesson warns before a burn into the ground and still lets the pilot choose it', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const { button, chart } = await openLesson(page)
  const warning = chart.locator('.jumpReserve')
  const label = () =>
    chart
      .locator('.legs')
      .evaluate((node) => getComputedStyle(node, '::after').content.replaceAll('"', ''))
  await expect(warning).toBeEmpty()
  await chart.locator('[name=time]').fill('60')
  await chart.locator('[name=prograde]').fill('-350')
  await button('Add burn').tap()
  await expect(warning).toHaveText('Impact risk · Path reaches the ground on Earth')
  await expect(chart).toHaveClass(/teaching/)
  expect(await label()).toBe('Check path')
  await expect(chart.locator('.forecast')).not.toContainText('Forecast ready')
  await expect(chart.locator('.execute')).toBeEnabled()
  for (const [width, height] of [
    [844, 390],
    [1280, 800],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await warning.scrollIntoViewIfNeeded()
    await expect(warning).toBeInViewport({ ratio: 0.9 })
    await page.screenshot({ path: test.info().outputPath(`ground-${width}.png`) })
  }
  // A shallower burn dips into air, where the forecast has no drag.
  await chart.locator('[name=prograde]').fill('-100')
  await button('Update burn').tap()
  await expect(warning).toHaveText(/^Air entry risk · Path enters air on Earth/)
  await chart.locator('[name=prograde]').fill('10')
  await button('Update burn').tap()
  await expect(warning).toBeEmpty()
  await expect.poll(label).toBe('Forecast ready')
})

test('Review saved burn allows a pilot to retime an aborted lesson and earn credit', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const { button, chart, stage } = await openLesson(page)
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await advance(page, 120)
  await button('Abort burn').tap()
  await stage('stopped')
  await button('Review saved burn').tap()
  await stage('compare')
  await button('Edit plan').tap()
  const time = chart.locator('[name=time]')
  await expect(time).toHaveValue('58')
  await time.fill('60')
  await stage('update')
  await snap(page, 'retime')
  await button('Update burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await stage('countdown')
  await advance(page, 62 * 60)
  await stage('check')
  await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
  await snap(page, 'retime-success')
})

test('editing a paused countdown cancels ignition and lets the pilot review the new time', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const { button, chart, stage } = await openLesson(page)
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await advance(page, 120)
  await page.keyboard.press('m')
  await stage('frozen')
  const time = chart.locator('[name=time]')
  await expect(time).toHaveValue('58')
  await time.fill('60')
  await button('Update burn').tap()
  await stage('compare')
  await expect(button('Abort burn')).toBeHidden()
  await expect(chart).toContainText('Countdown cancelled · review the new plan')
  await snap(page, 'paused-update')
  await button('Execute next burn').tap()
  await stage('countdown')
  await advance(page, 62 * 60)
  await stage('check')
  await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
})

for (const stop of ['abort', 'pause']) {
  test(`correcting a committed custom edit after ${stop} earns first burn credit`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const { button, chart, stage } = await openLesson(page)
    await button('Use 10 m/s').tap()
    await button('Add burn').tap()
    await stage('compare')
    await button('Execute next burn').tap()
    await advance(page, 120)
    if (stop === 'abort') {
      await button('Abort burn').tap()
      await stage('stopped')
    }
    await page.keyboard.press('m')
    await stage(stop === 'abort' ? 'review' : 'frozen')
    const time = chart.locator('[name=time]')
    const normal = chart.locator('[name=normal]')
    await expect(time).toHaveValue('58')
    if (stop === 'abort') await time.fill('120')
    else await normal.fill('3')
    await button('Update burn').tap()
    await stage('correct')
    await expect(button('Abort burn')).toBeHidden()
    await expect(time).toHaveAttribute('data-lesson-field', '')
    await button('Use 60 s').tap()
    if (stop === 'pause') {
      await expect(normal).toHaveAttribute('data-lesson-field', '')
      await snap(page, 'correct-normal')
      await button('Use 0 m/s').tap()
    }
    await stage('update')
    await expect(time).toHaveValue('60')
    await expect(normal).toHaveValue('0')
    await button('Update burn').tap()
    await stage('compare')
    await expect(chart.locator('.altitudeDetail .rise')).toContainText('+35.4 km predicted')
    await button('Execute next burn').tap()
    await stage('countdown')
    await advance(page, 62 * 60)
    await stage('check')
    await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
    await snap(page, 'corrected-' + stop)
    await page.reload()
    await stage('replay')
  })
}

for (const [correction, action] of [
  ['prograde', 'correcting Prograde from 20 to 10 m/s'],
  ['time', 'changing T+65 s to T+60 s'],
  ['coast', 'coasting from T+65 s to T+57 s'],
] as const) {
  test(`direct Execute credits a first Add after ${action}`, async ({ page }) => {
    test.setTimeout(240_000)
    const { button, chart, stage } = await openLesson(page)
    const time = chart.locator('[name=time]')
    const prograde = chart.locator('[name=prograde]')
    const overspeed = correction === 'prograde'
    await prograde.fill(overspeed ? '20' : '10')
    if (!overspeed) await time.fill('65')
    await button('Add burn').tap()
    await expect(button('Update burn')).toBeVisible()
    await stage('correct')
    const field = overspeed ? prograde : time
    await expect(field).toHaveAttribute('data-lesson-field', '')
    await expect(field).toHaveValue(overspeed ? '20' : '65')
    await snap(page, 'mistake-' + correction)
    if (correction === 'coast') {
      await button('Return to flight').tap()
      await advance(page, 8 * 60)
      await expect(button('Review saved burn')).toBeVisible()
      await page.keyboard.press('m')
      await expect(time).toHaveValue('57')
    } else {
      if (overspeed) await prograde.fill('10')
      else await button('Use 60 s').tap()
      await stage('update')
      await expect(time).toHaveValue('60')
      await expect(prograde).toHaveValue('10')
      await button('Update burn').tap()
    }
    await stage('compare')
    await expect(chart.locator('.altitudeDetail .rise')).toContainText('+35.4 km predicted')
    await expect(page.locator('.mass')).toHaveText('18000 kg')
    await button('Execute next burn').tap()
    await stage('countdown')
    await advance(page, (correction === 'coast' ? 59 : 62) * 60)
    await stage('check')
    await expect(page.locator('.objective')).toContainText('Burn complete · 0.000 m/s remaining')
    await expect(page.locator('.mass')).toHaveText('17944 kg')
    await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
    await snap(page, 'credited-' + correction)
    await page.reload()
    await stage('replay')
  })
}

for (const stop of ['abort', 'edit'] as const) {
  test(`direct Execute credits a corrected first Add after arming 20 m/s and choosing ${stop}`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    const { button, chart, stage } = await openLesson(page)
    const time = chart.locator('[name=time]')
    const prograde = chart.locator('[name=prograde]')
    await prograde.fill('20')
    await button('Add burn').tap()
    await stage('correct')
    await button('Execute next burn').tap()
    await advance(page, 120)
    if (stop === 'abort') await button('Abort burn').tap()
    await page.keyboard.press('m')
    await expect(time).toHaveValue('58')
    if (stop === 'abort') {
      await expect(time).toHaveAttribute('data-lesson-field', '')
      await snap(page, 'reopened')
    }
    await time.fill('60')
    if (stop === 'abort') {
      await expect(prograde).toHaveAttribute('data-lesson-field', '')
      await snap(page, 'retimed')
    }
    await prograde.fill('10')
    await button('Update burn').tap()
    await stage('compare')
    await expect(button('Abort burn')).toBeHidden()
    await expect(chart.locator('.altitudeDetail .rise')).toContainText('+35.4 km predicted')
    await button('Execute next burn').tap()
    await stage('countdown')
    await advance(page, 62 * 60)
    await stage('check')
    await expect(page.locator('.objective')).toContainText('Burn complete · 0.000 m/s remaining')
    await expect(page.locator('.mass')).toHaveText('17944 kg')
    await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
    await snap(page, 'completed')
    await page.reload()
    await stage('replay')
  })
}

test('Orbit credits a revised burn after coasting into the lesson window', async ({ page }) => {
  test.setTimeout(240_000)
  const { button, chart, stage } = await openLesson(page)
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await stage('compare')
  await button('Execute next burn').tap()
  await advance(page, 120)
  await button('Abort burn').tap()
  await stage('stopped')
  await page.keyboard.press('m')
  await stage('review')
  const time = chart.locator('[name=time]')
  await time.fill('65')
  await button('Update burn').tap()
  await stage('correct')
  await button('Return to flight').tap()
  await advance(page, 8 * 60)
  await expect(button('Review saved burn')).toBeVisible()
  await page.keyboard.press('m')
  await expect(time).toHaveValue('57')
  await button('Execute next burn').tap()
  await stage('countdown')
  await advance(page, 59 * 60)
  await stage('check')
  await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
  await snap(page, 'revised-burn')
  await page.reload()
  await stage('replay')
})

for (const wait of [6, 10, 20]) {
  test(`one lesson burn still counts after reading for ${wait} seconds in flight${wait === 6 ? ' with warp' : ''}`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    if (wait === 10) await page.setViewportSize({ width: 1280, height: 800 })
    const { button, chart, stage } = await openLesson(page)
    if (wait === 20) {
      const revision = async () => (await flightStorage(page, 'sol'))?.slot.revision ?? 0
      const surveyed = await revision()
      await chart.locator('[name=prograde]').fill('-10')
      await button('Add burn').tap()
      await stage('revise')
      await expect(chart.locator('.brief')).toContainText('Update burn')
      await expect(chart.locator('[name=prograde]')).toHaveAttribute('data-lesson-field', '')
      await snap(page, 'wrong-sign')
      await expect.poll(revision, { timeout: 20_000 }).toBeGreaterThan(surveyed)
      await button('Use 10 m/s').tap()
      await stage('update')
      await reachable(button('Update burn'))
      const before = await revision()
      await button('Update burn').tap()
      await stage('compare')
      await expect.poll(revision, { timeout: 20_000 }).toBeGreaterThan(before)
      await page.reload()
      await stage('offer')
      await expect(button('Abort burn')).toBeHidden()
      await button('Review saved burn').tap()
    } else {
      await button('Use 10 m/s').tap()
      await button('Add burn').tap()
    }
    await stage('compare')
    await button('Review burn').tap()
    await button('Return to flight').tap()
    if (wait === 6) {
      await advance(page, 2 * 60)
      await page.keyboard.press(']')
      await advance(page, 2 * 60)
      await expect(page.locator('.factor')).toHaveText('2×')
    } else await advance(page, wait * 60)
    await expect(button('Review saved burn')).toBeVisible()
    if (wait === 20) await button('Review saved burn').tap()
    else await page.keyboard.press('m')
    await stage('compare')
    await expect(chart.locator('[name=time]')).toHaveValue(String(60 - wait))
    await expect(chart.locator('[name=prograde]')).toHaveValue('10')
    // Skip the second comparison. The original absolute node must still fire.
    await button('Execute next burn').tap()
    await stage('countdown')
    await expect(page.locator('.factor')).toHaveText('1×')
    await advance(page, (62 - wait) * 60)
    await stage('check')
    await expect(page.locator('.lesson')).toContainText('Apoapsis raised by 35.4 km')
    await expect(page.locator('.mass')).toHaveText('17944 kg')
    await snap(page, 'credited')
    await button('Open Orbit').tap()
    await stage('done')
    await expect(chart.locator('.altitudeDetail strong')).toHaveText(['400.0', '435.4', '435.4'])
    await expect(chart.locator('.execute')).toBeDisabled()
    await snap(page, 'result')
    await expect
      .poll(async () => (await flightStorage(page, 'sol'))?.slot.fuel, { timeout: 20_000 })
      .toBeLessThan(17950)
    await page.reload()
    await stage('replay')
  })
}

test('skipping the lesson keeps the Orbit title, primary return button and scroll cue', async ({
  page,
  browserName,
}) => {
  // Eight screen sizes on software graphics.
  test.setTimeout(90_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30_000 })
  await page.locator('.lessonSkip').tap()
  await page.getByRole('button', { name: 'Maps', exact: true }).tap()
  await page.getByRole('button', { name: /^Orbit/ }).tap()
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await expect(chart.locator('header h2')).toBeVisible()
  await expect(chart.locator('header h2')).toHaveText('Orbit planner')
  const back = chart.locator('header > button')
  await expect(back).toHaveCSS('background-color', 'rgb(135, 243, 227)')
  for (const [width, height] of [
    [390, 844],
    [320, 480],
    [320, 568],
    [360, 670],
    [844, 390],
    [880, 540],
    [1024, 610],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height })
    const editor = chart.locator('.editor')
    await editor.evaluate((el) => el.scrollTo(0, 0))
    await expectCue(chart, '.editor', `${width}×${height}`)
    if (width === 390)
      await pressCue(page, editor, chart.locator('.scrollCue'), browserName === 'chromium')
    await editor.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    const end = await expectCue(chart, '.editor', `${width}×${height} end`)
    expect(end.shown).toBe(false)
  }
})

test('the More cue over Execute turns the page and never starts the burn', async ({ page }) => {
  test.setTimeout(90_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30_000 })
  await page.locator('.lessonSkip').tap()
  await page.getByRole('button', { name: 'Maps', exact: true }).tap()
  await page.getByRole('button', { name: /^Orbit/ }).tap()
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('[name=time]').fill('600')
  await chart.locator('[name=prograde]').fill('10')
  await chart.locator('.apply').tap()
  const execute = chart.locator('.execute')
  await expect(execute).toBeEnabled()
  // Part way down, the cue lies across the end of the armed button.
  const editor = chart.locator('.editor')
  const cue = chart.locator('.scrollCue')
  async function cover() {
    await editor.evaluate((list) => {
      const button = list.querySelector('.execute')!.getBoundingClientRect()
      list.scrollTop += button.bottom - list.getBoundingClientRect().bottom + 2
    })
    await expect(cue).toHaveCSS('opacity', '1')
    const tag = (await cue.boundingBox())!
    const button = (await execute.boundingBox())!
    const x = tag.x + tag.width / 2
    const y = tag.y + tag.height / 2
    expect(y).toBeGreaterThan(button.y)
    expect(y).toBeLessThan(button.y + button.height)
    expect(x).toBeLessThan(button.x + button.width)
    return { x, y, left: button.x + 12, scroll: await editor.evaluate((el) => el.scrollTop) }
  }
  await page.evaluate(() => {
    document.querySelector('.execute')!.addEventListener('click', () => {
      document.body.dataset.executed = 'yes'
    })
  })
  for (const press of ['tap', 'click'] as const) {
    const spot = await cover()
    if (press === 'tap') await page.touchscreen.tap(spot.x, spot.y)
    else await page.mouse.click(spot.x, spot.y)
    await expect.poll(() => editor.evaluate((el) => el.scrollTop)).toBeGreaterThan(spot.scroll + 5)
    await page.waitForTimeout(550)
    await expect(page.locator('body')).not.toHaveAttribute('data-executed', 'yes')
    await expect(execute).toBeEnabled()
  }
  // The same row beside the cue still belongs to Execute.
  const { left, y } = await cover()
  await page.touchscreen.tap(left, y)
  await expect(page.locator('body')).toHaveAttribute('data-executed', 'yes')
  await expect(page.getByRole('button', { name: 'Abort burn' })).toBeVisible({ timeout: 30_000 })
})

test('chart lettering contrasts with a forced theme and follows a change of theme', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours')
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' })
  await page.setViewportSize({ width: 1366, height: 768 })
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30_000 })
  await page.locator('.lessonSkip').click()
  await page.keyboard.press('m')
  const canvas = page.locator('.tgu-orbit canvas')
  await expect(canvas).toHaveAttribute('aria-description', /per ring/)
  // Count light and dark ink at the scale, and light ink over the body's name.
  const ink = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const g = el.getContext('2d')!
      const dpr = el.width / el.clientWidth
      const count = (x: number, y: number, w: number, h: number, light: boolean) => {
        const { data } = g.getImageData(x * dpr, y * dpr, w * dpr, h * dpr)
        let n = 0
        for (let i = 0; i < data.length; i += 4) {
          const mean = (data[i]! + data[i + 1]! + data[i + 2]!) / 3
          if (data[i + 3]! > 200 && (light ? mean > 180 : mean < 75)) n++
        }
        return n
      }
      const { clientWidth: w, clientHeight: h } = el
      return {
        name: count(w / 2 - 30, h / 2 - 10, 60, 20, true) > 40,
        light: count(w - 120, h - 34, 106, 26, true) > 40,
        dark: count(w - 120, h - 34, 106, 26, false) > 40,
      }
    })
  const onLight = { name: true, light: false, dark: true }
  const onDark = { name: true, light: true, dark: false }
  await expect.poll(ink).toEqual(onLight)
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' })
  await expect.poll(ink).toEqual(onDark)
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' })
  await expect.poll(ink).toEqual(onLight)
  await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' })
  await expect.poll(ink).toEqual(onDark)
})

for (const [code, label] of [
  ['Enter', 'Enter'],
  ['KeyF', 'F'],
] as const) {
  test(`the ${label} binding executes a ready plan in Orbit and only explains itself in flight`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.addInitScript((code) => {
      const bindings = code === 'Enter' ? {} : { execute: code, scan: 'Enter' }
      const settings = { preset: 'low', scale: 0.5, bindings }
      localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify(settings))
    }, code)
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const execute = chart.locator('.execute')
    const guidance = page.locator('.guidance')
    const log = page.locator('.objective')
    // Leave any control by clicking the text beside it.
    const elsewhere = () => chart.locator('.budget').click()
    const press = () => page.keyboard.press(code)
    await page.keyboard.press('m')
    await expect(execute).toBeDisabled()
    await elsewhere()
    await press()
    await expect(chart).toBeVisible()
    await chart.locator('[name=time]').fill('600')
    const prograde = chart.locator('[name=prograde]')
    await prograde.fill('20')
    await press()
    await expect(chart).toBeVisible()
    // WebKit accepts letters in a number field.
    await prograde.fill('20')
    await elsewhere()
    await press()
    await expect(execute).toBeDisabled()
    await button('Add burn').click()
    await expect(execute).toBeEnabled()
    await expect(execute).toHaveAttribute('aria-keyshortcuts', label)
    const list = chart.locator('.pick select')
    await expect(list).toBeFocused()
    if (code === 'Enter') {
      // The burn list and another button keep their own keys.
      await press()
      await chart.getByRole('button', { name: 'Close-up' }).focus()
      await press()
      await expect(chart).toBeVisible()
      await expect(execute).toBeEnabled()
    } else {
      // Any control that has no use for the key passes it on.
      const slider = chart.locator('[aria-label="Adjust prograde"]')
      const closeUp = chart.getByRole('button', { name: 'Close-up' })
      const model = chart.locator('.flightModel summary')
      for (const from of [list, closeUp, slider, model]) {
        await from.focus()
        await expect(execute).toBeEnabled()
        await press()
        await expect(chart).toBeHidden()
        await expect(guidance).toBeVisible()
        await page.keyboard.press('x')
        await expect(guidance).toBeHidden()
        await page.keyboard.press('m')
        await expect(execute).toBeEnabled()
      }
      // A field and a parked lesson note keep it.
      await prograde.focus()
      await press()
      await expect(chart).toBeVisible()
      await prograde.fill('20')
      await button('Reset').click()
      await expect(execute).toBeEnabled()
      await chart.locator('.model').evaluate((note) => {
        note.tabIndex = -1
        note.focus()
      })
      await press()
      await expect(chart).toBeVisible()
      await expect(execute).toBeEnabled()
    }
    await button('Return to flight').click()
    await press()
    await expect(log).toContainText('Open Orbit to review and execute your burn')
    await expect(guidance).toBeHidden()

    await page.keyboard.press('m')
    await expect(execute).toBeEnabled()
    await elsewhere()
    await page.keyboard.down(code)
    await page.keyboard.down(code)
    await page.keyboard.up(code)
    await expect(chart).toBeHidden()
    await expect(guidance).toBeVisible()
    await expect(log).toContainText('Burn armed')
    await press()
    await expect(guidance).toBeVisible()
    await expect(log).toContainText('Burn already armed')
    await page.keyboard.press('x')
    await expect(guidance).toBeHidden()

    // The focused button itself answers once to its own key.
    await page.keyboard.press('m')
    await expect(execute).toBeEnabled()
    await execute.focus()
    await press()
    await expect(chart).toBeHidden()
    await expect(guidance).toBeVisible()
  })
}

// Each layout swaps two keys that exist, or it would silently fall back.
const layouts = {
  Enter: {},
  Digit0: { execute: 'Digit0', recenter: 'Enter' },
  KeyN: { execute: 'KeyN', system: 'Enter' },
  KeyB: { execute: 'KeyB', capture: 'Enter' },
  KeyU: { execute: 'KeyU', forward: 'Enter' },
  KeyR: { execute: 'KeyR', holdRetrograde: 'Enter' },
}
for (const [code, bindings] of Object.entries(layouts)) {
  test(`${code} on Add burn, the list and a slider never arms the burn`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript((bindings) => {
      const settings = { preset: 'low', scale: 0.5, bindings }
      localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify(settings))
    }, bindings)
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const execute = chart.locator('.execute')
    const list = chart.locator('.pick select')
    const guidance = page.locator('.guidance')
    await page.keyboard.press('m')
    await expect(execute).toHaveAttribute('aria-keyshortcuts', code.replace(/^(Key|Digit)/, ''))
    await chart.locator('[name=time]').fill('600')
    await chart.locator('[name=prograde]').fill('20')
    await page.getByRole('button', { name: 'Add burn', exact: true }).focus()
    await page.keyboard.press('Enter')
    // A second Enter lands on the list. In Chromium that opens it.
    if (code === 'Enter') await page.keyboard.press('Enter')
    await expect(execute).toBeEnabled()
    await expect(list).toBeFocused()
    if (code !== 'Enter') await page.keyboard.press(code)
    await expect(chart).toBeVisible()
    await expect(guidance).toBeHidden()
    if (code === 'KeyN') {
      await expect(list.locator('option:checked')).toHaveText('New burn')
      await list.selectOption('0')
      await expect(execute).toBeEnabled()
      await list.focus()
      await page.keyboard.type('bun')
      await expect(chart).toBeVisible()
      await expect(guidance).toBeHidden()
    }
    if (code === 'KeyU' || code === 'KeyR') {
      // Letters from the middle of a name, doubled or after a pause.
      await list.focus()
      await page.keyboard.type('buurr')
      await page.waitForTimeout(1250)
      await page.keyboard.press(code)
      await expect(chart).toBeVisible()
      await expect(guidance).toBeHidden()
      await list.selectOption('0')
      await expect(execute).toBeEnabled()
    }
    for (const key of ['ArrowDown', 'End']) {
      for (const focus of [list, chart.locator('[aria-label="Adjust prograde"]')]) {
        await focus.focus()
        await page.keyboard.press(key)
        await expect(chart).toBeVisible()
        await expect(guidance).toBeHidden()
      }
    }
    if (code !== 'Digit0') return
    // The same key works where it has no other use.
    await chart.getByRole('button', { name: 'Reset', exact: true }).click()
    await list.selectOption('0')
    await expect(execute).toBeEnabled()
    await chart.locator('.flightModel summary').focus()
    await page.keyboard.press(code)
    await expect(chart).toBeHidden()
    await expect(guidance).toBeVisible()
  })
}

test('Escape is never offered as Execute, and Settings says so', async ({ page }) => {
  test.setTimeout(120_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const button = (name: string | RegExp) => settings.getByRole('button', { name })
  await page.keyboard.press(',')
  await button('Key bindings').click()
  await button(/^Execute burn/).click()
  await button(/^Pause/).click()
  await expect(settings).toContainText('Escape closes Orbit. Use its Execute button.')
  await button('Swap').click()
  await button('Done').click()
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const execute = chart.locator('.execute')
  await page.keyboard.press('m')
  await chart.locator('[name=time]').fill('600')
  await chart.locator('[name=prograde]').fill('20')
  await page.getByRole('button', { name: 'Add burn', exact: true }).click()
  await expect(execute).toBeEnabled()
  await expect(execute).not.toHaveAttribute('aria-keyshortcuts')
  await chart.locator('.flightModel summary').focus()
  await page.keyboard.press('Escape')
  await expect(chart).toBeHidden()
  await expect(page.locator('.guidance')).toBeHidden()
})
