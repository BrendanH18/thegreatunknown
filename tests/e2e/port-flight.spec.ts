import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'
import { enter, openPhone, restore, testPilot } from './testPilot.ts'

const ready = { timeout: 60000 }
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const deck = (p: Page) => p.getByRole('region', { name: 'Station controls' })
const saves = (p: Page) => deck(p).getByRole('button', { name: 'Saves', exact: true })
const outfit = { finish: 'cobalt', payload: 'spectrometer' }

test('a guest files at Shepherd and resumes at the same berth', async ({ page }, info) => {
  test.setTimeout(180_000)
  await lowDetail(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await resume(
    page,
    JSON.parse(
      readFileSync('tasks/ops/gameplay-repair/G16/evidence/shepherd.json', 'utf8'),
    ) as FlightRecord,
  )
  const missions = deck(page).getByRole('button', { name: 'Missions', exact: true })
  const office = page.getByRole('dialog', { name: 'Missions', exact: true })
  const capture = async (name: string) => {
    if (process.env.FIELD_CAPTURE)
      await page.screenshot({
        path:
          'artifacts/expansion/stations/live/' + info.project.name + '-shepherd-' + name + '.png',
      })
  }
  await expect(deck(page)).toContainText('Shepherd')
  await expect(button(page, 'Flights')).toHaveCount(1)
  await expect(missions).toHaveAccessibleDescription('File report')
  await capture('ready')
  await missions.click()
  await expect(office).toContainText('Ready to file · +6 merit', ready)
  await expect(office).toContainText('Station to station')
  await button(page, 'File report').click()
  await expect(office).toContainText('Navigator · 8 merit')
  await button(page, 'Back to flight').click()
  await expect(missions).toHaveAccessibleDescription('Review')
  await saves(page).click()
  expect(await autosaved(page, 'sol')).toMatchObject({ berth: 'saturn', fuel: 18000 })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await expect(deck(page)).toContainText('Shepherd', ready)
  await expect(missions).toHaveAccessibleDescription('Review')
  await capture('resumed')
  await missions.press('Enter')
  await expect(office).toContainText('Navigator · 8 merit', ready)
  await expect(button(page, 'Active')).toHaveCount(0)
  await button(page, 'Reports').click()
  const filed = office.getByRole('button', { name: /Station to station/ })
  await expect(filed).toHaveCount(1)
  await filed.click()
  await capture('reported')
  await button(page, 'Target Jupiter').click()
  await expect(office).toContainText('Depart the station first')
  await button(page, 'Back to flight').click()
  await expect(button(page, 'Depart')).toBeEnabled()
})

test('fly to Meridian, refit, restore on a phone and depart', async ({ page, browser }, info) => {
  test.setTimeout(430000)
  const pilot = info.project.name === 'chromium' ? await testPilot() : undefined
  const errors: string[] = []
  async function capture(p: Page, name: string) {
    if (process.env.FIELD_CAPTURE)
      await p.screenshot({
        path: 'artifacts/expansion/stations/live/' + info.project.name + '-' + name + '.png',
      })
  }
  async function open(p: Page) {
    p.on('pageerror', (error) => errors.push(error.message))
    await p.addInitScript(() => {
      localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({
          preset: 'low',
          scale: 0.5,
          bindings: { yawLeft: 'KeyJ', rollRight: 'KeyL' },
        }),
      )
    })
    await enter(p, p !== page, pilot)
  }
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const click = (name: string) => button(page, name).click()
    await click('Fly silent')
    await click('Flights')
    await click('Missions')
    await click('Sea trials')
    await click('Accept mission')
    await click('Back to flight')
    await click('Pause')
    await click('Flights')
    await click('Space stations')
    await expect(deck(page)).toContainText('Meridian', ready)
    await expect(button(page, 'Flying silently · Sound options')).toBeInViewport()
    await expect(page.locator('.factor')).toHaveText('1×')
    await expect(button(page, 'Capture')).toBeDisabled()
    await expect(button(page, 'Move left').locator('kbd')).toHaveText('J')
    await expect(button(page, 'Move up')).toHaveAttribute('aria-keyshortcuts', 'L')
    await page.locator('#space').focus()
    await page.keyboard.down('a')
    await expect(button(page, 'Move left')).not.toHaveClass(/held/)
    await page.keyboard.up('a')
    await page.keyboard.down('j')
    await expect(button(page, 'Move left')).toHaveClass(/held/)
    await page.keyboard.up('j')
    await expect(button(page, 'Move left')).not.toHaveClass(/held/)
    await capture(page, 'manual')
    if (info.project.name === 'chromium') {
      await page.locator('#space').focus()
      await page.evaluate(() => {
        const pad = {
          id: 'station',
          mapping: 'standard',
          connected: true,
          index: 0,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
        }
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
      })
      await expect(deck(page).locator('.dpGamepad')).toBeVisible(ready)
      const start = (pressed: boolean) =>
        page.evaluate((value) => {
          Object.assign(navigator.getGamepads()[0]!.buttons[9]!, {
            pressed: value,
            value: Number(value),
          })
        }, pressed)
      await start(true)
      await expect(button(page, 'Resume')).toBeVisible(ready)
      await start(false)
      await expect(deck(page)).toBeHidden()
      await page.evaluate(
        () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      )
      await start(true)
      await expect(deck(page)).toBeVisible(ready)
      await start(false)
      await page.evaluate(() => Reflect.deleteProperty(navigator, 'getGamepads'))
    }
    await button(page, 'Guided approach').press('Enter')
    await expect(deck(page)).toContainText('Guidance brakes for you')
    await button(page, 'Manual').press('Enter')
    await expect(button(page, 'Manual')).toHaveAttribute('aria-pressed', 'true')
    await expect(deck(page)).not.toContainText('Guidance brakes for you')
    await expect(button(page, 'Align')).toHaveAttribute('aria-pressed', 'true')
    await click('Guided approach')
    await expect(deck(page)).toContainText('Guidance brakes for you')
    await click('Pace')
    await click('Pace')
    await expect(button(page, 'Pace')).toHaveText('Pace 16×')
    await capture(page, 'approach')
    await expect(button(page, 'Capture')).toBeEnabled({ timeout: 155000 })
    await expect(deck(page)).toContainText('Ready to dock. Press Capture.')
    await capture(page, 'ready')
    await click('Capture')
    await expect(button(page, 'Depart')).toBeEnabled()
    const read = async () => (await flightStorage(page, 'sol', !!pilot))?.slot
    await expect.poll(read, ready).toMatchObject({ version: 7, berth: 'earth', mode: 'sol' })
    expect((await read())?.fuel).toBeLessThan(18000)
    await click('Service ship')
    await expect.poll(read, ready).toMatchObject({ berth: 'earth', fuel: 18000 })
    await click('Vermilion')
    await click('Relay')
    await expect(button(page, 'Relay')).toHaveAttribute('aria-pressed', 'true')
    await capture(page, 'relay')
    await click('Cobalt')
    await click('Spectrometer')
    await expect(button(page, 'Spectrometer')).toHaveAttribute('aria-pressed', 'true')
    await expect(deck(page)).toContainText('Refit applied · Cobalt · Spectrometer')
    await expect(saves(page)).toContainText('Check autosave')
    await capture(page, 'fitted')
    await saves(page).click()
    await expect(page.getByRole('dialog', { name: 'Flight menu' })).toBeVisible()
    await expect(deck(page)).toBeHidden()
    const slot = await autosaved(page, 'sol', !!pilot)
    expect(slot).toMatchObject({ berth: 'earth', fuel: 18000 })
    await capture(page, 'autosaved')
    if (pilot) {
      const record = await pilot.saved('sol', slot.digest)
      expect(record.missions).toMatchObject({
        active: { kind: 'shakedown', proofs: [{ type: 'dock', bodyId: 'earth', call: 1 }] },
      })
      expect(record.shipLog).toMatchObject({
        berth: { bodyId: 'earth' },
        calls: [{ bodyId: 'earth', count: 1 }],
        outfit,
      })
      expect(record.voyage.snapshot.ship.fuel).toBe(18000)
    }
    const mobile = await openPhone(page, browser, pilot)
    try {
      const p = await mobile.newPage()
      await open(p)
      const tap = (name: string) => button(p, name).tap()
      const berth = await restore(p, 'sol', pilot)
      if (!pilot) expect(berth.digest).toBe(slot.digest)
      await expect(button(p, 'Load Exploration · Earth')).toHaveAccessibleDescription(
        /Docked at Meridian/,
        ready,
      )
      if (info.project.name === 'chrome' || info.project.name === 'dev') {
        await p.route(/\/assets\/portTools-[\w-]+\.js$/, (route) => route.abort(), { times: 1 })
        await tap('Load Exploration · Earth')
        await tap('Load flight')
        await expect(p.locator('.flight-menu > .notice')).toContainText(
          'Station download interrupted',
          ready,
        )
        await expect(deck(p)).toHaveCount(0)
        expect((await flightStorage(p, 'sol'))?.slot).toEqual(berth)
      }
      await tap('Load Exploration · Earth')
      await tap('Load flight')
      await expect(button(p, 'Depart')).toBeEnabled(ready)
      await expect(button(p, 'Cobalt')).toHaveAttribute('aria-pressed', 'true')
      await expect(button(p, 'Spectrometer')).toHaveAttribute('aria-pressed', 'true')
      await expect(p.locator('.flight-sound')).toBeVisible()
      expect((await p.locator('.flight-sound').boundingBox())!.y).toBeLessThan(120)
      await expect(p.locator('[data-scene-quality="temporary"]')).toHaveCount(0, ready)
      if (pilot) await expect(p.locator('.tgu:visible button.account')).toBeVisible()
      await capture(p, 'phone')
      await saves(p).tap()
      await expect(button(p, 'Load Exploration · Earth')).toBeEnabled(ready)
      await expect(button(p, 'Load Exploration · Earth')).toHaveAccessibleDescription(
        /Docked at Meridian/,
      )
      await tap('Return to flight')
      await expect(button(p, 'Spectrometer')).toHaveAttribute('aria-pressed', 'true')
      await p.setViewportSize({ width: 844, height: 390 })
      await expect(saves(p)).toBeInViewport()
      await expect(button(p, 'Depart')).toBeInViewport()
      await expect(button(p, 'Spectrometer')).toBeInViewport({ ratio: 0.99 })
      await capture(p, 'short')
      await p.setViewportSize({ width: 390, height: 844 })
      await tap('Graphite')
      await tap('Standard')
      await capture(p, 'phone-stock')
      if (info.project.name !== 'webkit') await tap('Relay')
      await tap('Depart')
      await expect(button(p, 'Capture')).toBeDisabled()
      await expect(deck(p)).toContainText('Move clear before a retrograde burn')
      await capture(p, 'phone-released')
      await tap('Abort')
      await capture(p, 'phone-abort')
      await tap('Move clear')
      await expect(button(p, 'Move clear')).toHaveAttribute('aria-pressed', 'true')
      await tap('Pace')
      await tap('Pace')
      await expect(button(p, 'Pace')).toHaveText('Pace 16×')
      await expect(deck(p)).toContainText('Clear of arrays', { timeout: 120000 })
      await expect(button(p, 'Pace')).toHaveText('Pace 1×')
      await capture(p, 'clear')
      await tap('Close station')
      await expect(deck(p)).toBeHidden()
      await expect(button(p, 'Flights')).toBeVisible()
      await tap('Flights')
      await tap('Missions')
      const office = p.getByRole('dialog', { name: 'Missions', exact: true })
      await expect(office).toContainText('Sea trials')
      if (info.project.name === 'webkit') {
        await expect(office).toContainText('1 of 2 complete')
        await expect(button(p, 'File report')).toHaveCount(0)
      } else {
        await tap('File report')
        await expect(office).toContainText('Surveyor · 2 merit')
        await capture(p, 'mission')
      }
      expect(errors).toEqual([])
    } finally {
      await mobile.close()
    }
  } finally {
    await pilot?.close()
  }
})
