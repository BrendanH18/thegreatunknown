import { defaultSettings } from '../../src/core'
import { arrive } from '../../src/flight/arrival'
import { createTicks } from '../../src/flight/ticks'
import { createEventLog, createProgression } from '../../src/game'
import { serviceSandbox } from '../../src/game/sandbox'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { createHud } from '../../src/ui'
import { solarSystem } from '../../src/universe'

// A detached Sandbox session. Exercise the numerical owner and present
// an accepted refuel result without adding a service command to flight.
const sol = solarSystem()
const { time, ship } = arrive(
  sol.bodies.find((b) => b.id === 'earth')!,
  false,
)
const step = () => createOrbitStepper(sol, { height: () => 0 })
const game = createProgression('sandbox', 1908)
const { journal } = game
const { engine, shield } = journal.upgrades
const ticks = createTicks(ship, time, step(), step(), createPilot(), engine)
const log = createEventLog({ time, systemId: 'sun' })
const settings = defaultSettings()
const root = document.querySelector('main')!
const hud = createHud(root, () => {}, true, undefined, undefined, ticks.entry)
function draw(flight = ticks.current(), message = '') {
  hud.update({
    flight,
    message,
    journal,
    settings,
    view: 'chase',
    panel: 'flight',
    scanProgress: 0,
    debug: null,
  })
  return root.querySelector('.fuel')!.textContent
}
const compact = {
  burn() {
    ticks.nav.controls.throttle = 1
    for (let i = 0; i < 120; i++) ticks.tick(1 / 60, engine, shield)
    ticks.nav.controls.throttle = 0
    ticks.pause(true)
    draw()
    return ship.fuel
  },
  refuel() {
    ticks.pause(false)
    const f = ticks.current()
    game.advance(f, 0)
    log.observe('sun', f, journal)
    const voyage = log.snapshot({
      version: 1,
      generatorVersion: 1,
      time: f.time,
      ship,
      system: sol.star,
      journal,
      targetId: 'earth',
      nodes: [],
    })
    const thermal = ticks.entry.read()
    const { temperatureK, shieldKg } = thermal
    const result = serviceSandbox(
      'refuel',
      { version: 3, voyage, temperatureK, shieldKg },
      {
        mode: 'sandbox',
        authority: { mode: 'sandbox', seed: 1908, generatorVersion: 1, homeId: 'sun' },
        flight: f,
        journal,
        system: sol.star,
        thermal,
        isolated: false,
        committed: true,
        pending: false,
        guidance: false,
        scanning: false,
      },
    )
    if (!result.accepted) throw Error(result.message)
    const frozen = { ...f, paused: true }
    draw(frozen)
    const near = draw({ ...frozen, ship: { ...ship, fuel: 0.25 } })
    const empty = draw({ ...frozen, ship: { ...ship, fuel: 0 } })
    const full = draw({ ...frozen, ship: result.record.voyage.snapshot.ship }, result.message)
    return { near, empty, full }
  },
  idle() {
    const fuel = root.querySelector<HTMLElement>('.fuel')!
    const watcher = new MutationObserver(() => {})
    watcher.observe(fuel, { subtree: true, childList: true, attributes: true, characterData: true })
    const session = {
      flight: ticks.current(),
      journal,
      settings,
      view: 'chase',
      panel: 'flight',
      message: '',
      scanProgress: 0,
      debug: null,
    } as const
    const size = fuel.offsetWidth
    const start = performance.now()
    for (let i = 0; i < 3600; i++) hud.update(session)
    const elapsed = performance.now() - start
    const check = performance.now()
    let stable = true
    // Include a synchronous size read in a second series to expose layout
    // invalidation. Production updates never need a layout read for mass.
    for (let i = 0; i < 3600; i++) {
      hud.update(session)
      if (fuel.offsetWidth !== size) stable = false
    }
    const withLayout = performance.now() - check
    const mutations = watcher.takeRecords().length
    watcher.disconnect()
    return { elapsed, withLayout, stable, mutations }
  },
}
draw()
Object.assign(window, { compact })
declare global {
  interface Window {
    compact: typeof compact
  }
}
window.addEventListener(
  'pagehide',
  () => {
    hud.dispose()
    log.dispose()
    game.dispose()
    ticks.dispose()
  },
  { once: true },
)
