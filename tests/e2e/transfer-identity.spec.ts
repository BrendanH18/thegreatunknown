import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import type { CloudHistory } from '../../src/core/cloudProtocol'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { testPilot } from './testPilot'
import { touchViewport } from './touch'

test.use(touchViewport(390, 844))

const ready = { timeout: 60_000 }
const transfer = 'Transfer browser flights'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const opened = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)

async function survey(page: Page, origin: string, seed: number, restart = false) {
  await page.goto(origin + '/play?mode=unknown&galaxy=' + seed)
  if (restart) {
    await button(page, 'Start over…').tap()
    await button(page, 'Start flight').tap()
  }
  await opened(page)
  await page.getByRole('button', { name: /^Scan/ }).tap()
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled(ready)
  await button(page, 'Flights').tap()
  await button(page, 'New & saved flights').tap()
  await expect(page.locator('.flight-menu .autosave')).toContainText(
    'Autosaved on this device',
    ready,
  )
}

async function capture(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name: transfer })
  const section = dialog.locator('section')
  expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(button(page, 'Cancel')).toBeInViewport({ ratio: 1 })
  await expect(dialog.locator('footer button').last()).toBeInViewport({ ratio: 1 })
  const dir = process.env.TGU_CLOUD_EVIDENCE
  if (dir)
    await page.screenshot({ path: dir + '/' + test.info().project.name + '-' + name + '.png' })
}

test('signup and account transfer distinguish distant flights and the earlier guest backup', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const pilot = await testPilot()
  const minute = Math.floor(Date.now() / 60_000) * 60_000 - 60_000
  const slot = page.locator('#transfer-unknown')
  const review = async (path: string) => {
    await page.goto(pilot.origin + path)
    await button(page, transfer).tap()
    await expect(slot).toBeVisible(ready)
  }
  const writes: string[] = []
  try {
    await lowDetail(page)
    await page.clock.setFixedTime(minute + 7000)
    await survey(page, pilot.origin, 7)
    const guest = await flightStorage(page, 'unknown')
    await page.clock.setFixedTime(minute + 42000)
    await pilot.signIn(page)
    await opened(page)
    await survey(page, pilot.origin, 42)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const device = await flightStorage(page, 'unknown', true)
    const cloud = await pilot.saved('unknown', device!.slot.digest)
    page.on('request', (request) => {
      if (request.method() === 'PUT') writes.push(request.url())
    })

    await review('/account?welcome=1')
    await expect(slot.locator('p')).toHaveText([
      /^Incoming · World 1 orbit .*1 world surveyed .*:07 · Seed 7$/,
      /^Device · World 1 orbit .*1 world surveyed .*:42 · Seed 42$/,
      /^Cloud · World 1 orbit .*1 world surveyed .*:42 · Seed 42$/,
      /Matching previews can hide differences in progress\./,
    ])
    await capture(page, 'signup')
    await button(page, 'Cancel').tap()
    expect(await flightStorage(page, 'unknown')).toEqual(guest)
    expect(await flightStorage(page, 'unknown', true)).toEqual(device)

    // Starting over moves seed 7 to the guest backup. Model full cloud history
    // with the new guest slot already uploaded behind the pilot's current save.
    await page.goto(pilot.origin + '/account')
    await button(page, 'Switch to guest').last().tap()
    await opened(page)
    await survey(page, pilot.origin, 42, true)
    const current = await flightStorage(page, 'unknown')
    expect(current?.backup).toBe(guest!.slot.digest)
    await page.route(pilot.origin + '/api/saves', async (route) => {
      const history: CloudHistory = await (await route.fetch()).json()
      const head = history.unknown[0]!
      history.unknown = [
        head,
        { ...head, id: randomUUID(), digest: current!.slot.digest! },
        { ...head, id: randomUUID(), digest: 'a'.repeat(64) },
      ]
      await route.fulfill({ json: history })
    })
    await page.setViewportSize({ width: 320, height: 568 })
    await review('/account')
    await expect(slot).toContainText('Adds to earlier versions only')
    await expect(slot).toContainText(/Incoming · World 1 orbit .*:07 · Seed 7/)
    await expect(slot).toContainText(/Cloud · World 1 orbit .*:42 · Seed 42/)
    await expect(slot).not.toContainText('Device ·')
    await expect(slot).not.toContainText('Matching previews')
    await capture(page, 'earlier')
    await button(page, 'Cancel').tap()
    expect(await flightStorage(page, 'unknown')).toEqual(current)
    expect(await flightStorage(page, 'unknown', true)).toEqual(device)
    expect(await pilot.saved('unknown')).toEqual(cloud)
    expect(writes).toEqual([])
  } finally {
    await pilot.close()
  }
})
