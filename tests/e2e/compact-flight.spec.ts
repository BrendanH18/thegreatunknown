import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import type { FlightRecord } from '../../src/core/contracts'
import { layout } from '../../tools/compact-flight/layout'
import { advance, installClock } from '../lunar/clock'
import { instrumentFace } from '../m6-onboarding/cockpit'
import { readableAction } from '../m6-onboarding/view'
import { lowDetail, open } from './lowDetail'
import { resume } from './resumeGuest'
const url = 'http://127.0.0.1:5173/tools/'
const thrust = (page: Page) => page.getByRole('button', { name: /^Thrust/ })
const capture = process.env.COMPACT_CAPTURE
async function save(page: Page, name: string, info?: unknown) {
  if (!capture) return
  const path =
    'artifacts/w8/compact-flight/' + capture + '/' + test.info().project.name + '-' + name
  await page.screenshot({ path: path + '.png' })
  if (info) await writeFile(path + '.json', JSON.stringify(info, null, 2))
}
test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 480 } })

test('critical warnings on a dry ship stay on release alongside any impact risk', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await lowDetail(page)
  const approach = JSON.parse(
    await readFile('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  approach.voyage.snapshot.ship.fuel = 0
  const orbit = structuredClone(approach)
  Object.assign(orbit.voyage.snapshot.ship.velocity, { x: 0, y: 1600 })
  const mission = page.locator('.mission')
  const text = mission.locator('.objectiveText')
  for (const record of [orbit, approach]) {
    await resume(page, record)
    await page.keyboard.down('Space')
    await expect(text).toContainText(
      record === orbit ? 'Fuel empty · Flights → Space stations' : 'Impact risk',
      {
        timeout: 60_000,
      },
    )
    await expect(mission).toHaveRole('status')
    await expect(mission).toBeInViewport({ ratio: 1 })
    await expect(mission).toHaveCSS('border-left-style', 'solid')
    await expect(mission).toHaveCSS('border-left-color', 'rgb(255, 81, 81)')
    await readableAction(mission)
    expect((await page.evaluate(layout)).issues).toEqual([])
    await save(page, record === orbit ? 'dry' : 'impact')
    await page.keyboard.up('Space')
    if (record === orbit) {
      await expect(text).toContainText('Fuel empty · Flights → Space stations')
      await expect(mission).toHaveCSS('border-left-style', 'solid')
    } else {
      await expect(text).toContainText('Impact risk')
      await expect(mission).toHaveCSS('border-left-style', 'solid')
    }
  }
})

test('survey rewards, sound and abort stay clear of the instruments through rotation', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await lowDetail(page)
  await page.addInitScript(installClock)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const speaker = page.locator('.flight-sound .soundOptions')
  const stage = (name: string) =>
    expect(page.locator('.lesson')).toHaveAttribute('data-stage', name)
  const feedback = page.locator('.mission.feedback:visible')
  const check = async (state: string) => {
    const result = await page.evaluate(layout)
    expect(result.issues, state).toEqual([])
    await save(page, state, result)
  }
  await page.goto('/play')
  await button('Start tutorial').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await stage('scan')
  await page.locator('.scan').tap()
  await advance(page, 260)
  await stage('collect')
  await expect(feedback).toContainText('+4 data')
  await expect(feedback).toHaveCSS('border-left-style', 'none')
  const entry = page.locator('.entry:visible')
  await expect(entry).toHaveAccessibleDescription(/300 K · Vacuum · Shield 24\.0 kg · Hull 100%/)
  // Each pair fits one line, keeping both separators between their readings.
  for (const row of [entry.locator('b'), entry.locator('span')]) {
    expect(
      await row.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight)),
    ).toBe(true)
  }
  await check('survey')
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(button('Fly silent')).toBeVisible()
  await expect(button('Skip lesson')).toBeVisible()
  await check('survey-sound')
  await page.locator('.scan').tap()
  await stage('orbit')
  await page.setViewportSize({ width: 320, height: 480 })
  await speaker.tap()
  await expect(feedback).toContainText('+2 resources')
  await check('sample-sound')
  await speaker.tap()
  await page.setViewportSize({ width: 480, height: 320 })
  await check('sample-landscape')
  await button('Open Orbit').tap()
  await stage('edit')
  await button('Use 10 m/s').tap()
  await button('Add burn').tap()
  await button('Review burn').tap()
  await button('Execute next burn').tap()
  await stage('countdown')
  await expect(page.locator('.lesson')).toContainText('Steering cancels the burn')
  await expect(page.locator('.mission')).toBeHidden()
  await expect(button('Hide tips')).toBeVisible()
  await check('countdown-landscape')
  await button('Controls').tap()
  await page.setViewportSize({ width: 320, height: 480 })
  await speaker.tap()
  await expect(button('Fly silent')).toBeVisible()
  await expect(page.locator('.axes button:visible')).toHaveCount(16)
  await expect(button('Abort burn')).toBeVisible()
  await expect(page.locator('.guidance .remaining')).toBeVisible()
  await check('countdown-tray-sound')
  await page.setViewportSize({ width: 390, height: 320 })
  await expect(page.getByRole('button', { name: 'Stop rotation (Damp)' })).toBeVisible()
  await expect(page.locator('.guidance .remaining')).toBeVisible()
  await check('countdown-tray-sound-landscape')
  await page.setViewportSize({ width: 320, height: 480 })
  await button('Abort burn').tap()
  await stage('stopped')
  await page.setViewportSize({ width: 480, height: 320 })
  await check('aborted-tray-landscape')
  await button('Controls').tap()
  await page.setViewportSize({ width: 320, height: 480 })
  await expect(feedback).toContainText('Burn aborted')
  await expect(button('Review saved burn')).toBeVisible()
  await check('aborted')
})

