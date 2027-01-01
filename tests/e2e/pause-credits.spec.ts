import { test, expect, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { measure } from '../../tools/flight-access/pause-credits/measure'
import { touchTarget } from '../m6-sound/listen'
import { readableAction } from '../m6-onboarding/view'
import { lowDetail } from './lowDetail'
const paths = [
  '/licenses/three.txt',
  '/licenses/rapier.txt',
  '/worlds/earth/CREDITS.md',
  '/catalogue/LICENSE.txt',
]
const capture = process.env.PAUSE_CAPTURE
test.use({ viewport: { width: 480, height: 320 }, hasTouch: true })
test.setTimeout(120000)
async function open(page: Page) {
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.entry')).toContainText('Vacuum')
}
async function record(page: Page, key: string) {
  const credits = page.locator('#credits')
  if (await credits.isVisible()) await credits.scrollIntoViewIfNeeded()
  const data = await page.evaluate(measure)
  if (capture) {
    const path = capture + '/' + test.info().project.name + '-' + key
    await page.screenshot({ path: path + '.png' })
    await writeFile(path + '.json', JSON.stringify(data, null, 2))
  }
  return data.errors.map((e) => key + ' ' + e)
}
async function roundTrip(page: Page, key: string) {
  const pause = page.locator('.pause')
  await expect(pause).toHaveAccessibleName('Pause')
  const original = (await pause.boundingBox())!
  const tap = () =>
    page.touchscreen.tap(original.x + original.width / 2, original.y + original.height / 2)
  await tap()
  await expect(pause).toHaveAccessibleName('Resume')
  await readableAction(pause)
  expect(await pause.boundingBox(), key).toEqual(original)
  if (key === 'landscape') {
    // Leave the clear sky available for dragging the camera while paused.
    await page.locator('#space').tap({ position: { x: 422, y: 195 }, trial: true })
  }
  await Promise.all([touchTarget(pause), touchTarget(page.locator('#credits summary'))])
  if (capture)
    await page.screenshot({ path: capture + '/' + test.info().project.name + '-' + key + '.png' })
  await tap()
  await expect(pause).toHaveAccessibleName('Pause')
  expect(await pause.boundingBox(), key).toEqual(original)
  await expect(page.locator('.factor')).toHaveText('1×')
}

test('the same tap pauses and resumes on desktop and across phone rotation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  await roundTrip(page, 'desktop')
  await page.setViewportSize({ width: 844, height: 390 })
  await roundTrip(page, 'landscape')
  await page.setViewportSize({ width: 390, height: 844 })
  await roundTrip(page, 'phone')
})

test('the same tap pauses and resumes with the phone controls and sound links in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  const sound = page.locator('.flight-sound')
  await page.locator('.controls').tap()
  const pad = page.locator('.axes')
  await expect(pad).toBeVisible()
  for (const height of [720, 844]) {
    await page.setViewportSize({ width: 390, height })
    if (capture)
      await page.screenshot({
        path: capture + '/' + test.info().project.name + '-active-tray-' + height + '.png',
      })
    // Share a frame for the independent viewport checks. Serial checks wait
    // for a new rendered frame per button on the software graphics runner.
    const links = await sound.locator('button:visible').all()
    const buttons = await pad.locator('button').all()
    expect(links.length).toBeGreaterThanOrEqual(2)
    expect(buttons.length).toBeGreaterThan(0)
    await Promise.all([...links, ...buttons].map(touchTarget))
    for (const button of links) {
      // A 44px button can still paint its label over its neighbour.
      const fits = await button.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const label = range.getBoundingClientRect()
        const box = element.getBoundingClientRect()
        return (
          range.getClientRects().length === 1 && label.left >= box.left && label.right <= box.right
        )
      })
      expect(fits, await button.innerText()).toBe(true)
    }
    await roundTrip(page, 'tray-' + height)
  }
})

test('the same tap pauses and resumes after silencing the phone and desktop speaker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  const sound = page.locator('.flight-sound')
  const controls = page.locator('.controls')
  await controls.tap()
  await expect(page.locator('.axes')).toBeVisible()
  await page.getByRole('button', { name: 'Fly silent' }).tap()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  const speaker = sound.getByRole('button', { name: 'Flying silently · Sound options' })
  await touchTarget(speaker)
  await speaker.tap()
  await touchTarget(page.getByRole('button', { name: 'Enable sound' }))
  await speaker.tap()
  await roundTrip(page, 'quiet-phone')
  await controls.tap()
  await page.setViewportSize({ width: 1280, height: 800 })
  await roundTrip(page, 'quiet-desktop')
})

