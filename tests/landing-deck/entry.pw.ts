import { expect, test } from '@playwright/test'
import type * as Core from '../../src/core'
import type { ExcursionDisplay } from '../../src/core/contracts'
import type * as Panel from '../../src/ui/landing'
import { button, last, mount, publish } from './fixture'

test.beforeEach(mount)

test('surface marks accept the printed minus sign and a decimal comma', async ({ page }) => {
  const lat = page.getByLabel('Latitude °N')
  const lon = page.getByLabel('Longitude °E')
  const set = button(page, 'Set mark')
  for (const [north, east, latitude, longitude] of [
    ['−90', '−180', -90, -180],
    ['-4,5895', '.5', -4.5895, 0.5],
  ] as const) {
    await button(page, 'Surface mark').tap()
    await lat.fill(north)
    await lon.fill(east)
    await set.tap()
    expect(await last(page)).toEqual({ type: 'mark', site: { latitude, longitude } })
  }
  await button(page, 'Surface mark').tap()
  for (const bad of ['', '1e1', '1,2,3', '−−4', '90,1']) {
    await lat.fill(bad)
    await set.tap()
    await expect(lat).toBeFocused()
  }
  expect(await page.evaluate(() => window.commands.length)).toBe(2)
})

test('the field log names the walking keys in use', async ({ page }) => {
  const excursion: ExcursionDisplay = {
    walker: { bodyId: 'earth', latitude: 0, longitude: 0, altitude: 0, distance: 0, heading: 0 },
    sites: [],
    stakes: [],
    speed: 0,
    shipDistance: 0,
    shipBearing: 0,
    canBoard: true,
    selected: -1,
    distance: 0,
    bearing: 0,
    canSample: false,
    message: '',
  }
  const log = page.getByRole('dialog', { name: 'Field log' })
  const read = async () => {
    await button(page, 'Field log').tap()
    await log.getByText('Walking controls').tap()
    const text = await log.locator('details p').first().innerText()
    await log.getByText('Walking controls').tap()
    await button(page, 'Close field log').tap()
    return text
  }
  const standard =
    'Hold W or S to walk. A and D turn. Q and E move sideways. Hold Shift or tap Brisk to walk faster.'
  await publish(page, { phase: 'supported', excursion })
  expect(await read()).toBe(standard)
  await page.evaluate(async () => {
    window.deck.dispose()
    const core = 'core'
    const { defaultSettings }: typeof Core = await import('/src/' + core + '/index.ts')
    const settings = defaultSettings()
    const file = 'landing'
    const { createLandingPanel }: typeof Panel = await import('/src/ui/' + file + '.ts')
    window.deck = createLandingPanel(document.querySelector('main')!, () => {}, settings)
    window.remap = (bindings) => {
      settings.bindings = { ...settings.bindings, ...bindings }
    }
  })
  await publish(page, {})
  expect(await read()).toBe(standard)
  await page.evaluate(() => window.remap({ pitchUp: 'KeyI', rollLeft: 'BracketLeft' }))
  expect(await read()).toContain('Hold I or S to walk. A and D turn. [ and E move sideways.')
  await page.evaluate(() => window.remap({ pitchUp: 'KeyW', rollLeft: 'KeyQ' }))
  expect(await read()).toBe(standard)
})

declare global {
  interface Window {
    remap: (bindings: Record<string, string>) => void
  }
}
