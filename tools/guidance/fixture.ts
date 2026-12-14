/// <reference types="vite/client" />
import type {
  Action,
  Burn,
  BurnGuidance,
  BurnPhase,
  Panel,
  PlanningDisplay,
  Trajectory,
} from '../../src/core/contracts'
import { createInput, defaultSettings } from '../../src/core'
import { createDynamics, describe } from '../../src/physics'
import { createBurnGuidance, createPilot, createShip } from '../../src/ship'
import { createProgression } from '../../src/game'
import { solarSystem } from '../../src/universe'
import { createHud } from '../../src/ui'

// Boat-only presentation harness. Real Sol projections and W6 attitude,
// timing and fuel. Hold translation fixed during the sampled burn phases.
const dynamics = createDynamics(solarSystem(), { height: () => 0 })
const { sources } = dynamics.presentation
const primary = sources.find((s) => s.body.id === 'earth')!
const radius = primary.body.radius + 400000
const epoch = 21074220
dynamics.presentation.sample(epoch)
const initial = () =>
  createShip('earth', {
    position: { x: radius, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(primary.body.mu / radius), z: 0 },
  })
const flight = {
  primary,
  sources,
  target: sources.find((s) => s.body.id === 'moon')!,
  ship: initial(),
  time: epoch,
  paused: false,
  rails: false,
  warp: 1,
  altitude: 400000,
  density: 0,
  orbit: { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 },
  nodes: [] as readonly Burn[],
  trajectory: null as Trajectory | null,
  controls: { pitch: 0, yaw: 0, roll: 0, lift: 0, strafe: 0, surge: 0, throttle: 0 },
}
describe(flight.ship, primary.body.mu, flight.orbit)
const pilot = createPilot()
const game = createProgression('sol', 608)
const session = {
  flight,
  panel: 'flight' as Panel,
  view: 'chase' as const,
  message: '',
  planner: { state: 'idle', reason: '', impulses: 0, guidance: null } as PlanningDisplay,
  settings: defaultSettings(),
  debug: null,
  journal: game.journal,
  scanProgress: 0,
}
const canvas = document.querySelector('canvas')!
const actions: Action[] = []
let burn: BurnGuidance | undefined
function forecast(fail = false) {
  if (fail) {
    session.planner = {
      state: 'error',
      reason: 'Invalid impulse basis',
      impulses: 0,
      guidance: null,
    }
    return
  }
  flight.trajectory = dynamics.predict(flight.ship, 'earth', epoch, 'moon', flight.nodes)
  const stats = dynamics.stats()
  const partial = stats.predictionEnd === 'surface'
  session.planner = {
    state: partial ? 'truncated' : 'ready',
    reason: partial ? 'Surface contact' : '',
    impulses: Number(stats.predictionBurns),
    guidance: null,
  }
}
function pending(nodes: readonly Burn[]) {
  flight.nodes = nodes
  flight.trajectory = null
  session.planner = { state: 'computing', reason: '', impulses: 0, guidance: null }
}
function finish(reason: string) {
  session.message = 'Burn ' + reason + ' · ' + burn!.stats().error.toFixed(2) + ' m/s remaining'
  burn = undefined
  flight.ship.hold = 'manual'
  flight.controls.throttle = 0
  flight.nodes = []
  session.planner = { state: 'idle', reason: '', impulses: 0, guidance: null }
}
function advance(phase: BurnPhase, steps = 0) {
  if (flight.paused) return
  const ship = flight.ship
  for (let i = 0; i < 5000 && burn; i++) {
    const trial = burn.plan(flight.time, 1 / 60, 0)
    if (trial) {
      const profile = pilot.plan(ship, trial.controls, trial.target, 0, null)
      burn.accept(profile, trial.seconds)
      pilot.commit(ship, trial.seconds)
      flight.controls.throttle = trial.controls.throttle
      flight.time += trial.seconds
    }
    const status = burn.stats()
    if (!trial || status.phase === 'complete') return finish(status.phase)
    if (status.phase === phase && steps-- <= 0) return
  }
  throw Error('Phase not reached')
}
function dispatch(action: Action) {
  actions.push(action)
  if (action.type === 'panel') {
    session.panel = action.panel
    flight.paused = action.panel === 'orbit'
    if (flight.paused) {
      flight.ship = initial()
      flight.time = epoch
      session.message = ''
      pending([])
    }
  }
  if (action.type === 'burn') pending(action.nodes)
  if (action.type === 'pause') flight.paused = !flight.paused
  if (action.type === 'execute') {
    const node = flight.nodes[0]!
    const before = flight.trajectory!.points.find((p) => p.time === node.time)!
    flight.ship.hold = 'target'
    burn = createBurnGuidance(flight.ship, node, before, 0)
    flight.paused = false
    flight.trajectory = null
    session.panel = 'flight'
    session.planner = { state: 'idle', reason: '', impulses: 0, guidance: burn.stats() }
    advance('aligning', 60)
  }
  if (burn && (action.type === 'abortBurn' || (action.type === 'control' && action.value))) {
    burn.cancel()
    finish(action.type === 'abortBurn' ? 'aborted' : 'interrupted by pilot')
  }
}
const hud = createHud(document.querySelector('main')!, dispatch)
const input = createInput(canvas, dispatch, session.settings)
let previous: Panel | undefined
const timings: number[] = []
function draw() {
  const sample = hud.stats().samples
  const start = performance.now()
  hud.update(session)
  const ms = performance.now() - start
  if (burn && sample !== hud.stats().samples) timings.push(ms)
  if (previous !== session.panel && session.panel === 'flight') canvas.focus()
  previous = session.panel
  requestAnimationFrame(draw)
}
Object.assign(window, { fixture: { session, actions, forecast, advance, timings } })
addEventListener('pagehide', () => {
  hud.dispose()
  input.dispose()
  pilot.dispose()
  dynamics.dispose()
  game.dispose()
})
draw()