test('on the shortest phone the paused objective and Resume stay readable after skipping', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.getByRole('button', { name: 'Fly silent' }).tap()
  await page.getByRole('button', { name: 'Skip lesson' }).tap()
  await page.setViewportSize({ width: 320, height: 480 })
  await page.getByRole('button', { name: 'Pause', exact: true }).tap()
  const resume = page.getByRole('button', { name: 'Resume', exact: true })
  await expect(resume).toBeVisible()
  await readableAction(resume)
  await resume.focus()
  await readableAction(resume)
  const mission = page.locator('.mission .objective')
  await expect(mission).toBeVisible()
  const rect = (selector: string) => page.locator(selector).boundingBox()
  const [label, thermal] = await Promise.all([mission.boundingBox(), rect('.entry')])
  expect(label!.y + label!.height).toBeLessThanOrEqual(thermal!.y)
  if (capture)
    await page.screenshot({ path: capture + '/' + test.info().project.name + '-paused-replay.png' })
  await resume.tap()
  await expect(page.locator('.factor')).toHaveText('1×')
})

test('Resume stays readable for a pilot who paused with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await open(page)
  const pause = page.locator('.tgu .pause')
  await page.keyboard.press('Tab')
  await pause.press('Enter')
  await expect(pause).toHaveAccessibleName('Resume')
  await expect(pause).toBeFocused()
  await readableAction(pause)
})

test('paused cockpit keeps the lesson clear of the canopy display and flight controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await open(page)
  await page.keyboard.press('v')
  await page.keyboard.press('Escape')
  await expect(page.locator('.tgu.cockpit.paused')).toBeVisible()
  for (const [width, height] of [
    [960, 600],
    [844, 390],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height })
    const layout = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      return {
        top: box('.lesson').top,
        bottom: box('.lesson').bottom,
        right: box('.lesson').right,
        header: box('header').bottom,
        deck: box('.flight').top,
      }
    })
    // From the forward projection of the seat display, with a small
    // allowance for the housing. Short screens move it to the right.
    const edge = height > 510 ? width / 2 - 0.29 * height : width * 0.45
    expect(layout.right).toBeLessThan(edge)
    expect(layout.top).toBeGreaterThanOrEqual(layout.header)
    expect(layout.bottom).toBeLessThan(layout.deck)
    expect(await record(page, 'seat-' + width)).toEqual([])
  }
})

test('credits, lesson, sight and touch tray stay separate across rotation', async ({ page }) => {
  await open(page)
  const credits = page.locator('#credits')
  const summary = credits.locator('summary')
  const failures: string[] = []
  await expect(summary).toBeHidden()
  await expect(page.locator('.lessonStart')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 480 })
  failures.push(...(await record(page, 'active-320')))
  await page.keyboard.press('Escape')
  await expect(summary).toBeVisible()
  await expect(summary).toHaveAccessibleName('Credits and licences')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.addStyleTag({ content: '#space {filter: brightness(0) invert(1)}' })
  for (const [width, height, safe = '0'] of [
    [480, 320],
    [320, 480],
    [390, 844, '47px 0 34px'],
    [844, 390, '0 44px 21px'],
    [568, 320, '0 20px 8px'],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate((inset) => {
      document.querySelector<HTMLElement>('#hud')!.style.inset = inset
      document.documentElement.style.fontSize = inset === '0' ? '16px' : '22px'
      document.querySelector<HTMLElement>('#hud')!.scrollTop = 0
    }, safe)
    for (const state of ['closed', 'open']) {
      await expect(summary).toHaveAccessibleName('Credits and licences')
      await expect(credits).toHaveJSProperty('open', state === 'open')
      failures.push(...(await record(page, width + '-' + state)))
      await summary.tap()
    }
  }
  await page.setViewportSize({ width: 320, height: 480 })
  await page.locator('.controls').tap()
  await expect(page.locator('.axes')).toBeVisible()
  await expect(page.locator('.lesson')).toBeHidden()
  await summary.tap()
  failures.push(...(await record(page, 'tray')))
  if (test.info().project.name === 'chromium') {
    // A physical scroll must work from a disabled steering button, in both
    // directions. The credits now follow the controls in the paused view.
    const cdp = await page.context().newCDPSession(page)
    async function drag(x: number, start: number, dy: number) {
      for (let i = 0; i <= 4; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x, y: start + dy * i }],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const offset = () => page.locator('#hud').evaluate((hud) => hud.scrollTop)
    await page.locator('#hud').evaluate((hud) => (hud.scrollTop = 0))
    const pad = page.locator('.axes button').first()
    const point = async () => {
      const box = (await pad.boundingBox())!
      return [box.x + box.width / 2, box.y + box.height / 2] as const
    }
    await drag(...(await point()), -24)
    await expect.poll(offset).toBeGreaterThan(0)
    await drag(...(await point()), 48)
    await expect.poll(offset).toBe(0)
    await expect(credits).toHaveJSProperty('open', true)
    await cdp.detach()
  }
  await page.locator('.controls').tap()
  await expect(page.locator('.axes')).toBeHidden()
  await page.locator('.pause').tap()
  await expect(credits).toBeHidden()
  await expect(page.locator('.factor')).toHaveText('1×')
  expect(failures).toEqual([])
})
test('enlarged credits return after scrolling the paused tray and resuming', async ({ page }) => {
  await open(page)
  await page.setViewportSize({ width: 320, height: 480 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '22px'))
  const hud = page.locator('#hud')
  const offset = () => hud.evaluate((el) => el.scrollTop)
  const summary = page.locator('#credits summary')
  await page.keyboard.press('Escape')
  await page.locator('.controls').tap()
  await summary.tap()
  await expect(page.locator('.axes')).toBeVisible()
  await hud.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect.poll(offset).toBeGreaterThan(44)
  await page.locator('.pause').tap()
  await expect(summary).toBeHidden()
  await page.locator('.pause').tap()
  await expect(summary).toBeVisible()
  await expect.poll(offset).toBe(0)
  await expect(page.locator('#credits')).toHaveJSProperty('open', true)
  expect(await record(page, 'tray-repaused-22px')).toEqual([])
  await summary.tap()
  await expect(page.locator('#credits')).toHaveJSProperty('open', false)
})

