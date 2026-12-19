import { expect, test } from '@playwright/test'
import type * as Ui from '../../src/ui'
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