test('an armed coast leaves the cockpit view button and horizon clear with Controls open', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const width = 568
  const height = 320
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.setViewportSize({ width, height })
  await page.addInitScript(installClock)
  await open(page, '/play?mode=unknown&galaxy=42')
  await advance(page, 8)
  await page.locator('.cycleView').tap()
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await button('Maps').tap()
  await page.getByRole('button', { name: /^Orbit/ }).tap()
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('[name=time]').fill('2700')
  await chart.locator('[name=prograde]').fill('20')
  await button('Add burn').tap()
  await chart.getByRole('button', { name: /execute next burn/i }).tap()
  await advance(page, 8)
  await button('Controls').tap()
  await expect(page.locator('.guidance .phase')).toContainText('Burn armed · coasting')
  await expect(page.locator('.axes button:visible')).toHaveCount(16)
  const result = await page.evaluate(layout)
  expect(result.issues).toEqual([])
  await save(page, 'coast-tray-landscape', result)
  const lift = page.locator('.axes [value="liftUp"]')
  const position = await lift.boundingBox()
  expect(position!.y).toBeGreaterThanOrEqual(instrumentFace(width, height).bottom * height)
  await button('Abort burn').tap()
  await advance(page, 8)
  await expect(page.locator('.guidance')).toBeHidden()
  expect(await lift.boundingBox()).toEqual(position)
})

