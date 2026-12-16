import { createInput, defaultSettings } from '../../src/core'
import type { Action } from '../../src/core/contracts'
import { createActions } from '../../src/flight/actions'
import { arrive } from '../../src/flight/arrival'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createForecast, createOrbitStepper } from '../../src/physics'
import { surface } from '../../src/planet'
import { createPilot } from '../../src/ship'
import { createHud } from '../../src/ui'
import { solarSystem } from '../../src/universe'

const system = solarSystem()
const { ship, time } = arrive(
  system.bodies.find((b) => b.id === 'earth')!,
  false,
)
const { dynamics, beginPrediction } = createForecast(system, surface)
const ticks = createTicks(
  ship,
  time,
  dynamics,
  createOrbitStepper(system, surface),
  createPilot(),
  0,
  beginPrediction,
)
const game = createProgression('sol', 1808)
const canvas = document.querySelector('canvas')!
const settings = defaultSettings()
const input = createInput(canvas, dispatch, settings)
const player = createActions(ticks, {
  input,
  game,
  settings,
  isolated: false,
  audio: { async unlock() {}, update() {}, cue() {}, dispose() {}, stats: () => ({}) },
  store: () => true,
  focus: () => canvas.focus(),
  diagnostics: () => ({}),
})
const actions: Action[] = []
const hud = createHud(
  document.querySelector('main')!,
  dispatch,
  true,
  undefined,
  undefined,
  ticks.entry,
)
let release = 0
let stopMs: number | null = null
document.addEventListener(
  'pointerup',
  (e) => {
    if ((e.target as Element).closest('.abort')) release = performance.now()
  },
  true,
)
function dispatch(action: Action) {
  actions.push(action)
  player.dispatch(action)
  if (action.type === 'abortBurn' && !ticks.planning.display.guidance)
    stopMs = performance.now() - release
}

// Use the normal paused forecast, edit and execute path. Each subsequent
// simulation step is explicitly requested, independent of browser latency.
const params = new URLSearchParams(location.search)
if (!params.has('survey')) {
  player.dispatch({ type: 'panel', panel: 'orbit' })
  player.dispatch({
    type: 'burn',
    nodes: [{ time: time + 60, prograde: 25, normal: 0, radial: 0 }],
  })
  for (let i = 0; i < 2000 && ticks.planning.display.state === 'computing'; i++)
    player.present(1, 0)
  player.dispatch({ type: 'execute' })
  if (!ticks.planning.display.guidance) throw Error('Failed to arm')
  if (!params.has('armed')) for (let i = 0; i < 3600; i++) player.step(1 / 60)
}
function read(steps = 0) {
  for (let i = 0; i < steps; i++) player.step(1 / 60)
  const session = player.present(1, steps / 60)
  hud.update(session)
  return {
    phase: session.planner?.guidance?.phase ?? null,
    stopMs,
    throttle: ticks.nav.controls.throttle,
    fuel: ship.fuel,
    time: session.flight.time,
    nodes: session.flight.nodes.length,
    actions,
    resources: game.journal.resources,
    scanning: game.stats().scanning,
    message: session.message,
    dragging: input.stats().dragging,
    focus: document.activeElement?.id,
  }
}
const proof = {
  read,
  target(id: string | null) {
    player.dispatch({ type: 'target', id })
    return read()
  },
  dispose() {
    hud.dispose()
    player.dispose()
  },
}
canvas.focus()
read()
Object.assign(window, { proof })
window.addEventListener('pagehide', proof.dispose, { once: true })
declare global {
  interface Window {
    proof: typeof proof
  }
}
