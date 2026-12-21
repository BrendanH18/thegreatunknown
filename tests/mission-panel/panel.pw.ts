import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import type {
  MissionBoard,
  MissionBrief,
  MissionCommand,
  MissionPanel,
} from '../../src/core/contracts'
import type * as Panel from '../../src/ui/missionPanel'

declare global {
  interface Window {
    Office: typeof Panel
    office: MissionPanel
    board: MissionBoard
    orders: MissionCommand[]
  }
}

const survey: MissionBrief = {
  kind: 'survey',
  bodyId: 'earth',
  systemId: 'sun',
  title: 'First light',
  destination: 'Earth',
  system: 'Sol',
  description:
    'Start a record of this world. Pair its first scan with a sample of the dust in orbit.',
  reward: 2,
  completed: 0,
  steps: [
    {
      label: 'Make the first scan',
      hint: 'Select this world in Target, then Scan. Stay in range without pausing until the scan finishes.',
    },
    { label: 'Collect orbital dust', hint: 'Fly within 500 km of Earth and collect dust.' },
  ],
}
const baseline: MissionBrief = {
  ...survey,
  kind: 'baseline',
  title: 'Two bearings',
  reward: 3,
  completed: 1,
  description:
    'How does the star’s height above the horizon change as you travel around this world?',
  steps: [
    {
      label: 'Take a first reading',
      hint: '',
      detail: '412.0 km up · 7660.0 m/s · Star 36.0° above the horizon',
    },
    {
      label: 'Scan again at least 45° around the world',
      hint: 'Coast with the engine off. Increase time warp to move along your orbit. Decrease to 1× before you Scan again. Turning the ship won’t count.',
      detail: '32.8° of 45°',
    },
  ],
}
const offers: MissionBrief[] = [
  survey,
  {
    ...survey,
    kind: 'shakedown',
    title: 'Sea trials',
    steps: [
      { label: 'Dock at Meridian', hint: '' },
      { label: 'Depart with an instrument', hint: '' },
    ],
  },
  {
    ...survey,
    kind: 'field',
    title: 'Ground truth',
    reward: 4,
    steps: [
      { label: 'Collect a new field sample', hint: '' },
      { label: 'Sample a different site', hint: '' },
      { label: 'Return to a bound orbit', hint: '' },
    ],
  },
]
const initial: MissionBoard = {
  merit: 0,
  active: null,
  offers,
  reports: [],
  returns: [],
  notice: '',
  searching: false,
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const present = (page: Page, update: Partial<MissionBoard> = {}) =>
  page.evaluate((update) => {
    window.board = { ...window.board, ...update }
    window.office.update(window.board)
  }, update)
const orders = (page: Page) => page.evaluate(() => window.orders)
async function capture(page: Page, name: string) {
  if (process.env.OFFICE_CAPTURE)
    await page.screenshot({
      path: 'artifacts/expansion/missions/office/' + test.info().project.name + '-' + name + '.png',
    })
}
async function fit(page: Page) {
  const problems = await page.locator('dialog,dialog *:not(svg *)').evaluateAll((nodes) =>
    nodes
      .filter((node) => {
        const rect = node.getBoundingClientRect()
        if (!(node instanceof HTMLElement) || rect.width === 0) return false
        if (node.matches('button,input') && (rect.height < 44 || rect.width < 44)) return true
        return (
          node.clientWidth > 0 &&
          !(node instanceof HTMLInputElement) &&
          node.scrollWidth > node.clientWidth + 1
        )
      })
      .map((node) => node.tagName + '.' + node.className),
  )
  expect(problems).toEqual([])
}
let script: string
let earth: string
test.beforeAll(async () => {
  const bundle = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'src/ui/missionPanel.ts', name: 'Office', formats: ['iife'] },
    },
  })
  const result = Array.isArray(bundle) ? bundle[0]! : bundle
  if (!('output' in result)) throw Error('Expected in-memory bundle')
  script = result.output[0].code
  earth = (await readFile('public/home-earth.jpg')).toString('base64')
})
test.beforeEach(async ({ page }) => {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:0;background:#050810 url(data:image/jpeg;base64,${earth}) center/cover;height:100dvh}
    main{position:absolute;inset:0;pointer-events:none}#open{position:absolute;left:50%;top:50%}</style>
    <button id="open">Flights</button><main></main>`)
  await page.addScriptTag({ content: script })
  await page.evaluate((board) => {
    document.getElementById('open')!.focus()
    window.orders = []
    window.board = board
    window.office = window.Office.createMissionPanel(document.querySelector('main')!, (command) => {
      window.orders.push(command)
      if (command.type === 'close') window.office.dispose()
    })
  }, initial)
})

test('keyboard selection, acknowledgement, filing and review', async ({ page }) => {
  await expect(page.locator('main')).toBeEmpty()
  await present(page, { searching: true })
  const modal = page.getByRole('dialog', { name: 'Missions' })
  await expect(modal).toHaveCount(1)
  await expect(button(page, 'Back to flight')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Accept mission')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Back to flight')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Board')).toBeFocused()
  await button(page, 'Ground truth').focus()
  await present(page, { searching: false, offers: [offers[0]!, offers[2]!, offers[1]!] })
  await expect(button(page, 'Ground truth')).toBeFocused()
  await button(page, 'Board').focus()
  await present(page, { offers })
  await fit(page)
  await capture(page, 'board')
  await button(page, 'First light').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Accept mission')).toBeFocused()
  await present(page, { notice: 'Destinations updated.' })
  await expect(button(page, 'Accept mission')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await orders(page)).toEqual([
    { type: 'accept', order: { kind: 'survey', bodyId: 'earth', systemId: 'sun' } },
  ])
  await present(page, { active: survey, offers: offers.slice(1), notice: 'First light accepted.' })
  await expect(button(page, 'Active')).toBeFocused()
  await button(page, 'Board').click()
  await expect(button(page, 'Accept mission')).toHaveCount(0)
  await button(page, 'View active mission').click()
  await expect(button(page, 'File report')).toHaveCount(0)
  const complete = {
    ...survey,
    completed: 2,
    result: 'Collected orbital dust 20 s after the first scan.',
    steps: survey.steps.map((step, i) => ({
      ...step,
      detail: 'Earth · ' + (i ? 26 : 6) + ' s after acceptance',
    })),
  }
  await present(page, { active: complete, notice: '' })
  await expect(button(page, 'Abandon mission')).toHaveCount(0)
  await button(page, 'File report').click()
  await expect(button(page, 'File report')).toBeDisabled()
  await present(page, {
    active: null,
    reports: [{ ...complete, filed: -1 }],
    merit: 2,
    notice: 'First light filed.',
  })
  await expect(button(page, 'Reports')).toHaveAttribute('aria-pressed', 'true')
  await expect(modal).toContainText('2000-01-01 11:59:59 TDB')
  await expect(modal).toContainText(complete.result)
  await expect(button(page, 'File report')).toHaveCount(0)
  await capture(page, 'report')
  await button(page, 'Rank').click()
  await expect(modal).toContainText('3 merit to Navigator')
  await fit(page)
  await capture(page, 'rank')
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Reports').tap()
  await page.getByRole('button', { name: /First light/ }).tap()
  await expect(page.locator('article')).toContainText('26 s after acceptance')
  await fit(page)
  await capture(page, 'phone-report')
  await page.keyboard.press('Escape')
  await expect(page.locator('main')).toBeEmpty()
  await expect(button(page, 'Flights')).toBeFocused()
  await present(page)
  await expect(modal).toHaveCount(0)
  expect((await orders(page)).map((c) => c.type)).toEqual(['accept', 'file', 'close'])
})

test('mobile active step, safe abandonment and recovery', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await present(page, { active: baseline, merit: 5 })
  await expect(page.locator('article')).toContainText('32.8° of 45°')
  await fit(page)
  await capture(page, 'phone-active')
  await button(page, 'Abandon mission').tap()
  await expect(button(page, 'Keep mission')).toBeFocused()
  await present(page, {
    active: { ...baseline, route: { label: 'Target Earth', bodyId: 'earth', systemId: 'sun' } },
  })
  await expect(button(page, 'Keep mission')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Abandon mission')).toBeFocused()
  await button(page, 'Abandon mission').tap()
  await button(page, 'Keep mission').tap()
  expect(await orders(page)).toEqual([])
  await button(page, 'Abandon mission').tap()
  await button(page, 'Confirm abandonment').tap()
  expect(await orders(page)).toEqual([{ type: 'cancel' }])
  await present(page, { active: null, notice: 'Mission abandoned.' })
  await fit(page)
  await capture(page, 'phone-board')
  await button(page, 'First light').tap()
  await fit(page)
  await capture(page, 'phone-brief')
  await page.getByRole('button', { name: /Back to list/ }).tap()
  await expect(button(page, 'First light')).toBeFocused()
  await button(page, 'Back to flight').tap()
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('bounded return search preserves the selected world on route refresh', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await present(page, { offers: [], searching: true })
  await button(page, 'Returns').tap()
  await expect(page.locator('aside')).toContainText('Looking up')
  await page.evaluate(() => {
    const returns = Array.from({ length: 65536 }, (_, i): MissionBrief => ({
      kind: 'return',
      title: 'Return signal',
      bodyId: 'star/' + i + '/p1',
      systemId: 'star/' + i,
      system: 'Twin suns',
      destination: i < 2 ? 'New Earth' : 'World ' + i,
      ...(i < 2 && { catalogueName: 'World ' + (i + 1) }),
      description: 'Take a fresh reading.',
      completed: 0,
      reward: 3,
      steps: [{ label: 'Take a reading', hint: 'Scan in orbit at 1×.' }],
    }))
    window.board = { ...window.board, returns }
  })
  await present(page)
  await expect(page.locator('aside button')).toHaveCount(8)
  await fit(page)
  await capture(page, 'phone-returns')
  await button(page, 'Next page').tap()
  await expect(page.locator('footer')).toContainText('7–12 of 65536')
  await button(page, 'Previous page').tap()
  const search = page.getByRole('searchbox')
  await search.fill('star/65535/')
  await expect(page.locator('aside')).toContainText('World 65535')
  await expect(page.locator('aside')).not.toContainText('star/')
  await search.fill('World 2')
  await expect(page.getByRole('button', { name: /New Earth.*World 2/ })).toBeVisible()
  await search.fill('World 123')
  await search.fill('new earth')
  await expect(page.locator('aside button:visible')).toHaveCount(2)
  await page.getByRole('button', { name: /New Earth.*World 2/ }).tap()
  await expect(page.locator('article')).toContainText('Catalogue name · World 2')
  await expect(page.locator('article')).not.toContainText('star/')
  const route = { label: 'Show in atlas', bodyId: 'star/1/p1', systemId: 'star/1' }
  await page.evaluate((route) => {
    const returns = window.board.returns
    window.board = { ...window.board, returns: [{ ...returns[1]!, route }, returns[0]!] }
  }, route)
  await present(page, { searching: false })
  await button(page, route.label).tap()
  await present(page, { notice: 'Route available.' })
  await button(page, 'Accept mission').tap()
  expect(await orders(page)).toEqual([
    { type: 'route', bodyId: route.bodyId, systemId: route.systemId },
    { type: 'accept', order: { kind: 'return', bodyId: route.bodyId, systemId: route.systemId } },
  ])
})

test('long log, untrusted text, short screens and highest rank', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const alias = 'A'.repeat(48)
  const reports = Array.from({ length: 1024 }, (_, i) => ({
    ...baseline,
    bodyId: 'world-' + i,
    destination: alias,
    completed: 2,
    filed: 1e14,
    result: '<img src=x>',
  }))
  await present(page, { merit: 3072, reports, active: { ...baseline, destination: alias } })
  await fit(page)
  await button(page, 'Reports').tap()
  await page.getByRole('searchbox').fill('world-999')
  await page.getByRole('button', { name: /Two bearings/ }).tap()
  await fit(page)
  await expect(page.locator('article')).toContainText('s from J2000 TDB')
  await expect(page.locator('article')).toContainText('<img src=x>')
  await expect(page.locator('img')).toHaveCount(0)
  await button(page, 'Rank').tap()
  await expect(page.locator('article')).toContainText('Highest rank reached')
  await fit(page)
  await page.setViewportSize({ width: 844, height: 390 })
  await button(page, 'Active').tap()
  await fit(page)
  await button(page, 'Abandon mission').tap()
  await button(page, 'Keep mission').tap()
  await button(page, 'Back to flight').tap()
  expect(await orders(page)).toEqual([{ type: 'close' }])
})
