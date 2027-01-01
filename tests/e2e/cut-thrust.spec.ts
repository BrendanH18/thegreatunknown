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

const lunarOrbit = () => {
  const saved = readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8')
  const record = JSON.parse(saved) as FlightRecord
  // A round orbit 40 km up, low enough for the autopilot to land from.
  const { ship } = record.voyage.snapshot
  ship.fuel = 18_000
  ship.position.x = 1_777_400
  Object.assign(ship.velocity, { x: 0, y: 1661 })
  return record
}

/** Three kilometres above Enceladus and climbing, with a burn armed. */
async function armedBurn(page: Page) {
  const saved = readFileSync('tests/fixtures/archive/enceladus-bearing.txt', 'utf8')
  await resume(page, JSON.parse(saved) as FlightRecord)
  await advance(page, 24)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.getByRole('button', { name: 'Survey course', exact: true }).click()
  await chart.getByRole('button', { name: 'Fill draft', exact: true }).click()
  await chart.getByRole('button', { name: 'Add burn', exact: true }).click()
  await expect(chart.locator('.execute')).toBeEnabled()
  await chart.locator('.execute').click()
  await expect(page.locator('.guidance')).toContainText('Burn armed')
}

test('Orbit shows why it refused a burn over the ground, and keeps the draft', async ({ page }) => {
  test.setTimeout(120_000)
  await prepare(page)
  await open(page, lunar)
  await advance(page, 16)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const prograde = chart.locator('[name=prograde]')
  await prograde.fill('25')
  await chart.getByRole('button', { name: 'Add burn', exact: true }).click()
  const answer = chart.locator('.message')
  await expect(answer).toHaveText(
    'Landing controls are flying · Reach orbit before planning a burn',
  )
  await expect(answer).toBeInViewport({ ratio: 1 })
  await expect(prograde).toHaveValue('25')
})

const advice = {
  Rate: 'Rate on, use Zero rates',
  Level: 'Level stays on',
  Manual: 'Throttle stays set',
  Approach: 'Approach stays on',
  Ascent: 'To orbit stays on',
  Descend: 'Descend stays on',
  Guidance: 'Guidance stays on',
}
for (const [mode, label] of Object.entries(advice)) {
  test(`a pilot with one switch can follow the advice in ${mode}`, async ({ page }, info) => {
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 320, height: 568 })
    await prepare(page)
    const thrust = page.locator(jet)
    const running = page.locator('.guidance')
    const gap = page.locator('.ldMotion b').first()
    /** One selection. The scan takes 1.5 s to come round again. */
    async function select(selector: string) {
      await click(page, selector)
      await advance(page, 90)
    }
    if (mode === 'Descend') {
      await page.addInitScript(() => {
        const settings = { preset: 'low', scale: 0.5 }
        localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify(settings))
      })
      await resume(page, lunarOrbit())
      await advance(page, 16)
      await page.keyboard.press('y')
      const dialog = page.getByRole('dialog', { name: 'Autopilot' })
      await dialog.getByRole('radio', { name: 'Descend and hover' }).click()
      await dialog.getByRole('spinbutton').fill('250')
      await dialog.getByRole('button', { name: 'Engage' }).click()
    } else if (mode === 'Guidance') {
      await armedBurn(page)
      for (let i = 0; i < 8; i++) await click(page, '[aria-label="Decrease time warp"]')
    } else {
      // Sink at the recommended rate until the pads are 2 m up.
      await open(page, lunar)
      await advance(page, 16)
      await click(page, '.ldSettle')
      await click(page, '.ldPace')
      await advance(page, 900)
      while (parseFloat((await gap.textContent())!) > 2.05) await advance(page, 8)
      if (mode !== 'Rate') {
        await select('.ldZero')
        await select(`.ld${mode}`)
      }
    }
    if (!(await thrust.isVisible())) await click(page, '.controls')
    await advance(page, 8)
    const flown = async () =>
      (await running.isVisible())
        ? 'guided'
        : page.locator('.landingDeck:visible .ldModes [aria-pressed=true]').textContent()
    for (let i = 0; i < 4; i++) {
      // A second browser call can arrive after the 2.5 s hint has expired.
      const { text, fits } = await thrust.evaluate((node: HTMLButtonElement, first) => {
        node.click()
        const text = node.firstChild!.textContent!
        if (!first) return { text }
        const range = document.createRange()
        range.selectNodeContents(node)
        const bounds = range.getBoundingClientRect()
        const box = node.getBoundingClientRect()
        return {
          text,
          fits: bounds.width <= box.width - 2 && bounds.height <= box.height - 2,
        }
      }, i === 0)
      if (!i) {
        expect.soft(fits).toBe(true)
        await page.screenshot({ path: info.outputPath('advice.png') })
      }
      const before = await flown()
      await advance(page, 90)
      // Do what it says.
      if (text.includes('Cut')) await select(cutter)
      else if (text.includes('Zero rates')) {
        await expect(page.locator('.ldZero')).toBeInViewport({ ratio: 0.9 })
        await select('.ldZero')
      }
      await expect(page.getByRole('dialog', { name: 'Flight ended' })).toBeHidden()
      // A hover asks for nothing more.
      expect.soft(text).toBe(i && mode === 'Rate' ? 'Rate stays on' : label)
      expect(await flown()).toBe(before)
      await expect(page.locator('.axes .held')).toHaveCount(0)
    }
    if (mode === 'Rate' || mode === 'Level' || mode === 'Manual')
      expect(parseFloat((await gap.textContent())!)).toBeGreaterThan(0.3)
  })
}

