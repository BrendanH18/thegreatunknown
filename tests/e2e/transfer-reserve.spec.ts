import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { engineExhaust } from '../../src/ship/burn'
import { highOrbit } from '../autopilot/stormwatch'
import type * as Fixture from '../autopilot/transferDialog'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'
import { touchViewport } from './touch'

async function open(page: Page, departure: Fixture.Departure, flying = false) {
  await page.route('**/transfer-reserve', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="background:#070b11">',
    }),
  )
  await page.goto('http://127.0.0.1:5173/transfer-reserve')
  const host = await page.evaluateHandle(
    async ({ departure, flying }) => {
      const path = '/tests/autopilot/transferDialog.ts'
      const { mount }: typeof Fixture = await import(path)
      return mount(departure, flying)
    },
    { departure, flying },
  )
  const choose = (name: string) => page.getByRole('radio', { name, exact: true })
  const engage = page.getByRole('button', {
    name: flying ? 'Engage instead' : 'Engage',
    exact: true,
  })
  const risk = page.getByRole('checkbox', { name: /stranded/ })
  const warning = page.locator('.jumpReserve')
  const remaining = page.locator('#route-fuel')
  const actions = () => host.evaluate((host) => host.engagements)
  if (flying) await choose('Fly to…').click()
  await choose(
    typeof departure === 'string' && departure.endsWith('return') ? 'Earth' : 'Mars',
  ).click()
  return { host, choose, engage, risk, warning, remaining, actions }
}

async function capture(page: Page, name: string) {
  if (process.env.TGU_TRANSFER_PROOF)
    await page.screenshot({
      path: 'artifacts/transfer/' + test.info().project.name + '-' + name + '.png',
    })
}

test('a short laptop window keeps the flight legs visible when replacing a running transfer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 657 })
  const { engage, risk, warning, remaining, actions } = await open(page, 14_000, true)
  const plan = page.getByRole('complementary', { name: 'Flight plan' })
  const title = plan.getByRole('heading', { name: 'Fly to Mars', exact: true })
  const table = plan.locator('table')
  await expect(engage).toHaveText('Engage instead')
  await expect(table.locator('tbody tr')).toHaveCount(4)
  for (const [width, height] of [
    [1366, 657],
    [1024, 641],
    [1280, 720],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height })
    await plan.evaluate((panel) => {
      panel.scrollTop = 0
    })
    for (const part of [title, table]) await expect(part).toBeInViewport({ ratio: 1 })
    // The right column owns the scroll. Hidden rows cannot require a
    // second scroll inside the table to explain the total.
    expect(
      await plan.locator('.quote').evaluate((quote) => quote.scrollHeight - quote.clientHeight),
    ).toBeLessThanOrEqual(1)
    if (
      await engage.evaluate(
        (b) =>
          b.getBoundingClientRect().bottom > b.closest('aside')!.getBoundingClientRect().bottom + 1,
      )
    ) {
      await expect(plan).toHaveClass(/moreBelow/)
      await expect(plan.getByText('More ↓')).toBeVisible()
    } else {
      await expect(plan).not.toHaveClass(/moreBelow/)
    }
    await capture(page, 'in-flight-' + width + '-' + height)
    await plan.evaluate((panel) => {
      panel.scrollTop = panel.scrollHeight
    })
    for (const part of [remaining, warning, risk, engage])
      await expect(part).toBeInViewport({ ratio: 1 })
    await expect(plan).not.toHaveClass(/moreBelow/)
    await expect(engage).toBeDisabled()
  }
  expect(await actions()).toEqual([])
})

test('the same tank can justify a fuel stop for Mars but not Jupiter', async ({ page }) => {
  const { choose, engage } = await open(page, 11_000)
  const verdict = page.locator('.verdict')
  await expect(verdict).toContainText(/Needs .*m\/s.*Meridian.*Review the route again/)
  await expect(engage).toBeDisabled()
  await capture(page, 'mars-refuel')
  await choose('Jupiter').click()
  await expect(verdict).toContainText(/Needs .*m\/s.*after margins.*full tank falls short/)
  await expect(verdict).not.toContainText(/Meridian|fuel/)
  await expect(engage).toBeDisabled()
  await capture(page, 'jupiter-refused')
})

test('a stranded pilot gets directions to Aster Vale on a refused Earth quote', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { engage, risk } = await open(page, 'mars return')
  const verdict = page.locator('.verdict')
  await expect(verdict).toContainText(/Needs .*m\/s.*Aster Vale.*Flights → Space stations/)
  await expect(verdict).toBeInViewport({ ratio: 1 })
  await expect(risk).toBeHidden()
  await expect(engage).toBeDisabled()
  await capture(page, 'mars-return')
})

