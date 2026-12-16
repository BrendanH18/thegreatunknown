import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/core'
import type { Flight } from '../../src/core/contracts'
import { createActions } from '../../src/flight/actions'
import { arrive } from '../../src/flight/arrival'
import type { Passage } from '../../src/flight/journey'
import { connectJourney } from '../../src/flight/journeyPanels'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

afterEach(() => vi.unstubAllGlobals())

// Hold the renderer handoff between the two departure reads. Even an atlas
// that still says "confirmed" must not authorise changed drive state.
it.each(['selection', 'fuel', 'level', 'cooldown', 'epoch', 'dispose'])(
  'rejects late departure after a change to %s',
  async (change) => {
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
    const system = solarSystem()
    const { ship, time } = arrive(
      system.bodies.find((b) => b.id === 'earth')!,
      false,
    )
    const build = () => createOrbitStepper(system, { height: () => 0 })
    const game = createProgression('sandbox', 0)
    const t = createTicks(ship, time, build(), build(), createPilot(), 3)
    const actions = createActions(t, {
      game,
      settings: defaultSettings(),
      isolated: false,
      campaign: { live: true },
      input: { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose: vi.fn() },
      audio: {
        update: vi.fn(),
        cue: vi.fn(),
        unlock: vi.fn(),
        stats: () => ({}),
        dispose: vi.fn(),
      },
      focus: vi.fn(),
      store: () => true,
      diagnostics: () => ({}),
    })
    let selected = 'hyg/16496'
    let check!: () => Flight
    let release!: () => void
    const wait = new Promise<void>((resolve) => {
      release = resolve
    })
    const exchange: Passage['exchange'] = async (next) => {
      if (next.kind !== 'jump' || next.id !== selected) throw Error('Unexpected transfer')
      check = next.departure
      await wait
    }
    const passage = {
      system,
      ship,
      time,
      exchange,
      voyage: { authority: { mode: 'sandbox', seed: 0, generatorVersion: 1 } },
    } as Passage
    const atlas = { confirmed: (id: string) => id === selected }
    const journey = connectJourney(
      {} as HTMLElement,
      passage,
      game,
      t,
      actions,
      atlas as Parameters<typeof connectJourney>[5],
      actions.dispatch,
    )
    try {
      journey.adopt()
      actions.dispatch({ type: 'panel', panel: 'galaxy' })
      journey.update('galaxy')
      journey.handle({ type: 'jump', star: { ...system.star, id: selected } })
      expect(check()).toMatchObject({ paused: false, time, ship: { fuel: 18000 } })
      expect(t.nav.paused).toBe(true)
      if (change === 'selection') selected = 'sun'
      if (change === 'fuel') ship.fuel--
      if (change === 'level') Object.assign(game.journal.upgrades, { jump: 2 })
      if (change === 'cooldown') Object.assign(game.journal, { cooldown: 1 })
      if (change === 'epoch') {
        t.pause(false)
        t.tick(1 / 60, 3, 3)
        t.pause(true)
      }
      if (change === 'dispose') journey.dispose()
      const retained = structuredClone({ ship, journal: game.journal })
      expect(check).toThrow()
      expect({ ship, journal: game.journal }).toEqual(retained)
    } finally {
      journey.dispose()
      release()
      await wait
      actions.dispose()
    }
  },
)
