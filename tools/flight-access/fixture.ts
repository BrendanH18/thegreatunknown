/// <reference types="vite/client" />
// Exercise the panel boundary with an Earth insertion and a memory-only Sol slot.
// Flight state stays stationary. This fixture neither saves nor replaces a live ship.
import { createInput, defaultSettings } from '../../src/core'
import type { Action, BurnStatus, FlightMenu, Session } from '../../src/core/contracts'
import { createTicks } from '../../src/flight/ticks'
import { createProgression, indexRecords } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot, createShip } from '../../src/ship'
import { createFlightMenu, createHud, createJournal } from '../../src/ui'
import { solarSystem } from '../../src/universe'

const params = new URLSearchParams(location.search)
const root = document.querySelector('main')!
const canvas = document.querySelector('canvas')!
const settings = defaultSettings()
if (params.has('safe')) settings.palette = 'colorblind'
if (params.has('swap')) {
  settings.bindings.orbit = 'KeyN'
  settings.bindings.system = 'KeyM'
}
const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const radius = earth.radius + 400000
const ship = createShip(earth.id, {
  position: { x: radius, y: 0, z: 0 },
  velocity: { x: 0, y: Math.sqrt(earth.mu / radius), z: 0 },
})
const stepper = () => createOrbitStepper(sol, { height: () => 0 })
const ticks = createTicks(ship, 21074220, stepper(), stepper(), createPilot(), 0)
let game = createProgression('sol', 42)
game.act({ type: 'scan' }, ticks.current())
game.advance(ticks.current(), 4)
game.act({ type: 'collect' }, ticks.current())
game.act({ type: 'rename', id: earth.id, name: 'Home' }, ticks.current())
const saved = structuredClone(game.journal)
const actions: Action[] = []
let menu: FlightMenu | undefined
let journal: ReturnType<typeof createJournal> | undefined
let session: Session = {
  panel: 'flight',
  settings,
  flight: ticks.current(),
  view: 'chase',
  message: '',
  debug: null,
  journal: game.journal,
  scanProgress: 0,
}
const input = createInput(canvas, dispatch, settings)
const hud = params.has('default')
  ? createHud(root, dispatch)
  : createHud(root, dispatch, !params.has('isolated'))

function close() {
  menu?.dispose()
  journal?.dispose()
  menu = journal = undefined
  session = { ...session, panel: 'flight', journal: game.journal }
  input.rebind(settings.bindings)
  canvas.focus()
}
function displayJournal(notice = '') {
  if (session.panel !== 'codex' && session.panel !== 'upgrades') return
  journal ??= createJournal(root, dispatch)
  journal.update({
    records: indexRecords(game.journal),
    resolve: async (id) => (id === earth.id ? { body: earth } : null),
    panel: session.panel,
    notice,
  })
}
function dispatch(action: Action) {
  actions.push(action)
  switch (action.type) {
    case 'panel':
      if (action.panel === 'flight') close()
      else if (action.panel === 'menu' || action.panel === 'codex' || action.panel === 'upgrades') {
        session = { ...session, panel: action.panel }
        hud.update(session)
        if (action.panel === 'menu') {
          menu = createFlightMenu(root, dispatch)
          menu.update({
            mode: game.journal.mode,
            seed: game.journal.seed,
            slots: [{ mode: 'sol', revision: 1, seed: saved.seed, time: ticks.current().time }],
            busy: false,
            canSave: false,
            canTravel: false,
            notice: '',
          })
        } else displayJournal()
      }
      break
    case 'new':
    case 'resumeVoyage':
      game.dispose()
      game =
        action.type === 'new'
          ? createProgression(action.mode, action.seed)
          : createProgression('sol', saved.seed, saved)
      close()
      break
    case 'rename':
    case 'upgrade':
      displayJournal(game.act(action, ticks.current()).message)
      break
    case 'cycleView':
      session = { ...session, view: session.view === 'chase' ? 'cockpit' : 'chase' }
      break
    case 'debug':
      session = {
        ...session,
        debug: session.debug ? null : { hud: hud.stats(), input: input.stats() },
      }
      break
    case 'abortBurn':
      session = { ...session, planner: { state: 'idle', reason: '', impulses: 0, guidance: null } }
      break
  }
  hud.update(session)
}
const fixture = {
  actions,
  state: () => ({ keys: input.stats().keys, debug: session.debug, samples: hud.stats().samples }),
  burn() {
    const guidance: BurnStatus = {
      phase: 'burning',
      requested: 120,
      ignition: session.flight.time,
      duration: 12,
      mainKg: 16,
      error: 72,
      axial: 72,
      pointing: 0.01,
      spin: 0,
    }
    session = { ...session, planner: { state: 'idle', reason: '', impulses: 0, guidance } }
    hud.update(session)
  },
  measure() {
    const before = hud.stats().samples
    const start = performance.now()
    for (let i = 0; i < 3600; i++) hud.update(session)
    return { idle3600Ms: performance.now() - start, before, after: hud.stats().samples }
  },
}
Object.assign(window, { access: fixture })
export type AccessFixture = typeof fixture
canvas.focus()
let frame = 0
function refresh() {
  hud.update(session)
  frame = requestAnimationFrame(refresh)
}
refresh()
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frame)
  menu?.dispose()
  journal?.dispose()
  hud.dispose()
  game.dispose()
  input.dispose()
  ticks.dispose()
})
