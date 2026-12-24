import { targets } from '../../src/observatory/contracts'
import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('Flights owns cancellation, optical failure, retarget and manual pause', async ({
  page,
}, info) => {
  const errors: string[] = []
  const steps: unknown[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const timeout = 60000
  const phone = info.project.name === 'phone'
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = (name: string) => (phone ? button(name).tap() : button(name).click())
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const canvas = deck.locator('canvas')
  const space = page.locator('#space')
  const speed = page.locator('.factor')
  async function open() {
    await choose('Flights')
    await choose('Observatory')
    await expect(deck).toHaveAttribute('data-target', 'hole')
    await expect(speed).toHaveText('Paused')
  }
  async function ready(key: string) {
    await expect(deck).toHaveAttribute('data-target', key)
    await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout })
    await expect(canvas).toBeVisible()
  }
  async function capture(stage: string) {
    const view = await page.evaluate(() => {
      const display = document.querySelector<HTMLCanvasElement>('dialog[open] canvas')
      const mark = performance.getEntriesByName('scene-budget').at(-1) as PerformanceMark
      return {
        build: document.documentElement.dataset.build,
        preset: mark?.detail.views.at(-1)?.preset,
        flight: document.querySelector<HTMLElement>('#space')!.dataset.backend,
        viewport: [innerWidth, innerHeight, devicePixelRatio],
        optical: display?.dataset.backend,
        buffer: display && [display.width, display.height],
        caption: document.querySelector('.observatory .caption')?.textContent,
        clock: document.querySelector('.factor')?.textContent,
      }
    })
    steps.push({ stage, ...view })
    await page.screenshot({ path: info.outputPath(stage + '.png') })
  }
  try {
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout })
    await choose('Fly silent')
    await expect(space).toBeFocused()
    const original = await space.elementHandle()
    await capture('01-flight')
    if (info.project.name === 'desktop') {
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const module = /\/assets\/observatory-[\w-]+\.js$/
      await page.route(
        module,
        async (route) => {
          await gate
          await route.continue()
        },
        { times: 1 },
      )
      try {
        await choose('Flights')
        await Promise.all([page.waitForRequest(module), choose('Observatory')])
        await expect(page.getByRole('dialog', { name: 'Opening Observatory' })).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(space).toBeFocused()
        await expect(speed).toHaveText('1×')
      } finally {
        release()
      }
    }
    let calls = 0
    await page.route('**/v1.r32f', async (route) => {
      calls++
      if (calls === 1) return route.fulfill({ status: 503 })
      return route.continue()
    })
    await open()
    await expect(deck).toHaveAttribute('data-phase', 'error', { timeout })
    await expect(deck).toContainText('Black hole optics unavailable')
    await capture('02-rejected')
    await choose('Try again')
    await ready('hole')
    await choose('Pause motion')
    await capture('03-ready')
    await page.keyboard.press('g')
    await page.keyboard.press('m')
    await expect(speed).toHaveText('Paused')
    await choose('Zoom in')
    await choose('Dark sky')
    await expect(button('Dark sky')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(deck).toHaveCount(0)
    await expect(speed).toHaveText('1×')
    await expect(space).toBeFocused()
    await choose('Pause')
    await open()
    await page.keyboard.press('Escape')
    await expect(deck).toHaveCount(0)
    await expect(speed).toHaveText('Paused')
    await open()
    await ready('hole')
    await choose('Rogue planet')
    await ready('rogue')
    await expect(button('Pause motion')).toHaveCount(0)
    await capture('04-rogue')
    await choose('Black hole')
    await choose('Ringed world')
    await ready('ring')
    if (phone) {
      for (const { key, name } of targets) {
        await choose(name)
        await ready(key)
        await capture('tour-' + key)
      }
    }
    await choose('Close observatory')
    await expect(space).toBeFocused()
    await expect(speed).toHaveText('Paused')
    expect(await original.evaluate((node) => node === document.querySelector('#space'))).toBe(true)
    await capture('05-restored')
    await choose('Resume')
    await expect(speed).toHaveText('1×')
    expect(errors).toEqual([])
  } finally {
    await writeFile(info.outputPath('journey.json'), JSON.stringify({ steps, errors }, null, 2))
  }
})

test('the optical context can be lost and replaced without unpausing the flight', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Chromium WebGL2 loss extension')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const choose = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const timeout = 60000
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout })
  await choose('Fly silent')
  await page.keyboard.press(',')
  await page.getByText('Reduce motion', { exact: true }).click()
  await choose('Done')
  await choose('Flights')
  await choose('Observatory')
  await choose('Sun')
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout })
  await expect(page.getByRole('button', { name: 'Play motion' })).toBeVisible()
  const original = await deck.locator('canvas').elementHandle()
  await original.evaluate((node: HTMLCanvasElement) => {
    const extension = node.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (!extension) throw new Error('WebGL2 loss unavailable')
    extension.loseContext()
  })
  await expect(deck).toHaveAttribute('data-phase', 'error')
  await expect(deck).toContainText('Graphics interrupted')
  await page.screenshot({ path: info.outputPath('context-lost.png') })
  await choose('Try again')
  await expect(deck).toHaveAttribute('data-target', 'sun')
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout })
  expect(await original.evaluate((node) => node.isConnected)).toBe(false)
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.setViewportSize({ width: 800, height: 600 })
  await expect(deck.locator('canvas')).toHaveAttribute('width', '800')
  await page.screenshot({ path: info.outputPath('context-restored.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('1×')
  expect(errors).toEqual([])
})