test('the panel cuts on contact, and once', async ({ page, browserName }) => {
  test.setTimeout(180_000)
  await prepare(page)
  await open(page, lunar)
  await advance(page, 16)
  await click(page, '.controls')
  const panel = page.locator('.landingDeck:visible .ldCut')
  const status = page.locator('.landingDeck:visible .ldStatus')
  const gauge = page.locator('.thrust')
  const touch = browserName === 'chromium' ? await contacts(page) : undefined
  const target = await point(panel, 1)
  const first = await point(page.locator(jet), 2)
  const ways: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
    [
      'mouse',
      async () => {
        await page.mouse.move(target.x, target.y)
        await page.mouse.down()
      },
      () => page.mouse.up(),
    ],
    ...['Enter', 'Space'].map((key): (typeof ways)[number] => [
      key,
      async () => {
        await panel.focus()
        await page.keyboard.down(key)
        await page.keyboard.down(key)
      },
      () => page.keyboard.up(key),
    ]),
    ['switch', () => click(page, '.ldCut'), async () => {}],
  ]
  if (touch)
    ways.push(
      ['touch', () => touch('touchStart', target), () => touch('touchEnd')],
      [
        'second finger',
        async () => {
          await touch('touchStart', first)
          await page.waitForTimeout(150)
          await advance(page, 8)
          await expect(gauge).toHaveText('100%')
          await touch('touchStart', first, target)
        },
        () => touch('touchEnd'),
      ],
    )
  for (const [name, down, up] of ways) {
    await click(page, '.ldRate')
    await advance(page, 8)
    await expect(status, name).toHaveText('Rate assist')
    await down()
    await advance(page, 8)
    await expect(gauge, name).toHaveText('0%')
    await expect(status, name).toHaveText('Manual')
    // The release must not cut what the other hand has started since.
    await click(page, '.ldRate')
    await advance(page, 8)
    await up()
    await advance(page, 16)
    await expect(status, name).toHaveText('Rate assist')
    await expect(gauge, name).not.toHaveText('0%')
  }
  // A whole tap, with everything that a browser sends after it.
  await panel.evaluate((node) =>
    node.addEventListener(
      'pointerup',
      () => document.querySelector<HTMLButtonElement>('.ldRate')!.click(),
      { once: true },
    ),
  )
  await panel.tap()
  await advance(page, 16)
  await expect(status).toHaveText('Rate assist')
})

/** Press one source in the same task as the ticks that it must live through. */
async function pressFor(page: Page, source: string, ticks: number) {
  await page.evaluate(
    ([source, ticks, jet]) => {
      const thrust = document.querySelector(jet)!
      if (source === 'Space')
        document.querySelector('#space')!.dispatchEvent(
          new KeyboardEvent('keydown', {
            code: 'Space',
            key: ' ',
            bubbles: true,
            cancelable: true,
          }),
        )
      else if (source === 'trigger')
        Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { value: 1, pressed: true })
      else {
        thrust.setPointerCapture = () => {}
        thrust.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true }))
      }
      window.lunarClock.schedule(ticks, '', '')
    },
    [source, ticks, jet] as const,
  )
  await page.waitForFunction(() => !window.lunarClock.snapshot().remaining)
}
async function letGo(page: Page, source: string) {
  if (source === 'Space')
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' })),
    )
  else if (source === 'trigger') await pad(page, 7, 0)
  else await page.locator(jet).dispatchEvent('pointerup', { pointerId: 7, bubbles: true })
}