test('mass remains legible beside live warnings, guidance and all held controls', async ({
  page,
}) => {
  await page.goto(url + 'entry-instruments/?mock&safe')
  await expect(page.locator('.entry strong')).toContainText('Ablating')
  const failures: string[] = []
  for (const [width, height, inset = '0'] of [
    [320, 480],
    [320, 568],
    [360, 480],
    [375, 667],
    [390, 844, '47px 0 34px'],
    [470, 930, '48px 14px 34px'],
    [320, 640, '24px 0 16px'],
    [393, 852, '44px 0 34px'],
    [430, 932],
    [320, 540],
    [390, 720],
    [480, 320],
    [529, 390],
    [568, 320],
    [640, 360],
    [844, 390, '0 44px 21px'],
    [930, 470, '0 50px 21px'],
    [375, 812, '59px 0 34px'],
    [320, 600],
    [320, 680],
    [320, 741],
    [530, 320],
    [667, 375],
    [480, 360],
    [812, 375, '0 44px 21px'],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(
      ({ inset, width }) => {
        document.querySelector<HTMLElement>('.tgu')!.style.inset = inset
        document.body.style.background = width % 3 ? 'white' : '#0f638b'
        document.documentElement.style.fontSize = inset === '0' ? '16px' : '20px'
        window.instruments.phase(null)
        window.instruments.firing(false)
      },
      { inset, width },
    )
    async function check(state: string) {
      const id = width + 'x' + height + '-' + state
      const m = await page.evaluate(layout)
      if (inset !== '0' && width <= 470) expect(m.size).toBe(18)
      if (m.issues.length) failures.push(id + ' ' + m.issues.join(', '))
      await save(page, id, m)
    }
    await check('offer')
    await page.evaluate(() => {
      window.instruments.firing(true)
      window.instruments.phase('burning')
    })
    await check('burn')
    await page.locator('.controls').tap({ timeout: 2500 })
    await page.evaluate(() => window.instruments.render())
    await expect(thrust(page)).toBeVisible()
    await check('tray')
    await page.locator('.controls').tap()
  }
  expect(failures).toEqual([])
})

async function withoutEntry(page: Page, prefix: string) {
  await expect(page.locator('.entry')).toHaveCount(0)
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  const issues: string[] = []
  for (const [width, height] of [
    [320, 480],
    [390, 844],
    [480, 320],
    [568, 320],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const expanded of [false, true]) {
      await expect(thrust(page)).toBeVisible({ visible: expanded })
      const key = prefix + '-' + width + '-' + expanded
      const result = await page.evaluate(layout)
      if (result.issues.length) issues.push(key + ' ' + result.issues.join(', '))
      await save(page, key, result)
      await page.locator('.controls').tap({ timeout: 2500 })
    }
  }
  expect(issues).toEqual([])
}

test('the optional entry source can be absent', async ({ page }) => {
  await page.goto(url + 'entry-instruments/?off')
  await withoutEntry(page, 'off')
})

test('guidance and a framed Moon stay clear without the lesson', async ({ page }) => {
  await page.goto(url + 'target-view/')
  await page.getByRole('button', { name: /^Frame target/ }).tap()
  await expect(page.locator('#space')).toBeFocused()
  await page.evaluate(() => window.targetView.burn('Camera facing Moon'))
  await withoutEntry(page, 'moon')
})

test('a real burn and the paused replacement show the correct mass immediately', async ({
  page,
}) => {
  await page.goto(url + 'compact-flight/')
  const fuel = page.locator('.flight .fuel')
  await expect(fuel).toBeVisible()
  await expect(fuel).toHaveText('Fuel 18000 kg')
  await expect(fuel).not.toHaveAttribute('aria-live', /.+/)
  const idle = await page.evaluate(() => window.compact.idle())
  expect(idle.mutations).toBe(0)
  expect(idle.stable).toBe(true)
  await save(page, 'vacuum', idle)
  const kg = await page.evaluate(() => window.compact.burn())
  expect(kg).toBeLessThan(18000)
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(fuel).toHaveText('Fuel ' + Math.round(kg) + ' kg')
  await save(page, 'spent', { kg })
  const result = await page.evaluate(() => window.compact.refuel())
  expect(result).toEqual({ near: 'Fuel  <1 kg', empty: 'Fuel  0 kg', full: 'Fuel  18000 kg' })
  await expect(page.locator('.objective')).toHaveText('Tank filled to 18,000 kg · free')
  await save(page, 'refuel', result)
})
