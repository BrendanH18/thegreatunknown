import { expect, test } from '@playwright/test'
import { autosaved } from '../e2e/flightAutosave'
import { openReturn } from '../m4-flight/menu'
import { button, flight, listen, signal, states } from './listen'

test.beforeEach(async ({ page }) => listen(page))

test('New, jump, service and Load exchange canvases but keep one consent and device', async ({
  page,
}, info) => {
  const sound = await flight(page)
  const canvas = page.locator('#space')
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  const choose = (name: string) => button(page, name).tap()
  const open = async () => {
    await choose('Flights')
    await choose('New & saved flights')
    await expect(menu).toBeVisible()
  }
  await choose('Enable sound')
  await signal(page, 'Sol', true)
  const bar = await sound.elementHandle()
  let current = await canvas.elementHandle()
  const ready = { timeout: 60000 }
  async function exchange(stage: string, fuel: number) {
    await expect.poll(() => current!.evaluate((el) => el.isConnected), ready).toBe(false)
    await expect(canvas).toBeFocused(ready)
    current = await canvas.elementHandle()
    await expect(page.locator('.mass')).toHaveText(fuel + ' kg')
    await expect(page.locator('.flight-sound')).toHaveCount(1)
    expect(await bar!.evaluate((el) => el.isConnected)).toBe(true)
    await expect(sound).toHaveAttribute('data-phase', 'enabled')
    await expect(sound.getByRole('status')).toHaveText('Sound enabled')
    await signal(page, stage, true)
    expect(await states(page)).toEqual(['running'])
  }
  await open()
  await choose('New flight')
  await menu.getByRole('textbox', { name: 'Seed', exact: true }).fill('0')
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await menu.locator('.launch[data-mode=sandbox]').tap()
  await choose('Start flight')
  await exchange('New', 18000)
  await choose('Select target')
  await choose('Moon')
  await open()
  const opening = await autosaved(page, 'sandbox')
  expect(opening).toMatchObject({ system: 'sun', target: 'moon', fuel: 18000 })
  await choose('Return to flight')
  await choose('Open map')
  await page.getByRole('button', { name: /^Galaxy/ }).tap()
  await choose('Browse stars')
  await choose('Binary stars')
  await expect(page.locator('.identity small')).toHaveText('gen/1/0,10,0/1 · Binary · Unvisited', {
    timeout: 20000,
  })
  await choose('Review jump')
  await choose('Cancel')
  expect(await current!.evaluate((el) => el.isConnected)).toBe(true)
  await signal(page, 'cancelled quote in atlas', false)
  await choose('Review jump')
  await choose('Confirm jump')
  await exchange('Jump', 17833)
  await page.screenshot({ path: info.outputPath('jump.png') })
  await open()
  await choose('Service')
  await choose('Refuel')
  await choose('Confirm service')
  await exchange('Service', 18000)
  await open()
  const serviced = await autosaved(page, 'sandbox')
  expect(serviced).toMatchObject({ system: 'gen/1/0,10,0/1', fuel: 18000 })
  expect(serviced.revision).toBeGreaterThan(opening.revision!)
  await choose('Load Sandbox')
  await choose('Load flight')
  await exchange('Load', 18000)
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (performance.getEntriesByName('sky-submitted').at(-1) as PerformanceMark)?.detail.system,
      ),
    )
    .toBe(serviced.system)
  await choose('Mute')
  await expect.poll(() => states(page)).toEqual(['closed'])
})

test('Earth Return releases the orbit device and asks again even after a live transfer', async ({
  page,
}, info) => {
  test.setTimeout(360000)
  await flight(page)
  await button(page, 'Enable sound').tap()
  await signal(page, 'before Earth Return', true)
  const panel = await openReturn(page, true)
  await panel.getByRole('button', { name: 'Prepare return' }).tap()
  await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60000 })
  await signal(page, 'transfer paused', false)
  await panel.getByRole('button', { name: 'Transfer', exact: true }).tap()
  await expect(page.locator('main[data-stage=ready]')).toBeVisible({ timeout: 240000 })
  await expect(page.locator('#space, .flight-sound')).toHaveCount(0)
  await expect.poll(() => states(page)).toEqual(['closed'])
  await button(page, 'Sound').tap()
  await expect(page.locator('#return-sound [role=status]')).toHaveText('Sound off')
  await page.screenshot({ path: info.outputPath('return-off.png') })
  expect(await states(page)).toEqual(['closed'])
  await button(page, 'Enable sound').tap()
  await expect(button(page, 'Mute')).toBeVisible()
  expect(await states(page)).toEqual(['closed', 'running'])
  await button(page, 'Mute').tap()
  await expect.poll(() => states(page)).toEqual(['closed', 'closed'])
})

test('the sound, graphics and device harnesses have no ordinary flight owner', async ({ page }) => {
  for (const [path, ready] of [
    ['/?sound=check', '.owner-check'],
    ['/?graphics', '#status:text("Empty scene")'],
    ['/?selftest', 'body[data-flight=lab]'],
  ] as const) {
    await page.goto(path)
    await expect(page.locator(ready)).toBeVisible({ timeout: 60000 })
    await expect(page.locator('.flight-sound')).toHaveCount(0)
    expect(await states(page)).toEqual([])
  }
})