for (const source of ['Space', 'trigger', 'Thrust'])
  test(`holding ${source} takes over as a guided burn climbs past 5 km`, async ({ page }) => {
    test.setTimeout(180_000)
    await prepare(page)
    await armedBurn(page)
    const height = page.locator('.alt')
    const km = async () => parseFloat((await height.textContent())!)
    if (!(await page.locator(jet).isVisible())) await click(page, '.controls')
    await page.locator('#space').focus()
    await advance(page, 1)
    // The coast covers a few hundred metres in one tick.
    let step = 0
    for (let last = await km(); last + step < 5;) {
      await advance(page, 1)
      // The readings can lag by 100 ms.
      await page.waitForTimeout(120)
      const now = await km()
      step = now - last
      last = now
    }
    expect(await km()).toBeLessThan(5)
    await pressFor(page, source, 8)
    await page.waitForTimeout(150)
    await advance(page, 8)
    await expect(page.locator('.thrust')).toHaveText('100%')
    await expect(page.locator('.guidance')).toBeHidden()
    await expect(page.locator('.factor')).toHaveText('1×')
    await letGo(page, source)
    await advance(page, 8)
    await expect(page.locator('.thrust')).toHaveText('0%')
  })

for (const source of ['Space', 'trigger'])
  test(`${source} held through a touchdown waits for a new press after launch`, async ({
    page,
  }) => {
    // Two flights and a touchdown, on software graphics.
    test.setTimeout(300_000)
    await prepare(page)
    const saved = readFileSync('tests/fixtures/archive/moon-valley.txt', 'utf8')
    await resume(page, JSON.parse(saved) as FlightRecord)
    await advance(page, 16)
    const status = page.locator('.landingDeck:visible .ldStatus')
    const gauge = page.locator('.thrust')
    const gap = page.locator('.ldMotion b').first()
    const launch = page.locator('.ldLaunch')
    await expect(launch).toBeVisible()
    await click(page, '.ldLaunch')
    await advance(page, 40)
    await click(page, '.ldSettle')
    // The hop peaks below 2 m. This leaves the last metre.
    await advance(page, 220)
    // Eight ticks cover 7 cm. The panel writes every 100 ms, so let it catch up
    // after each step, or the ship can land between two readings.
    const metres = async () => parseFloat((await gap.textContent())!)
    for (let i = 0; i < 150 && (await metres()) >= 0.3; i++) {
      await advance(page, 8)
      await page.waitForTimeout(120)
    }
    expect(await metres()).toBeLessThan(0.3)
    expect(await metres()).toBeGreaterThan(0)
    // Still in the air, on a hop too low to end the liftoff.
    await expect(status).toHaveText('Liftoff')
    await page.locator('#space').focus()
    // Let the 100 ms pass only once the pads carry the ship, on any machine.
    await page.evaluate(() =>
      Object.defineProperty(document, 'timeline', {
        configurable: true,
        value: { currentTime: 0 },
      }),
    )
    await pressFor(page, source, 4)
    // Short steps, so that the panel shows each one.
    for (let i = 0; i < 30 && (await status.textContent()) !== 'Settling'; i++) {
      await advance(page, 4)
      await page.waitForTimeout(120)
    }
    await expect(status).toHaveText('Settling')
    await page.evaluate(() => Reflect.deleteProperty(document, 'timeline'))
    await page.waitForTimeout(150)
    for (let i = 0; i < 60 && !(await launch.isVisible()); i++) await advance(page, 60)
    await expect(status).toHaveText('Landed')
    await advance(page, 16)
    await click(page, '.ldLaunch')
    await advance(page, 40)
    await expect(status).not.toHaveText('Landed')
    await expect(status).not.toHaveText('Manual')
    await expect(gauge).not.toHaveText('100%')
    await letGo(page, source)
    await advance(page, 16)
    await pressFor(page, source, 8)
    await page.waitForTimeout(150)
    await advance(page, 8)
    await expect(gauge).toHaveText('100%')
    await letGo(page, source)
  })