test('a refused Mars transfer from Jupiter identifies where the two paid jumps lead', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await lowDetail(page)
  await page.setViewportSize({ width: 320, height: 568 })
  // G16 earned this high orbit, the engine upgrades and Jump drive 1.
  const file = 'tasks/ops/gameplay-repair/G16/evidence/high-orbit.json'
  await resume(page, JSON.parse(readFileSync(file, 'utf8')) as FlightRecord)
  await page.keyboard.press('y')
  const computer = page.getByRole('dialog', { name: 'Autopilot' })
  await computer.getByRole('radio', { name: 'Mars', exact: true }).click()
  const verdict = computer.locator('.verdict')
  await expect(verdict).toContainText(
    /Needs .*after margins.*Earth instead.*Galaxy.*Sol.*500 kg each way/,
    { timeout: 30_000 },
  )
  await expect(verdict).toBeInViewport({ ratio: 1 })
  await expect(computer.locator('.engage')).toBeDisabled()
  await capture(page, 'jupiter-mars')
})

test('a reopened Mars capture keeps the quoted jump and points to fuel after capture', async ({
  page,
}) => {
  const { engage, risk, warning, remaining } = await open(page, 'mars approach')
  await expect(remaining).toContainText(/500(\.\d+)? kg/)
  await expect(warning).toContainText(/one jump only.*After capture.*Aster Vale/)
  await expect(warning).not.toContainText('Before leaving')
  await expect(risk).toBeHidden()
  await expect(engage).toBeEnabled()
  await capture(page, 'mars-approach')
})

test('a stock return offers a lunar fuel stop without requiring confirmation', async ({ page }) => {
  const { engage, risk, warning, remaining } = await open(page, 'lunar return')
  await expect(page.locator('.orbitNow')).toContainText('Moon orbit')
  await expect(remaining).toContainText('1,100 kg')
  await expect(warning).toContainText(/refuel at Far Lantern.*Flights → Space stations/)
  await expect(risk).toBeHidden()
  await expect(engage).toBeEnabled()
  await capture(page, 'lunar-return')
})

