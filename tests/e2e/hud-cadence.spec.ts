import { expect, test } from '@playwright/test'
import type * as Ui from '../../src/ui'
import type * as Lesson from '../../src/ui/lesson'
import type { LessonAdapter } from '../../src/ui/lesson'
import type * as Ticks from '../../src/flight/ticks'
import type * as Arrival from '../../src/flight/arrival'
import type * as Universe from '../../src/universe'
import type * as Physics from '../../src/physics'
import type * as Ship from '../../src/ship'
import type * as Game from '../../src/game'
import type * as Core from '../../src/core'
import type { Session } from '../../src/core/contracts'

test('flight publishes pilot changes immediately and keeps the instrument interval for analog input', async ({
  page,
}) => {
  await page.route('**/__hud', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<meta charset="utf-8"><main></main>',
    }),
  )
  await page.goto('http://127.0.0.1:5173/__hud')
  const readings = await page.evaluate(async () => {
    const source = (file: string) => import('/src/' + file + '.ts')
    const { createHud }: typeof Ui = await source('ui/index')
    const { createTicks }: typeof Ticks = await source('flight/ticks')
    const { arrive }: typeof Arrival = await source('flight/arrival')
    const { solarSystem }: typeof Universe = await source('universe/index')
    const { createOrbitStepper }: typeof Physics = await source('physics/index')
    const { createPilot }: typeof Ship = await source('ship/index')
    const { createProgression }: typeof Game = await source('game/index')
    const { defaultSettings }: typeof Core = await source('core/index')
    const sol = solarSystem()
    const { time, ship } = arrive(
      sol.bodies.find((b) => b.id === 'earth')!,
      false,
    )
    const step = () => createOrbitStepper(sol, { height: () => 0 })
    const ticks = createTicks(ship, time, step(), step(), createPilot(), 0)
    const game = createProgression('sol', 42)
    const root = document.querySelector('main')!
    const hud = createHud(root, () => {}, true)
    const settings = defaultSettings()
    const flight = ticks.current()
    const controls = { ...flight.controls }
    const data = { ...flight, controls }
    const state = {
      flight: data,
      settings,
      journal: game.journal,
      view: 'chase',
      panel: 'flight',
      message: '',
      debug: null,
      scanProgress: 0,
    } satisfies Session
    const text = (selector: string) => root.querySelector(selector)!.textContent
    const rows: (string | number)[][] = []
    const old = performance.now
    let now = 1000
    performance.now = () => now
    function publish(change: Partial<Session> = {}) {
      Object.assign(state, change)
      hud.update(state)
      rows.push([
        Number(hud.stats().samples),
        text('.thrust'),
        text('.cycleView span'),
        text('.factor'),
      ])
    }
    try {
      publish()
      const thrust = root.querySelector('.thrust')!.firstChild
      controls.throttle = 0.4
      publish()
      controls.throttle = 0.6
      now += 99
      publish()
      now++
      publish()
      controls.throttle = 0
      publish()
      publish({ view: 'cockpit' })
      data.paused = true
      publish()
      hud.update({ ...state, panel: 'settings' })
      settings.bindings.view = 'KeyQ'
      publish()
      const view = root.querySelector('button.cycleView')!

      // Both replacement lists have the same lengths as their predecessors.
      // The picker, camera and scan action must follow the new journal.
      const aliases = []
      const earth = { bodyId: 'earth', name: 'Home', time, first: true }
      const moon = { ...earth, bodyId: 'moon', name: 'Luna' }
      const discovery = [earth, moon]
      const sampled = ['earth']
      const replacement = { ...game.journal, discoveries: discovery, sampled }
      data.paused = false
      for (const journal of [
        replacement,
        { ...replacement, discoveries: [{ ...earth, name: 'Terra' }, moon] },
        { ...replacement, sampled: ['moon'] },
        replacement,
      ]) {
        now += 100
        hud.update({ ...state, journal })
        root.querySelector<HTMLButtonElement>('.choose')!.click()
        aliases.push([
          text('.name'),
          text('.picker [aria-current]'),
          root.querySelector('.frameTarget')!.ariaLabel,
          text('.scan span'),
        ])
        root.querySelector<HTMLButtonElement>('.picker .heading button')!.click()
      }
      return {
        rows,
        aliases,
        stable: thrust === root.querySelector('.thrust')!.firstChild,
        returned: !root.querySelector<HTMLElement>('.tgu')!.hidden,
        title: view.getAttribute('title'),
        label: view.ariaLabel,
      }
    } finally {
      performance.now = old
      hud.dispose()
      game.dispose()
      ticks.dispose()
    }
  })
  expect(readings).toEqual({
    rows: [
      [1, '0%', 'chase', '1×'],
      [2, '40%', 'chase', '1×'],
      [2, '40%', 'chase', '1×'],
      [3, '60%', 'chase', '1×'],
      [4, '0%', 'chase', '1×'],
      [5, '0%', 'cockpit', '1×'],
      [6, '0%', 'cockpit', 'Paused'],
      [7, '0%', 'cockpit', 'Paused'],
    ],
    aliases: [
      ['Home', 'Home', 'Frame target · Home', 'Inspect'],
      ['Terra', 'Terra', 'Frame target · Terra', 'Inspect'],
      ['Home', 'Home', 'Frame target · Home', 'Collect'],
      ['Home', 'Home', 'Frame target · Home', 'Inspect'],
    ],
    stable: true,
    returned: true,
    title: 'Change view · cockpit (Q)',
    label: 'Change view · cockpit',
  })
})

