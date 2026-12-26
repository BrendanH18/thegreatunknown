import { createInput, defaultSettings } from '../../src/core'
import type { Action, BurnPhase, Session } from '../../src/core/contracts'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot, createShip } from '../../src/ship'
import { createFlightEnd, createHud, createPhotoPanel, type LessonDisplay } from '../../src/ui'
import { solarSystem } from '../../src/universe'

const params = new URLSearchParams(location.search)
const sol = solarSystem()
const step = () => createOrbitStepper(sol, { height: () => 0 })
const exit = params.has('exit'),
  titan = params.has('titan'),
  destroyed = params.has('destroyed')
const body = sol.bodies.find((b) => b.id === (titan ? 'titan' : 'earth'))!
const height = exit ? body.atmosphere!.top - 0.75 : titan ? 60000 : destroyed ? 50000 : 40000
const thermal = {
  temperatureK: exit || destroyed ? 2400 : 1200,
  shieldKg: exit || destroyed ? 0 : 24,
  integrity: destroyed ? 1e-6 : 1,
}
const ship = createShip(body.id, {
  position: { x: body.radius + height, y: 0, z: 0 },
  velocity: { x: exit ? 200 : -200, y: titan ? 2000 : 7800, z: 0 },
})
ship.dryMass = 5976 + thermal.shieldKg
ship.heat = Math.min(1, (thermal.temperatureK - 300) / 1200)
ship.integrity = thermal.integrity
const ticks = createTicks(ship, 21074220, step(), step(), createPilot(), 0, undefined, thermal)
ticks.tick(1 / 60, 0)
const game = createProgression('sol', 1708)
const settings = defaultSettings()
if (params.has('safe')) settings.palette = 'colorblind'
const root = document.querySelector('main')!
const canvas = document.querySelector('canvas')!
const actions: Action[] = []
function dispatch(action: Action) {
  actions.push(action)
  if (action.type === 'pause') {
    ticks.pause(!ticks.current().paused)
    render()
  }
}
const input = createInput(canvas, dispatch, settings)
const air = { ...ticks.entry.sample() }
const state = { ...ticks.entry.read() }
let reads = 0
let fault = false
const mock = {
  sample() {
    reads++
    if (fault) throw Error('Source unavailable')
    return air
  },
  read: () => state,
}
function open() {
  const panel = createPhotoPanel(root, (command) => {
    if (command === 'close') {
      panel.dispose()
      canvas.focus()
    }
  })
  panel.update({ phase: 'ready', width: 1280, height: 720, notice: '' })
}
const source = params.has('mock') ? mock : ticks.entry
let lesson: LessonDisplay = 'offer'
const hud = params.has('off')
  ? createHud(root, dispatch, true, () => 'offer', open)
  : createHud(root, dispatch, true, () => lesson, open, source)
let phase: BurnPhase | null = null
function render(panel: Session['panel'] = 'flight') {
  const flight = ticks.current()
  hud.update({
    panel,
    settings,
    flight,
    view: 'chase',
    journal: game.journal,
    scanProgress: 0,
    debug: null,
    message: 'Camera facing Earth',
    planner: {
      state: 'idle',
      reason: '',
      impulses: 0,
      guidance: phase
        ? {
            phase,
            requested: 10,
            ignition: flight.time + 60,
            duration: 1,
            mainKg: 3,
            error: 10,
            axial: 0,
            pointing: 0,
            spin: 0,
          }
        : null,
    },
  })
}
render()
canvas.focus()
// Keep real heat and hull readings. Only the archive and flight exchange
// are absent here. The landing journey exercises both in a full flight.
const end = ticks.endCause
  ? createFlightEnd(root, ticks.endCause, body.name, ship.integrity, 'sol', {
      retry: () => dispatch({ type: 'new', mode: 'sol', seed: 1708 }),
      load: (mode) => dispatch({ type: 'resumeVoyage', mode }),
      start: () => dispatch({ type: 'panel', panel: 'menu' }),
    })
  : undefined
end?.update(
  [
    { mode: 'sol', seed: 1708, revision: 2, time: 1000 },
    { mode: 'unknown', seed: null, revision: 0, time: null },
    { mode: 'sandbox', seed: 11, revision: 1, time: 2000 },
  ],
  false,
  '',
)
const instruments = {
  actions,
  air,
  state,
  render,
  firing(active: boolean) {
    lesson = active
      ? {
          stage: 'firing',
          action: 'abortBurn',
          title: 'Engines firing',
          reason: 'Δv left is the speed change still to come. Abort stops thrust.',
          adjustment: undefined,
          values: { radius: 0, seconds: 0, before: 0, predicted: 0, actual: 0 },
        }
      : 'offer'
    render()
  },
  vacuum() {
    Object.assign(air, {
      bodyId: null,
      density: 0,
      speed: 0,
      pressurePa: 0,
      dynamicPa: 0,
      dissipationW: 0,
    })
    render()
  },
  phase(p: BurnPhase | null) {
    phase = p
    render()
  },
  keys: () => input.stats().keys,
  fault(value: boolean) {
    fault = value
    render()
  },
  step() {
    ticks.tick(1 / 60, 0)
    ticks.present(0.5)
    render()
    return { air: ticks.entry.sample(), state: ticks.entry.read(), paused: ticks.current().paused }
  },
  measure() {
    const watch = new MutationObserver(() => {})
    watch.observe(document.querySelector('.entryBlock')!, {
      childList: true,
      attributes: true,
      subtree: true,
      characterData: true,
    })
    const start = performance.now()
    for (let i = 0; i < 3600; i++) render()
    const elapsed = performance.now() - start
    const mutations = watch.takeRecords().length
    watch.disconnect()
    return { elapsed, mutations, stats: hud.stats() }
  },
  dispose() {
    const stale = document.querySelector<HTMLButtonElement>('.entry')!
    const before = reads
    end?.dispose()
    hud.dispose()
    render()
    stale.click()
    ticks.dispose()
    input.dispose()
    return reads - before
  },
}
Object.assign(window, { instruments })
declare global {
  interface Window {
    instruments: typeof instruments
  }
}