test('a first drive could make one jump but the pilot needs fuel for the return', async ({
  page,
}) => {
  const { choose, engage, risk, warning, remaining, actions } = await open(page, 15_500)
  await expect(remaining).toContainText('500 kg')
  await expect(warning).toContainText(/one jump only.*basic drive.*500 kg.*Meridian/)
  await expect(risk).toBeHidden()
  await expect(engage).toBeEnabled()
  await expect(page.locator('.quote table')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Flight legs' })).toBeHidden()
  await capture(page, 'one-jump')
  await choose('Mars').press('Enter')
  expect(await actions()).toEqual([
    { type: 'engage', request: { program: 'transfer', targetId: 'mars' }, target: 'mars' },
  ])
})

test.describe('low fuel before buying a drive', () => {
  test.use(touchViewport(390, 844))

  test('a stock pilot in high Jupiter orbit can read the two-fare check in Flights', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await lowDetail(page)
    // Synthetic v3 save. Keep G16's departure and primary changes, without
    // the later upgrades, mission history or survey earnings.
    const { snapshot, prefix, events } = highOrbit(0).voyage
    const { ship } = snapshot
    const journal = {
      ...snapshot.journal,
      discoveries: [],
      sampled: [],
      data: 0,
      resources: 0,
      upgrades: { engine: 0, scanner: 0, shield: 0, jump: 0 },
      visited: ['earth', 'mars', 'jupiter'],
    }
    const deltaV = engineExhaust(0) * Math.log1p(ship.fuel / ship.dryMass)
    await resume(page, {
      version: 3,
      temperatureK: 300,
      shieldKg: 24,
      voyage: {
        version: 2,
        prefix,
        events: events
          .filter((e) => e.kind === 'primary' && e.systemId === 'sun')
          .map((e, i) => ({ ...e, sequence: i + 1 })),
        snapshot: { ...snapshot, targetId: 'earth', ship: { ...ship, deltaV }, journal },
      },
    })
    await expect(page.locator('.objectiveText')).toContainText('Fly to… → Callisto')
    for (const name of ['Flights', 'New & saved flights', 'Survey guide'])
      await page.getByRole('button', { name, exact: true }).tap()
    const advice = page.locator('[data-guide="reason"]')
    await expect(advice).toContainText(/Callisto.*two fares.*500 kg each.*Scan and collect dust/)
    await expect(advice).toBeInViewport({ ratio: 0.99 })
    await capture(page, 'jupiter-survey')
  })

  test('points out additional programs until the end of the list on a short phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const { choose, engage } = await open(page, 14_000)
    const list = page.getByRole('region', { name: 'Programs' })
    const hint = page.locator('header .programHint')
    await expect(choose('Mars')).toBeInViewport({ ratio: 1 })
    await expect(hint).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Return to flight' })).toBeInViewport({
      ratio: 1,
    })
    await engage.scrollIntoViewIfNeeded()
    await expect(hint).toBeVisible()
    await capture(page, 'more-programs')
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(hint).toBeHidden()
    await list.getByText('How it flies').tap()
    await expect(hint).toBeVisible()
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await expect(hint).toBeHidden()
    await expect(choose('Mars')).toBeChecked()
    await expect(engage).toBeDisabled()
  })

  test('keeps the Venus reserve, price and jump advice together on a small screen', async ({
    page,
  }) => {
    const { choose, risk, engage, remaining, warning } = await open(page, 18_000)
    await choose('Venus').tap()
    await expect(remaining).toContainText('1,100 kg')
    await expect(warning).toContainText(/No station at Venus.*two jumps.*500 kg each/)
    await expect(engage).toBeEnabled()
    await expect(risk).toBeHidden()
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      await engage.scrollIntoViewIfNeeded()
      for (const part of [remaining, warning, engage])
        await expect(part).toBeInViewport({ ratio: 1 })
      await capture(page, 'venus-' + width)
    }
    await choose('Mars').tap()
    await expect(warning).toBeEmpty()
  })

  test('the complete route and the fuel decision remain reachable after rotation', async ({
    page,
  }) => {
    const { choose, risk, engage, remaining, warning, actions } = await open(page, 14_000)
    const legs = page.getByRole('button', { name: 'Flight legs' })
    const plan = page.getByRole('complementary', { name: 'Flight plan' })
    const table = page.locator('.quote table')
    const mars = choose('Mars')
    const heading = page.getByRole('heading', { name: 'Fly to Mars' })
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [568, 320],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const part of [mars, heading, legs, page.locator('.verdict')])
        await expect(part).toBeInViewport({ ratio: 1 })
      await expect(legs).toHaveAttribute('aria-expanded', 'false')
      await expect(table).toBeHidden()
      expect((await legs.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await legs.tap()
      await expect(legs).toHaveAttribute('aria-expanded', 'true')
      await expect(table.locator('tbody tr td:first-child')).toHaveText([
        'Leave Earth',
        'Capture at Mars',
        'Corrections',
        'Steering reserve',
      ])
      for (const part of [mars, heading, table]) await expect(part).toBeInViewport({ ratio: 1 })
      if (height < 600) await expect(plan).toHaveClass(/moreBelow/)
      await capture(page, 'legs-' + width)
      await engage.scrollIntoViewIfNeeded()
      for (const part of [remaining, warning, page.locator('.risk'), engage])
        await expect(part).toBeInViewport({ ratio: 1 })
      await expect(engage).toBeDisabled()
      await expect(plan).not.toHaveClass(/moreBelow/)
      await expect(risk).not.toBeChecked()
      await capture(page, 'decision-' + width)
      await legs.press('Enter')
      await expect(table).toBeHidden()
    }
    expect(await actions()).toEqual([])
  })

  test('only explicit acceptance of the displayed transfer enables engagement', async ({
    page,
  }) => {
    const { host, choose, engage, risk, warning, remaining, actions } = await open(page, 14_000)
    await expect(remaining).toContainText('0 kg')
    await expect(risk).toHaveAccessibleDescription(
      /0 kg.*stranded.*500 kg.*Meridian.*Flights → Space stations/,
    )
    await expect(engage).toBeDisabled()
    await capture(page, 'risk')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const part of [remaining, warning, risk, engage])
      await expect(part).toBeInViewport({ ratio: 1 })
    await capture(page, 'short')
    await choose('Mars').press('Enter')
    await risk.press('Enter')
    await expect(risk).not.toBeChecked()
    await risk.tap()
    await expect(engage).toBeEnabled()
    await risk.press('Enter')
    await choose('Mars').press('Enter')
    expect(await actions()).toEqual([])
    await choose('Jupiter').tap()
    await expect(remaining).toBeHidden()
    await expect(warning).toBeEmpty()
    await choose('Mars').tap()
    await expect(risk).not.toBeChecked()
    await expect(engage).toBeDisabled()
    await risk.press('Space')
    await expect(engage).toBeEnabled()
    await host.evaluate((host) => host.revise({ fuelAfter: 0.001 }))
    await engage.tap()
    expect(await actions()).toEqual([])
    await expect(risk).not.toBeChecked()
    await expect(engage).toBeDisabled()
    await risk.tap()
    await host.evaluate((host) => host.revise({ fuelAfter: NaN }))
    await engage.tap()
    await expect(engage).toBeDisabled()
    await expect(warning).toContainText('Fuel estimate unavailable')
    await expect(remaining).toBeHidden()
    await choose('Jupiter').tap()
    await choose('Mars').tap()
    await risk.tap()
    await engage.tap()
    expect(await actions()).toHaveLength(1)
  })
})
