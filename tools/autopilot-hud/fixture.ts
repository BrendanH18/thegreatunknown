/// <reference types="vite/client" />
import { createInput, defaultSettings } from '../../src/core'
import type {
  Action,
  AutopilotDisplay,
  BurnPhase,
  BurnStatus,
  Flight,
  Session,
} from '../../src/core/contracts'
import { createProgression } from '../../src/game'
import { createDynamics } from '../../src/physics'
import { createShip } from '../../src/ship'
import { createHud } from '../../src/ui'
import { solarSystem } from '../../src/universe'

// Stationary Earth orbit. Supplies the autopilot display the flight computer
// would publish and records what the HUD dispatches. Nothing flies here.
const { presentation } = createDynamics(solarSystem(), { height: () => 0 })
presentation.sample(0)
const { sources } = presentation
const primary = sources.find((s) => s.body.id === 'earth')!
const radius = primary.body.radius + 400000
const flight: Flight = {
  primary,
  sources,
  target: sources.find((s) => s.body.id === 'moon')!,
  ship: createShip('earth', {
    position: { x: radius, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(primary.body.mu / radius), z: 0 },
  }),
  time: 1000,
  paused: false,
  rails: false,
  warp: 1,
  altitude: 400000,
  density: 0,
  orbit: { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 },
  nodes: [],
  trajectory: null,
  controls: { pitch: 0, yaw: 0, roll: 0, lift: 0, strafe: 0, surge: 0, throttle: 0 },
}
// Reused in place, as the flight computer does.
const display: { -readonly [K in keyof AutopilotDisplay]: AutopilotDisplay[K] } = {
  engaged: false,
  request: null,
  title: '',
  phase: 'idle',
  label: '',
  until: null,
  steering: null,
  cap: 100_000,
  draft: null,
}
const settings = defaultSettings()
let session: Session = {
  flight,
  autopilot: display,
  panel: 'flight',
  view: 'chase',
  message: '',
  settings,
  debug: null,
  journal: createProgression('sol', 808).journal,
  scanProgress: 0,
}
const canvas = document.querySelector('canvas')!
const actions: Action[] = []
const input = createInput(canvas, (action) => actions.push(action), settings)
const hud = createHud(document.querySelector('main')!, (action) => actions.push(action), true)
function show(changes: Partial<Session> = {}, flightChanges: Partial<Flight> = {}) {
  session = { ...session, ...changes, flight: { ...session.flight, ...flightChanges } }
  hud.update(session)
}
function guidance(phase: BurnPhase): BurnStatus {
  return {
    phase,
    requested: 3120,
    ignition: session.flight.time + 64.2,
    duration: 148.2,
    mainKg: 900,
    error: 3012.25,
    axial: 72,
    pointing: 0.01,
    spin: 0,
  }
}
const fixture = {
  actions,
  alignWithoutTarget() {
    show({}, { target: null, ship: { ...session.flight.ship, hold: 'target' } })
  },
  /** The flight computer engages or moves to another leg. */
  engage(phase: AutopilotDisplay['phase'], label = 'Capture at Moon', until: number | null = null) {
    Object.assign(display, {
      engaged: true,
      request: { program: 'transfer', targetId: 'moon' },
      title: 'Fly to Moon',
      phase,
      label,
      until,
      steering:
        phase === 'steering'
          ? { phase: 'Braking', clearance: 15230, vertical: -142.7, lateral: 1634.2 }
          : null,
    })
    show()
  },
  disengage() {
    Object.assign(display, { engaged: false, phase: 'idle', steering: null })
    show()
  },
  burn(phase: BurnPhase | null) {
    show({
      planner: {
        state: 'idle',
        reason: '',
        impulses: 0,
        guidance: phase && guidance(phase),
      },
    })
  },
  advance(seconds: number, warp = session.flight.warp) {
    show({}, { time: session.flight.time + seconds, warp })
  },
}
Object.assign(window, { autopilotHud: fixture })
export type AutopilotHud = typeof fixture
canvas.focus()
// The flight presents every frame. The HUD decides what to rewrite.
let frame = 0
function refresh() {
  hud.update(session)
  frame = requestAnimationFrame(refresh)
}
refresh()
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frame)
  hud.dispose()
  input.dispose()
})
