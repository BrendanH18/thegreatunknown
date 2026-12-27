/// <reference types="vite/client" />
import { createInput, defaultSettings } from '../../src/core'
import type { Action, BurnStatus, Flight, Session } from '../../src/core/contracts'
import { createProgression } from '../../src/game'
import { createDynamics } from '../../src/physics'
import { createShip } from '../../src/ship'
import { createHud } from '../../src/ui'
import { solarSystem } from '../../src/universe'

// Stationary Sol snapshot. Only show supplied flight states and record HUD/input
// actions. The camera, flight log response and burn execution belong to flight.
const { presentation } = createDynamics(solarSystem(), { height: () => 0 })
presentation.sample(0)
const { sources } = presentation
const body = (id: string | null) => sources.find((s) => s.body.id === id) ?? null
const primary = body('earth')!
const radius = primary.body.radius + 400000
const settings = defaultSettings()
const params = new URLSearchParams(location.search)
if (params.has('safe')) settings.palette = 'colorblind'
settings.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const flight: Flight = {
  primary,
  sources,
  target: body('moon'),
  ship: createShip('earth', {
    position: { x: radius, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(primary.body.mu / radius), z: 0 },
  }),
  time: 0,
  paused: params.has('paused'),
  rails: false,
  warp: 1,
  altitude: 400000,
  density: 0,
  orbit: { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 },
  nodes: [],
  trajectory: null,
  controls: { pitch: 0, yaw: 0, roll: 0, lift: 0, strafe: 0, surge: 0, throttle: 0 },
}
let session: Session = {
  flight,
  panel: 'flight',
  view: 'cockpit',
  message: '',
  settings,
  debug: null,
  journal: createProgression('sol', 808).journal,
  scanProgress: 0,
}
const canvas = document.querySelector('canvas')!
const actions: Action[] = []
function dispatch(action: Action) {
  actions.push(action)
  if (action.type === 'target') select(action.id)
}
function select(id: string | null) {
  session = { ...session, message: '', flight: { ...session.flight, target: body(id) } }
  hud.update(session)
}
const input = createInput(canvas, dispatch, settings)
const root = document.querySelector('main')!
const hud = params.has('journeys') ? createHud(root, dispatch, true) : createHud(root, dispatch)
hud.update(session)
canvas.focus()
const fixture = {
  actions,
  select,
  replaceTargets(ids: string[], selected: string, name: string) {
    const discoveries = [{ bodyId: selected, name, time: 0, first: true }]
    session = {
      ...session,
      flight: { ...flight, sources: ids.map((id) => body(id)!), target: body(selected) },
      journal: { ...session.journal, discoveries },
    }
    hud.update(session)
  },
  keys: () => input.stats().keys,
  read() {
    const controls = { ...flight.controls }
    input.read(controls)
    return controls
  },
  burn(message = '') {
    const guidance: BurnStatus = {
      phase: 'burning',
      requested: 120,
      ignition: 0,
      duration: 12,
      mainKg: 16,
      error: 72,
      axial: 72,
      pointing: 0.01,
      spin: 0,
    }
    session = { ...session, message, planner: { state: 'idle', reason: '', impulses: 0, guidance } }
    hud.update(session)
  },
}
Object.assign(window, { targetView: fixture })
export type TargetView = typeof fixture
window.addEventListener('pagehide', () => {
  hud.dispose()
  input.dispose()
})
