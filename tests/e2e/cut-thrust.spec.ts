import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { open } from './lowDetail'
import { resume } from './resumeGuest'
import { contacts, point } from './touch'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
const lunar = '/play?seed=1&body=moon&lat=15&lon=112'

/** One idle standard pad, and time that moves only when the test asks. */
async function prepare(page: Page) {
  await page.addInitScript(installClock)
  await page.addInitScript(() => {
    const pad = {
      id: 'simulated',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
}

async function pad(page: Page, index: number, value: number) {
  await page.evaluate(
    ([index, value]) =>
      Object.assign(navigator.getGamepads()[0]!.buttons[index!]!, { value, pressed: value! > 0.5 }),
    [index, value],
  )
}

const cutter = '.axes [value=cut]'
const jet = '.axes [value=thrust]'
const click = (page: Page, selector: string) =>
  page.locator(selector).evaluate((node: HTMLButtonElement) => node.click())
const mass = async (page: Page) =>
  Number((await page.locator('.mass').textContent())!.replace(/\D/g, ''))

for (const place of ['orbit', 'the Moon'] as const) {
  const moon = place === 'the Moon'
  const sources = moon
    ? ['Space', 'trigger', 'finger', 'Enter on Thrust', 'Rate', 'set throttle']
    : ['Space', 'trigger']
  for (const source of sources) {
    test(`above ${place}, every Cut stops ${source} until a new press`, async ({
      page,
      browserName,
    }) => {
      // Up to seven burns, on software graphics.
      test.setTimeout(300_000)
      await prepare(page)
      await open(page, moon ? lunar : undefined)
      await advance(page, 16)
      await page.locator('.controls').tap()
      await advance(page, 8)
      const gauge = page.locator('.thrust')
      const touch = browserName === 'chromium' ? await contacts(page) : undefined
      const first = await point(page.locator(jet), 1)
      const held = source !== 'Rate' && source !== 'set throttle'

      async function start() {
        if (source === 'Space') {
          await page.locator('#space').focus()
          await page.keyboard.down('Space')
        } else if (source === 'trigger') {
          await page.locator('#space').focus()
          await advance(page, 8)
          await pad(page, 7, 1)
        } else if (source === 'Enter on Thrust') {
          await page.locator(jet).focus()
          await page.keyboard.down('Enter')
        } else if (source === 'finger') {
          if (touch) await touch('touchStart', first)
          else {
            await page.mouse.move(first.x, first.y)
            await page.mouse.down()
          }
        } else {
          await click(page, '.ldRate')
          if (source === 'set throttle') {
            await advance(page, 8)
            await click(page, '.ldManual')
          }
        }
        // The Moon starts in Rate, which a press has to outlast.
        await advance(page, 8)
        await page.waitForTimeout(150)
        await advance(page, 8)
        if (held) await expect(gauge).toHaveText('100%')
        else await expect(gauge).not.toHaveText('0%')
      }
      async function stop() {
        if (source === 'Space') await page.keyboard.up('Space')
        else if (source === 'trigger') await pad(page, 7, 0)
        else if (source === 'Enter on Thrust') await page.keyboard.up('Enter')
        else if (source === 'finger') {
          if (touch) await touch('touchEnd', first)
          else await page.mouse.up()
        }
        await advance(page, 8)
      }
      /** Beside a finger on Thrust this is the second finger. */
      async function tap(selector: string) {
        const target = page.locator(selector)
        if (!touch || source !== 'finger') return target.tap()
        const second = await point(target, 2)
        await touch('touchStart', first, second)
        await touch('touchEnd', second)
      }
      const cuts: [string, () => Promise<unknown>][] = [
        ['a tap on Cut', () => tap(cutter)],
        ['a switch on Cut', () => click(page, cutter)],
        ['X', () => page.keyboard.press('x')],
        ['the pad', () => pad(page, 1, 1)],
      ]
      if (moon)
        cuts.push(
          ['a tap on the panel', () => tap('.ldCut')],
          ['a switch on the panel', () => click(page, '.ldCut')],
        )
      for (const [name, cut] of cuts) {
        await test.step(name, async () => {
          await start()
          await cut()
          await advance(page, 8)
          await expect(gauge, name).toHaveText('0%')
          await expect(page.locator('.axes .held'), name).toHaveCount(0)
          const left = await mass(page)
          expect(left).toBeGreaterThan(1000)
          // The source is still down.
          await page.waitForTimeout(150)
          await advance(page, 24)
          await expect(gauge, name).toHaveText('0%')
          expect(await mass(page), name).toBe(left)
          await pad(page, 1, 0)
          await stop()
        })
      }
      await start()
      await stop()
      if (held) await expect(gauge).toHaveText('0%')
    })
  }
}

test('letting go of one of two holds leaves the other firing', async ({ page }) => {
  test.setTimeout(120_000)
  await prepare(page)
  await open(page)
  await advance(page, 16)
  await page.locator('.controls').tap()
  const gauge = page.locator('.thrust')
  const thrust = page.locator(jet)
  const check = async (text: string) => {
    await advance(page, 16)
    await expect(gauge).toHaveText(text)
  }
  await page.locator('#space').focus()
  await page.keyboard.down('Space')
  await thrust.hover()
  await page.mouse.down()
  await page.waitForTimeout(150)
  await check('100%')
  await page.mouse.up()
  await check('100%')
  await pad(page, 7, 0.5)
  await advance(page, 8)
  await page.keyboard.up('Space')
  // An analog trigger keeps its own level.
  await check('47%')
  await page.mouse.down()
  await check('100%')
  await pad(page, 7, 0)
  await check('100%')
  await page.mouse.up()
  await check('0%')
})

test('the primary button ends a mouse hold while the other is still down', async ({ page }) => {
  await prepare(page)
  await open(page)
  await advance(page, 16)
  await page.locator('.controls').tap()
  const gauge = page.locator('.thrust')
  const { x, y } = await point(page.locator(jet), 1)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(150)
  await advance(page, 16)
  await expect(gauge).toHaveText('100%')
  await page.mouse.down({ button: 'right' })
  await advance(page, 8)
  await expect(gauge).toHaveText('100%')
  await page.mouse.up()
  await page.mouse.move(x + 3, y + 3)
  await advance(page, 16)
  await expect(gauge).toHaveText('0%')
  await expect(page.locator('.axes .held')).toHaveCount(0)
  const left = await mass(page)
  await advance(page, 60)
  expect(await mass(page)).toBe(left)
  await page.mouse.up({ button: 'right' })
})

test('the pad cuts beside a landing slider, where its other buttons stay off', async ({ page }) => {
  test.setTimeout(120_000)
  await prepare(page)
  await open(page, lunar)
  await advance(page, 16)
  const deck = page.locator('.landingDeck:visible')
  const status = deck.locator('.ldStatus')
  const gauge = page.locator('.thrust')
  await deck.locator('.ldRate').tap()
  await deck.locator('input[type=range]').focus()
  await advance(page, 16)
  for (const index of [2, 7, 12]) await pad(page, index, 1)
  await advance(page, 16)
  await expect(page.locator('.tgu')).not.toHaveClass(/cockpit/)
  await expect(status).toHaveText('Rate assist')
  for (const index of [2, 7, 12]) await pad(page, index, 0)
  await advance(page, 16)
  // A form field and a dialog keep the pad out altogether.
  await deck.locator('.ldMark').tap()
  await deck.locator('[name=latitude]').focus()
  await pad(page, 1, 1)
  await advance(page, 16)
  await expect(status).toHaveText('Rate assist')
  await pad(page, 1, 0)
  await advance(page, 16)
  await deck.locator('.ldMark').tap()
  await deck.locator('input[type=range]').focus()
  await advance(page, 16)
  await pad(page, 1, 1)
  await advance(page, 16)
  await expect(status).not.toHaveText('Rate assist')
  await expect(gauge).toHaveText('0%')
  await pad(page, 1, 0)
  // A trigger pulled in the meantime was not meant to fly.
  await pad(page, 7, 1)
  await advance(page, 16)
  await page.locator('#space').focus()
  await advance(page, 16)
  await expect(gauge).toHaveText('0%')
  await pad(page, 7, 0)
  await advance(page, 16)
  await pad(page, 7, 1)
  await advance(page, 16)
  await expect(gauge).toHaveText('100%')
})

for (const source of ['Space', 'trigger'] as const) {
  const press = (page: Page) =>
    source === 'Space' ? page.keyboard.down('Space') : pad(page, 7, 0.6)
  const lift = (page: Page) => (source === 'Space' ? page.keyboard.up('Space') : pad(page, 7, 0))
  /** Down for a couple of ticks, far less than 100 ms on any machine. */
  async function tap(page: Page) {
    if (source === 'trigger')
      // Let go again on the frame after the pad was read.
      await page.evaluate(async () => {
        const trigger = navigator.getGamepads()[0]!.buttons[7]!
        Object.assign(trigger, { value: 0.6, pressed: true })
        window.lunarClock.schedule(16, '', '')
        const { ticks } = window.lunarClock.snapshot()
        while (window.lunarClock.snapshot().ticks === ticks)
          await new Promise((done) => requestAnimationFrame(done))
        Object.assign(trigger, { value: 0, pressed: false })
        while (window.lunarClock.snapshot().remaining)
          await new Promise((done) => requestAnimationFrame(done))
      })
    else
      await page.evaluate(() => {
        for (const type of ['keydown', 'keyup'])
          document.activeElement!.dispatchEvent(
            new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
          )
      })
    await advance(page, 32)
  }
  const full = source === 'Space' ? '100%' : '58%'

  test(`a brief ${source} leaves the descent alone, and the ship lands`, async ({ page }) => {
    test.setTimeout(240_000)
    await prepare(page)
    await open(page, lunar)
    await advance(page, 16)
    const deck = page.locator('.landingDeck:visible')
    const status = deck.locator('.ldStatus')
    await deck.locator('.ldSettle').tap()
    await page.locator('#space').focus()
    await advance(page, 60)
    await tap(page)
    await expect(status).toHaveText('Rate assist')
    await expect(page.locator('.thrust')).not.toHaveText('0%')
    await deck.locator('.ldPace').tap()
    const launch = page.getByRole('button', { name: 'Launch', exact: true })
    for (let i = 0; i < 60 && !(await launch.isVisible()); i++) await advance(page, 120)
    await expect(launch).toBeVisible()
  })

  test(`${source} outlasts a tap to take over, whatever else the pilot does`, async ({ page }) => {
    test.setTimeout(240_000)
    await prepare(page)
    await open(page, lunar)
    await advance(page, 16)
    const deck = page.locator('.landingDeck:visible')
    const status = deck.locator('.ldStatus')
    const gauge = page.locator('.thrust')
    const canvas = page.locator('#space')
    for (const mode of ['Level', 'Rate', 'Approach', 'Manual']) {
      await click(page, '.ldRate')
      await advance(page, 16)
      if (mode === 'Approach') await click(page, '.ldApproach')
      else await click(page, `.ld${mode}`)
      await canvas.focus()
      await advance(page, 32)
      const before = (await status.textContent())!
      // Rate and Approach may still be slowing the last climb.
      if (mode === 'Level' || mode === 'Manual') await expect(gauge, mode).toHaveText(/^1\d%$/)
      const power = await gauge.innerText()
      await tap(page)
      await expect(status, mode).toHaveText(before)
      // A set throttle stays exactly where the pilot left it.
      if (mode === 'Manual') await expect(gauge, mode).toHaveText(power)
      await press(page)
      await advance(page, 8)
      await page.keyboard.press('v')
      if (mode === 'Rate') await page.keyboard.press('w')
      await page.waitForTimeout(150)
      await advance(page, 16)
      await expect(gauge, mode).toHaveText(full)
      await expect(status, mode).toHaveText('Manual')
      await lift(page)
      await advance(page, 16)
      await expect(gauge, mode).toHaveText('0%')
      // Nothing carries the ship now, so the next press fires at once.
      await tap(page)
      await expect(status, mode).toHaveText('Manual')
    }
  })

  test(`a pending ${source} never takes over late`, async ({ page }) => {
    test.setTimeout(240_000)
    await prepare(page)
    await open(page, lunar)
    await advance(page, 16)
    const deck = page.locator('.landingDeck:visible')
    const status = deck.locator('.ldStatus')
    const gauge = page.locator('.thrust')
    const ends: [string, string, () => Promise<unknown>][] = [
      ['another mode', 'Level assist', () => click(page, '.ldLevel')],
      ['Manual', 'Manual', () => click(page, '.ldManual')],
      ['X', 'Manual', () => page.keyboard.press('x')],
      ['Cut', 'Manual', () => click(page, '.ldCut')],
      [
        'focus',
        'Rate assist',
        async () => {
          await deck.locator('input[type=range]').focus()
          await advance(page, 8)
          await page.locator('#space').focus()
        },
      ],
      [
        'pause',
        'Rate assist',
        async () => {
          await page.keyboard.press('Escape')
          await advance(page, 8)
          await page.keyboard.press('Escape')
        },
      ],
    ]
    for (const [name, mode, end] of ends) {
      await click(page, '.ldRate')
      await page.locator('#space').focus()
      await advance(page, 32)
      await press(page)
      // Only a tick reads the pad. A key counts from its own event, and one
      // slow frame could already make it a hold.
      if (source === 'trigger') await advance(page, 1)
      await end()
      await page.waitForTimeout(200)
      await advance(page, 32)
      await expect(status, name).toHaveText(mode)
      await expect(gauge, name).not.toHaveText(full)
      await lift(page)
      await advance(page, 16)
    }
  })
}

test('a brief Space or trigger leaves an Autopilot descent alone', async ({ page }) => {
  test.setTimeout(180_000)
  await prepare(page)
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
  const saved = readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8')
  const record = JSON.parse(saved) as FlightRecord
  // A round orbit 40 km up, low enough for the autopilot to land from.
  const { ship } = record.voyage.snapshot
  ship.fuel = 18_000
  ship.position.x = 1_777_400
  Object.assign(ship.velocity, { x: 0, y: 1661 })
  await resume(page, record)
  const dialog = page.getByRole('dialog', { name: 'Autopilot' })
  const running = page.locator('.guidance')
  const gauge = page.locator('.thrust')
  for (const source of ['Space', 'trigger']) {
    const press = () => (source === 'Space' ? page.keyboard.down('Space') : pad(page, 7, 1))
    const lift = () => (source === 'Space' ? page.keyboard.up('Space') : pad(page, 7, 0))
    await advance(page, 16)
    await page.keyboard.press('y')
    await dialog.getByRole('radio', { name: 'Descend and hover' }).click()
    await dialog.getByRole('spinbutton').fill('250')
    await dialog.getByRole('button', { name: 'Engage' }).click()
    await advance(page, 32)
    await expect(running).toBeVisible()
    await press()
    await lift()
    await advance(page, 32)
    await expect(running, source).toBeVisible()
    await press()
    await advance(page, 8)
    await page.waitForTimeout(150)
    await advance(page, 16)
    await expect(running, source).toBeHidden()
    await expect(gauge, source).toHaveText('100%')
    await lift()
    await advance(page, 16)
    await expect(gauge, source).toHaveText('0%')
  }
})
