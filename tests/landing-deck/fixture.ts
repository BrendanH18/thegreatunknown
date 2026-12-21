import type { Page } from '@playwright/test'
import type { LandingCommand, LandingDisplay } from '../../src/core/contracts'
import type * as Panel from '../../src/ui/landing'

declare global {
  interface Window {
    deck: ReturnType<typeof Panel.createLandingPanel>
    commands: LandingCommand[]
    display: LandingDisplay
  }
}

export async function mount({ page }: { page: Page }) {
  await page.route('**/__deck', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<meta charset="UTF-8"><canvas id="space" tabindex="0"></canvas><main></main>',
    }),
  )
  await page.goto('/__deck')
  await page.evaluate(async () => {
    const file = 'landing'
    const { createLandingPanel }: typeof Panel = await import('/src/ui/' + file + '.ts')
    const axis = { x: 0, y: 1, z: 0 }
    window.display = {
      mode: 'rate',
      vertical: 0,
      east: 0,
      north: 0,
      reading: {
        bodyId: 'earth',
        name: 'Earth',
        latitude: 48.3,
        longitude: -123.1,
        eligible: true,
        hazard: '',
        slope: 1,
        tilt: 2,
        gap: 34,
        vertical: -0.51,
        east: 0.03,
        north: -0.04,
        gravity: 9.81,
        up: axis,
        eastAxis: axis,
        northAxis: axis,
      },
      active: true,
      samples: [],
      phase: 'free',
      settling: false,
      message: '',
      throttle: 0.4,
      hover: 0.413,
      fuel: 15000,
      pace: 1,
      target: null,
      bearing: 359.96,
      distance: 43,
      canFly: true,
    }
    window.commands = []
    window.deck = createLandingPanel(document.querySelector('main')!, (command) =>
      window.commands.push(command),
    )
    window.deck.update(window.display, true)
    document.getElementById('space')!.focus()
  })
}

export const publish = (
  page: Page,
  change: Partial<LandingDisplay>,
  visible = true,
  assignment = '',
) =>
  page.evaluate(
    ({ change, visible, assignment }) => {
      window.display = { ...window.display, ...change }
      window.deck.update(window.display, visible, assignment)
    },
    { change, visible, assignment },
  )
export const last = (page: Page) => page.evaluate(() => window.commands.at(-1))
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true })