test('attribution order, dialogs and Escape preserve flight ownership', async ({ page }) => {
  await open(page)
  const credits = page.locator('#credits')
  const summary = credits.locator('summary')
  const canvas = page.locator('#space')
  const press = (key: string) => page.keyboard.press(key)
  await press('Escape')
  await expect(summary).toBeVisible()
  await summary.press('Enter')
  await expect(credits.locator('a')).toHaveText(['Three.js', 'Rapier', 'NASA imagery', 'HYG stars'])
  const mutations = await credits.evaluate(async (panel) => {
    let count = 0
    const observer = new MutationObserver((changes) => (count += changes.length))
    observer.observe(panel, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    })
    for (let frame = 0; frame < 12; frame++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    observer.disconnect()
    return count
  })
  expect(mutations).toBe(0)
  for (const path of paths) {
    await press('Tab')
    const link = credits.locator('a[href="' + path + '"]')
    await expect(link).toBeFocused()
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener')
  }
  await press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.locator('.settings').click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await expect(credits).toBeHidden()
  await press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(summary).toBeVisible()
  // The native dialog may return to body when its invoker was hidden.
  // Exercise actual input ownership in both cases.
  await press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await page.locator('.flights').tap()
  await expect(credits).toBeHidden()
  await page.getByRole('button', { name: 'Flight journal' }).tap()
  await expect(page.locator('.tgu')).toBeHidden()
  await expect(credits).toBeHidden()
  await page.getByRole('button', { name: 'Return to flight' }).tap()
  await expect(canvas).toBeFocused()
  await expect(summary).toBeVisible()
  await press('Escape')
  await expect(credits).toBeHidden()
  await expect(page.locator('.factor')).toHaveText('1×')
  await press('v')
  await expect(page.locator('.cycleView span')).toHaveText('chase')
})

test('expanded credits across flight exchange and synthetic graphics interruption', async ({
  page,
}) => {
  await page.setViewportSize({ width: 920, height: 620 })
  await open(page)
  const credits = page.locator('#credits')
  const canvas = page.locator('#space')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.keyboard.press('Escape')
  await credits.locator('summary').click()
  await expect(credits.locator('a').last()).toBeVisible()
  await button('Flights').click()
  await button('New & saved flights').click()
  await expect(credits).toBeHidden()
  await button('New flight').click()
  await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await page.locator('.launch[data-mode="sandbox"]').click()
  await button('Start flight').click()
  await expect(page.getByRole('dialog', { name: 'Flight menu' })).toHaveCount(0, { timeout: 60000 })
  await expect(canvas).toBeFocused()
  await expect(page.locator('.tgu')).toHaveCount(1)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(credits).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(credits.locator('a').last()).toBeVisible()
  expect(await record(page, 'exchanged')).toEqual([])
  await canvas.evaluate((surface) =>
    surface.dispatchEvent(new Event('webglcontextlost', { cancelable: true })),
  )
  const retry = page.locator('#retry')
  await expect(retry).toBeVisible({ timeout: 10000 })
  await expect(credits).toBeHidden()
  await expect(canvas).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
  await expect(page.locator('#licenses a').last()).toBeVisible()
  if (capture)
    await page.screenshot({ path: capture + '/' + test.info().project.name + '-synthetic.png' })
  await retry.click()
  await expect(canvas).toBeFocused({ timeout: 30000 })
  await expect(page.locator('.tgu')).toHaveCount(1)
  await expect(credits).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(credits.locator('summary')).toBeVisible()
  expect(await record(page, 'restarted')).toEqual([])
})