test('the lesson follows a change of pointer without cancelling a held Skip', async ({ page }) => {
  await page.route('**/__lesson', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<meta charset="utf-8"><main><header></header></main>',
    }),
  )
  await page.goto('http://127.0.0.1:5173/__lesson')
  const readings = await page.evaluate(async () => {
    const file = 'lesson'
    const { closedEditor, lessonView }: typeof Lesson = await import('/src/ui/' + file + '.ts')
    const media = { matches: false }
    window.matchMedia = () => media as MediaQueryList
    const root = document.querySelector('main')!
    const dismissed: unknown[] = []
    const values = { radius: 0, before: 0, predicted: 0, actual: 0, seconds: 0 }
    const hint = { stage: 'scan', action: 'scan', title: 'Survey', reason: 'Scan Earth', values }
    const view = lessonView(
      root,
      (_, edge) => {
        if (edge) dismissed.push(edge)
        return hint as ReturnType<LessonAdapter>
      },
      () => closedEditor,
      () => {},
    )
    const show = () => {
      view.display({ scan: 'KeyF' }, root)
      return [root.querySelector('em')!.textContent, view.stats().lessonChanges]
    }
    const rows = [show()]
    const skip = root.querySelector<HTMLButtonElement>('.lessonSkip')!
    skip.setPointerCapture = () => {}
    const { x, y } = skip.getBoundingClientRect()
    const touch = { pointerId: 1, clientX: x + 5, clientY: y + 5, bubbles: true }
    skip.dispatchEvent(new PointerEvent('pointerdown', touch))
    media.matches = true
    rows.push(show(), show())
    skip.dispatchEvent(new PointerEvent('pointerup', touch))
    media.matches = false
    rows.push(show())
    view.dispose()
    return { rows, dismissed }
  })
  expect(readings).toEqual({
    rows: [
      ['Scan · F', 1],
      ['Tap Scan', 1],
      ['Tap Scan', 1],
      ['Scan · F', 1],
    ],
    dismissed: ['dismiss'],
  })
})

test('the galaxy atlas follows the palette setting', async ({ page }, info) => {
  await page.route('**/__atlas', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><main></main>' }),
  )
  await page.goto('http://127.0.0.1:5173/__atlas')
  await page.evaluate(async () => {
    const file = 'index'
    const { createAtlas }: typeof Ui = await import('/src/ui/' + file + '.ts')
    const main = document.querySelector('main')!
    main.innerHTML = '<div class="tgu"></div>'
    createAtlas(main, () => {})
  })
  const accents = () =>
    page
      .locator('.tgu-atlas, .tgu-atlas dialog')
      .evaluateAll((nodes) => [
        ...new Set(nodes.map((n) => getComputedStyle(n).getPropertyValue('--gold'))),
      ])
  const standard = await accents()
  const button = page.getByRole('button', { name: 'Return to flight' })
  await expect(button).toHaveCSS('background-color', 'rgb(135, 243, 227)')
  await page.locator('.tgu').evaluate((hud) => hud.classList.add('safe'))
  await expect(button).toHaveCSS('background-color', 'rgb(255, 235, 128)')
  expect(standard).toEqual(['#97e7d1'])
  expect(await accents()).toEqual(['#bff4ff'])
  await page.screenshot({ path: info.outputPath('atlas.png') })
})
