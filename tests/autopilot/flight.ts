import { expect } from 'vitest'
import { defaultSettings } from '../../src/core'
import type { AutopilotDraft, AutopilotRequest, Ship } from '../../src/core/contracts'
import { createActions } from '../../src/flight/actions'
import { arrive } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createForecast, createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

export const system = solarSystem()
export const earth = system.bodies.find((b) => b.id === 'earth')!
const frame = 1 / 60

export interface Log {
  readonly time: number
  readonly text: string
}

/** Ordinary flight with the flight computer, through the same actions,
 * clock, pilot, guidance, terrain and n-body stepper as the game. Only the
 * browser input, audio and settings storage are absent. */
export function cockpit(
  initial: { time: number; ship: Ship } = arrive(earth, false),
  options: { level?: number } = {},
) {
  const { time, ship } = initial
  const level = options.level ?? 0
  const game = createProgression('sol', 1)
  // Engine upgrades are journal state. Tests may need a better engine.
  Object.assign(game.journal.upgrades, { engine: level })
  const surface = flightSurface(1)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const t = createTicks(
    ship,
    time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    level,
    beginPrediction,
    undefined,
    surface,
    system,
  )
  const silent = { dispose() {}, stats: () => ({}) }
  const play = createActions(t, {
    input: { ...silent, read() {}, rebind() {} },
    audio: { ...silent, async unlock() {}, update() {}, cue() {} },
    game,
    isolated: false,
    settings: defaultSettings(),
    store: () => true,
    focus() {},
    diagnostics: () => ({}),
  })
  const { dispatch } = play
  const log: Log[] = []
  let shown = ''
  function step(count = 1) {
    for (let i = 0; i < count; i++) {
      play.step(frame)
      const { message } = play.present(1, frame)
      if (message && message !== shown) log.push({ time: t.current().time, text: message })
      shown = message
    }
  }
  const display = () => play.read().autopilot!
  /** Open the dialog, ask for an estimate and wait for its verdict. Leaves the dialog open. */
  function quote(request: AutopilotRequest): AutopilotDraft {
    if (play.read().panel !== 'autopilot') dispatch({ type: 'panel', panel: 'autopilot' })
    expect(play.read().panel).toBe('autopilot')
    dispatch({ type: 'quote', request })
    for (let i = 0; display().draft?.state === 'computing' && i < 20_000; i++)
      play.present(1, frame)
    const draft = display().draft
    expect(draft).not.toBeNull()
    expect(draft!.state).not.toBe('computing')
    return structuredClone(draft!)
  }
  /** Quote, then engage from the dialog. Returns the quote. */
  function engage(request: AutopilotRequest) {
    const draft = quote(request)
    expect(draft.reason).toBe('')
    dispatch({ type: 'engage', request })
    expect(play.read().panel).toBe('flight')
    expect(display().engaged).toBe(true)
    return draft
  }
  /** Fly until the computer lets go, or the tick limit. Returns the ticks used. */
  function fly(limit = 2_000_000) {
    let ticks = 0
    while (display().engaged && ticks < limit && !t.contact && !t.destroyed) {
      step()
      ticks++
    }
    expect(t.contact).toBe(false)
    expect(t.destroyed).toBe(false)
    return ticks
  }
  return {
    play,
    t,
    ship,
    game,
    dispatch,
    step,
    display,
    quote,
    engage,
    fly,
    log,
    /** The last message shown, e.g. the computer's final report. */
    last: () => log.at(-1)?.text ?? '',
    now: () => t.current().time,
    flight: () => t.current(),
  }
}
