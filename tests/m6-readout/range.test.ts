import { expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/core'
import type { Outfit, Session } from '../../src/core/contracts'
import { telemetry, zeroControls, type Navigation } from '../../src/flight/telemetry'
import { createProgression } from '../../src/game'
import { createEphemeris } from '../../src/physics'
import { createShip } from '../../src/ship'
import { surveyReadout } from '../../src/ui/surveyReadout'
import { solarSystem } from '../../src/universe'

it('agrees with progression near the Moon while the ship still uses Earth coordinates', () => {
  const tree = createEphemeris(solarSystem())
  const moon = tree.sources.find((source) => source.body.id === 'moon')!
  expect(moon.frame.parent?.id).toBe('earth')
  const ship = createShip('earth', moon.frame)
  const nav: Navigation = {
    controls: zeroControls(),
    target: 'moon',
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  const view = telemetry(tree, nav, ship)
  const game = createProgression('sandbox', 42)
  const settings = defaultSettings()
  const text = new Map<string, string>()
  // Isolate the numeric readout. The production flight test covers the DOM.
  const bar = { hidden: true, style: { transform: '' } }
  const button = {
    querySelector: () => bar,
    classList: { toggle: vi.fn() },
  } as unknown as HTMLButtonElement
  const render = surveyReadout(button, (selector, value) => text.set(selector, value))
  function show(
    height: number,
    action: 'Scan' | 'Collect' | 'Inspect',
    outfit?: Outfit,
    merit = 0,
  ) {
    ship.position.x = moon.frame.position.x + moon.body.radius + height
    const session: Session = {
      flight: { ...view.read(ship, 0), ...(outfit && { outfit }), merit },
      journal: game.journal,
      scanProgress: game.scanProgress,
      view: 'cockpit',
      panel: 'flight',
      settings,
      message: '',
      debug: null,
    }
    render(session, action)
    return session.flight
  }

  const far = show(4_000_001, 'Scan')
  expect(text.get('.surveyLimit')).toBe('Too far · 0–4000 km')
  expect(game.act({ type: 'scan' }, far).accepted).toBe(false)
  const spectrometer = { finish: 'vermilion', payload: 'spectrometer' } as const
  const outsideScan = show(6_000_001, 'Scan', spectrometer)
  expect(text.get('.surveyLimit')).toBe('Too far · 0–6000 km')
  expect(game.act({ type: 'scan' }, outsideScan).accepted).toBe(false)
  const extended = show(6_000_000, 'Scan', spectrometer)
  expect(text.get('.surveyLimit')).toBe('In range · 0–6000 km')
  expect(game.act({ type: 'scan' }, extended).accepted).toBe(true)
  game.advance(extended, 0.5)
  show(6_000_000, 'Scan', spectrometer)
  expect(text.get('.scan span')).toBe('Cancel · 75%')
  expect(game.act({ type: 'scan' }, extended).message).toBe('Scan cancelled')
  const ranked = show(6_900_000, 'Scan', spectrometer, 2)
  expect(text.get('.surveyLimit')).toBe('In range · 0–6900 km')
  expect(game.act({ type: 'scan' }, ranked).accepted).toBe(true)
  const beyond = show(6_900_001, 'Scan', spectrometer, 2)
  expect(text.get('.surveyLimit')).toBe('Too far · 0–6900 km')
  game.advance(beyond, 2)
  expect(game.stats().scanning).toBe('')
  const near = show(3_500_000, 'Scan')
  expect(text.get('.range .centre')).toBe(Math.round((moon.body.radius + 3_500_000) / 1000) + ' km')
  expect(text.get('.range .height')).toBe('3500 km')
  expect(text.get('.surveyLimit')).toBe('In range · 0–4000 km')
  expect(game.act({ type: 'scan' }, near).accepted).toBe(true)
  game.advance(near, 0.5)
  show(3_500_000, 'Scan')
  expect(text.get('.scan span')).toBe('Cancel · 50%')
  expect(bar.style.transform).toBe('scaleX(0.5)')
  game.advance(near, 0.5)
  const outside = show(500_001, 'Collect', spectrometer, 30)
  expect(text.get('.surveyLimit')).toBe('Too far · 0–500 km')
  expect(game.act({ type: 'collect' }, outside).accepted).toBe(false)
  const edge = show(500_000, 'Collect')
  expect(text.get('.surveyLimit')).toBe('In range · 0–500 km')
  expect(game.act({ type: 'collect' }, edge).accepted).toBe(true)
  show(500_000, 'Inspect')
  expect(text.get('.surveyLimit')).toBe('Sample collected')
  nav.target = null
  show(500_000, 'Scan')
  expect(bar.hidden).toBe(true)
  for (const field of ['.range .centre', '.range .height', '.scan .temperature', '.surveyLimit'])
    expect(text.get(field)).toBe('')
})
