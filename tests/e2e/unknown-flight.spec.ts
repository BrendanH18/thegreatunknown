import { expect, test } from '@playwright/test'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

test('Unknown reports stay with the discovered system when switching flights', async ({
  page,
}, info) => {
  test.setTimeout(215000)
  const ready = { timeout: 60000 }
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name: string | RegExp) => button(name).click()
  const panel = async (name: string) => {
    await click('Flights')
    await click(name)
  }
  const menu = page.locator('dialog.flight-menu')
  const office = page.getByRole('dialog', { name: 'Missions', exact: true })
  const load = async (name: string) => {
    await click('Load ' + name)
    await click('Load flight')
    await expect(menu).toHaveCount(0, ready)
  }

  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  await click('Select target')
  await click('Moon')
  await panel('New & saved flights')
  const sol = await autosaved(page, 'sol')
  expect(sol).toMatchObject({ system: 'sun', frame: 'earth', target: 'moon', surveys: 0 })
  await click('New flight')
  await page.getByLabel('Seed', { exact: true }).fill('42')
  await click(/^The Great Unknown/)
  await click('Start flight')
  await expect(menu).toHaveCount(0, ready)
  await panel('Missions')
  await expect(button('First light')).toBeVisible(ready)
  await expect(button('Sea trials')).toHaveCount(0)
  await click('First light')
  await click('Accept mission')
  await click('Back to flight')
  await click(/^Scan/)
  await expect(button(/^Collect/)).toBeEnabled(ready)
  await click(/^Collect/)
  await panel('Missions')
  await click('File report')
  await expect(office).toContainText('Surveyor · 2 merit')
  await click('Back to flight')
  await panel('New & saved flights')
  const unknown = await autosaved(page, 'unknown')
  const home = 'gen/1/10,-1,1/0'
  expect(unknown).toMatchObject({ system: home, frame: home + '/start/p0', surveys: 1 })
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(sol)

  await load('Exploration · Earth')
  await expect(button('Select target')).toHaveAccessibleDescription('Moon')
  await panel('Missions')
  await expect(office).toContainText('Cadet · 0 merit', ready)
  await expect(button('First light')).toBeVisible()
  await expect(button('Sea trials')).toBeVisible()
  await click('Back to flight')
  await panel('New & saved flights')
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(unknown)
  await load('Exploration · The Great Unknown')
  await panel('Missions')
  await expect(office).toContainText('Surveyor · 2 merit', ready)
  await expect(button('First light')).toHaveCount(0)
  await expect(button('Two bearings')).toBeVisible()
  await click('Reports')
  await click(/^First light/)
  await expect(office).toContainText('Filed')
  if (process.env.FIELD_CAPTURE)
    await page.screenshot({
      path: 'artifacts/expansion/missions/live/' + info.project.name + '-unknown.png',
    })
  expect(errors).toEqual([])
})
