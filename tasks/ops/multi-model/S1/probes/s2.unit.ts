// Sandbox only: copied to ~/tgu/tests/s1.test.ts. Prints what the pilot is told and what the ship does.
import { it, onTestFinished } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { inner, norm, vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { missionHint } from '../src/game/missionBrief'
import { quoteJump } from '../src/game/jump'

const system = solarSystem()
const map = createLandingMap(flightSurface(1))
function hover(id: string, gap: number, vz: number, fuel = 12000, longitude = 112) {
  const body = system.bodies.find((b) => b.id === id)!
  const { height } = map.inspect(body, { latitude: 15, longitude })
  const lat = (15 * Math.PI) / 180, lon = (longitude * Math.PI) / 180
  const up = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const frame = { id: body.id, parent: null, position: vec(), velocity: vec() }
  const pose = { position: vec(0, 0, 8 + gap), velocity: vec(0, 0, vz), angularVelocity: vec(), attitude: { x: 0, y: 1, z: 0, w: 0 } }
  const ship = createShip(body.id, pose); ship.fuel = fuel
  createLocalPose(body, frame, 0, up, height, arrivalTime).toInertial(pose, ship)
  return ship
}
function fly(ship: ReturnType<typeof createShip>, name: string, practice = true) {
  const { t, play, close } = openJourney(system, 1, 'sandbox', { ship, time: arrivalTime, ...(practice && { map, practice }) } as never)
  onTestFinished(close)
  const alert = createFlightAlert(); let last = ''; let n = 0
  const at = () => { const p = ship.position; const f = t.current(); return `${(f.clearance ?? 0).toFixed(1)} m, ${(inner(p, ship.velocity) / norm(p)).toFixed(1)} m/s up, ${norm(ship.velocity).toFixed(0)} m/s, fuel ${ship.fuel.toFixed(0)}, thr ${t.nav.controls.throttle.toFixed(2)}, warp ${t.nav.warp}` }
  async function step(ticks: number, stop?: () => boolean) {
    for (let i = 0; i < ticks && !t.endCause && !stop?.(); i++) {
      play.step(1 / 60); n++
      if (t.landing?.view()?.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      const s = play.present(1, 1 / 60)
      if (n % 6 === 0) { const g = t.landing?.view(); const a = alert(s, false, g as never); const line = [a.warning, a.message, 'who=' + (play.helm?.().who ?? '-'), g?.mode, g?.phase, g?.message].join(' | '); if (line !== last) console.log(`${name} t=${(n / 60).toFixed(1)} [${at()}] ${line}`); last = line }
    }
    if (t.endCause) console.log(name, 'END', t.endCause, at())
  }
  return { t, play, ship, step, at }
}
const thrust = (f: ReturnType<typeof fly>, value: number) => f.play.dispatch({ type: 'control', axis: 'throttle', value })


const quiet = async (f: ReturnType<typeof fly>, n: number, stop?: () => boolean) => { const l = console.log; console.log = () => {}; await f.step(n, stop); console.log = l }
const say = (f: ReturnType<typeof fly>) => `${f.play.read().message} || deck: ${f.play.landingHint?.()}`
const star = { id: 'x', name: 'X', position: { x: 1, y: 0, z: 0 }, spectralClass: 'G', absoluteMagnitude: 5, mass: 1, temperature: 5000 } as never
/** Every way to ask for a burn, the autopilot, warp or a jump, and the answer. */
async function ask(f: ReturnType<typeof fly>, name: string) {
  const o = (k: string) => console.log(name, k, '->', say(f), '| assisted', f.t.landing?.assisted)
  f.play.dispatch({ type: 'execute' }); await quiet(f, 2); o('Execute in flight')
  f.play.dispatch({ type: 'panel', panel: 'orbit' }); const now = f.t.current().time; f.play.dispatch({ type: 'burn', nodes: [{ time: now + 600, prograde: 5, normal: 0, radial: 0 }] }); o('Add in Orbit')
  f.play.dispatch({ type: 'execute' }); o('Execute in Orbit'); f.play.dispatch({ type: 'panel', panel: 'flight' })
  f.play.dispatch({ type: 'panel', panel: 'autopilot' }); f.play.dispatch({ type: 'engage', request: { kind: 'altitude', altitude: 100000 } } as never); o('Engage'); f.play.dispatch({ type: 'panel', panel: 'flight' })
  await quiet(f, 2); f.play.dispatch({ type: 'faster' }); await quiet(f, 1); o('Warp'); f.play.dispatch({ type: 'slower' })
  try { console.log(name, 'Jump ->', quoteJump(star, { ...f.play.read().journal, upgrades: { engine: 1, jump: 1, sensors: 1 }, visited: [], cooldown: 0 } as never, f.t.current()).blocked) } catch (e) { console.log(name, 'Jump err', (e as Error).message) }
}
it('A asks in each mode', async () => {
  for (const mode of ['rate', 'level', 'approach', 'trim', 'manual']) {
    const f = fly(hover('moon', 25, 0), mode); f.t.landing!.command({ type: 'mode', mode: 'rate' }); await quiet(f, 60)
    if (mode === 'trim') f.t.landing!.command({ type: 'mode', mode: 'manual' }); else if (mode === 'manual') f.t.landing!.command({ type: 'cut' }); else f.t.landing!.command({ type: 'mode', mode: mode as 'rate' }); await quiet(f, 12); await ask(f, 'A ' + mode + ' [' + f.at() + ']'); if (mode !== 'manual') { await quiet(f, 600); console.log('A', mode, 'after 10 s', f.at(), f.t.endCause) }
  }
}, 60000)
it('B warp prompts go stale', async () => {
  for (const next of ['rate', 'level', 'approach']) {
    const f = fly(hover('moon', 400, -5), 'B'); f.t.landing!.command({ type: 'cut' }); await quiet(f, 6); f.play.dispatch({ type: 'faster' }); await quiet(f, 6); console.log('B prompt', next, say(f)); f.t.landing!.command({ type: 'mode', mode: next as 'rate' }); await quiet(f, 6); console.log('B then', next, say(f))
    f.t.landing!.command({ type: 'cut' }); await quiet(f, 3); thrust(f, 1); await quiet(f, 3); f.play.dispatch({ type: 'faster' }); await quiet(f, 3); console.log('B under thrust', say(f), f.t.nav.warp); f.play.dispatch({ type: 'faster' }); await quiet(f, 3); thrust(f, 0); await quiet(f, 3); console.log('B released', say(f)); f.play.dispatch({ type: 'faster' }); await quiet(f, 2); const a = say(f); f.play.dispatch({ type: 'faster' }); await quiet(f, 2); console.log('B press 1', a, '| press 2', f.t.nav.warp, say(f))
  }
}, 60000)
it('C autopilot-flown Approach', async () => {
  const ship = circularStart(system.bodies.find((b) => b.id === 'moon')!, arrivalTime, 104000, 20, 40, 70); ship.fuel = 18000
  const f = fly(ship, 'C', false); const land = f.t.landing!; land.command({ type: 'toggle' }); land.command({ type: 'mode', mode: 'approach' })
  await quiet(f, 60 * 900, () => !!f.t.autopilot?.engaged)
  let last = ''
  for (let i = 0; i < 1500 && !f.t.endCause; i++) { await quiet(f, 60); const p = f.play.landingHint?.(); f.play.dispatch({ type: 'execute' }); const m = f.play.read().message; const k = m + '|busy ' + f.t.autopilot?.busy + '|assisted ' + land.assisted + '|' + land.view()?.mode; if (k !== last) console.log('C', f.at(), k, '| Pe km', ((f.t.current().orbit.periapsis - 1737400) / 1000).toFixed(1)); last = k; if (/Hover/.test(land.view()?.message ?? '')) break; void p }
}, 90000)
it('D what disengaging costs', async () => {
  for (const gap of [3000, 1000, 300, 60]) {
    const ship = circularStart(system.bodies.find((b) => b.id === 'moon')!, arrivalTime, 104000, 20, 40, 70); ship.fuel = 18000
    const f = fly(ship, 'D', false); const land = f.t.landing!; land.command({ type: 'toggle' }); land.command({ type: 'mode', mode: 'approach' }); await quiet(f, 60 * 900, () => !!f.t.autopilot?.engaged)
    await quiet(f, 60 * 9000, () => (land.view()?.reading.gap ?? 1e9) < gap); const at = f.at(), busy = f.t.autopilot?.busy; f.play.dispatch({ type: 'disengage' }); await quiet(f, 2); const m = say(f); let n = 0; await quiet(f, 60 * 400, () => (n++, false)); console.log('D', gap, at, 'busy', busy, '->', m, '| ends after', (n / 60).toFixed(0), 's', f.t.endCause)
  }
}, 100000)
it('E small moons with no room for To orbit', async () => {
  for (const [bodyId, latitude, up] of [['deimos', 15, 3], ['phobos', 15, 3], ['enceladus', -30, 10], ['mimas', 15, 10]] as const) {
    const site = { latitude, longitude: 0 }; let start; try { start = await nearSurfaceStart(system, 1, { bodyId, site }, undefined, new AbortController().signal) } catch (e) { console.log('E', bodyId, (e as Error).message); continue }
    const { t, play, ship, close } = openJourney(system, 1, 'sol', start); onTestFinished(close); const deck = t.landing!
    const until = async (done: () => boolean, s: number) => { for (let i = 0; i < 60 * s && !done() && !t.endCause; i++) { play.step(1 / 60); if (!t.stats().accepted && deck.local) { await new Promise<void>((r) => setImmediate(r)); continue } play.present(1, 1 / 60) } }
    deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 }); await until(() => ship.landed, 500); ship.fuel = 18000; deck.command({ type: 'launch' }); await until(() => deck.view()!.reading.gap >= 6, 10)
    deck.command({ type: 'mode', mode: 'ascent' }); await until(() => deck.view()?.phase !== 'preparing', 2); console.log('E', bodyId, 'To orbit:', deck.view()?.mode, deck.view()?.refused, deck.view()?.message)
    if (up !== 3) deck.command({ type: 'rate', vertical: up, east: 0, north: 0 }); await until(() => deck.view()!.reading.gap >= 60, 60); deck.command({ type: 'close' }); await until(() => false, 1)
    play.dispatch({ type: 'panel', panel: 'orbit' }); play.dispatch({ type: 'burn', nodes: [{ time: t.current().time + 300, prograde: 3, normal: 0, radial: 0 }] }); console.log('E', bodyId, 'Add burn ->', play.read().message, '| nodes', t.nav.nodes.length, 'assisted', deck.assisted); play.dispatch({ type: 'panel', panel: 'flight' })
    await until(() => (t.current().clearance ?? 0) > 3000, 900); play.dispatch({ type: 'panel', panel: 'orbit' }); play.dispatch({ type: 'burn', nodes: [{ time: t.current().time + 300, prograde: 3, normal: 0, radial: 0 }] }); console.log('E', bodyId, 'higher', (t.current().clearance ?? 0).toFixed(0), 'm, thr', t.nav.controls.throttle.toFixed(3), 'Add burn ->', play.read().message, '| nodes', t.nav.nodes.length)
    play.dispatch({ type: 'panel', panel: 'flight' }); deck.command({ type: 'cut' }); play.dispatch({ type: 'panel', panel: 'orbit' }); play.dispatch({ type: 'burn', nodes: [{ time: t.current().time + 300, prograde: 3, normal: 0, radial: 0 }] }); console.log('E', bodyId, 'after Cut ->', play.read().message, '| nodes', t.nav.nodes.length, t.endCause)
  }
}, 100000)

it('F two bearings from the pads, guide against log', async () => {
  for (const [bodyId, latitude] of [['deimos', 15], ['enceladus', -30], ['mimas', 15]] as const) {
    const start = await nearSurfaceStart(system, 1, { bodyId, site: { latitude, longitude: 0 } }, undefined, new AbortController().signal)
    const { t, play, ship, game, log, close } = openJourney(system, 1, 'sol', start); onTestFinished(close); const deck = t.landing!, missions = t.missions!
    const scene = () => ({ flight: t.current(), journal: game.journal, shipLog: t.ports!.log, samples: deck.field.samples, ledger: missions.ledger, merit: missions.merit, landingOpen: deck.active, ascending: deck.ascending, zeroRates: deck.hovering, approaching: deck.approaching })
    const until = async (done: () => boolean, s: number) => { for (let i = 0; i < 60 * s && !done() && !t.endCause; i++) { play.step(1 / 60); log.switched(); if (!t.stats().accepted && deck.local) { await new Promise<void>((r) => setImmediate(r)); continue } play.present(1, 1 / 60); log.observe() } }
    play.dispatch({ type: 'target', id: bodyId }); const accept = (kind: string) => missions.accept({ bodyId, systemId: 'sun', kind } as never, t.current(), game.journal, t.ports!.log, deck.field.samples)
    accept('survey'); deck.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 }); await until(() => ship.landed, 500); ship.fuel = 18000; t.refresh(game.journal.upgrades.engine)
    deck.command({ type: 'close' }); play.dispatch({ type: 'scan' }); await until(() => missions.ledger.active?.proofs.length === 1, 5); play.dispatch({ type: 'collect' }); log.observe(); missions.file(t.current().time); accept('baseline')
    deck.command({ type: 'toggle' }); deck.command({ type: 'launch' }); await until(() => deck.view()!.reading.gap >= 6, 10); deck.command({ type: 'close' })
    const up = () => inner(ship.position, ship.velocity) / norm(ship.position)
    let last = '', scanned = false
    for (let i = 0; i < 1500 && !t.endCause; i++) {
      await until(() => false, 1); const h = missionHint(scene() as never)
      play.dispatch({ type: 'panel', panel: 'orbit' }); play.dispatch({ type: 'burn', nodes: [{ time: t.current().time + 300, prograde: 0, normal: 3, radial: 0 }] }); const m = play.read().message; if (t.nav.nodes.length) play.dispatch({ type: 'burn', nodes: [] }); play.dispatch({ type: 'panel', panel: 'flight' })
      const k = h + ' || Add burn: ' + m; if (k !== last) console.log('F', bodyId, `gap ${(t.current().clearance ?? 0).toFixed(0)} alt ${t.current().altitude.toFixed(0)} up ${up().toFixed(1)} thr ${t.nav.controls.throttle.toFixed(3)} assisted ${deck.assisted}`, k); last = k
      if (!scanned && /Scan at 1/.test(h)) { play.dispatch({ type: 'scan' }); await until(() => missions.ledger.active?.proofs.length === 1, 5); scanned = missions.ledger.active?.proofs.length === 1 }
      if (t.ship.frameId !== bodyId || !deck.assisted) break
    }
    console.log('F', bodyId, 'end', t.endCause, ship.frameId, 'assisted', deck.assisted)
  }
}, 100000)
it('G worlds with no room for To orbit', async () => {
  const { needsSurveyTurn } = await import('../src/game/missionBearing')
  const out: string[] = []
  for (const body of system.bodies) { if (body.id === 'sun' || body.atmosphere || !flightSurface(1).reliefBound(body)) continue; try { const ship = circularStart(body, arrivalTime, body.radius * 0.05, 10, 0, 0); const f = fly(ship, 'G', false); if (needsSurveyTurn(f.t.current())) out.push(body.id) } catch (e) { out.push(body.id + '?' + (e as Error).message.slice(0, 40)) } }
  console.log('G no room:', out.join(', '))
}, 60000)
it('H coasting up in Level with the engine off', async () => {
  const body = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(body, arrivalTime, 50000, 20, 40, 70); const r = norm(ship.position); for (const a of ['x', 'y', 'z'] as const) ship.velocity[a] = ship.velocity[a] * 0.5 + (ship.position[a] / r) * 300
  const f = fly(ship, 'H', false); f.t.landing!.command({ type: 'toggle' }); f.t.landing!.command({ type: 'mode', mode: 'level' }); f.t.landing!.command({ type: 'throttle', value: 0 }); await quiet(f, 60); console.log('H', f.at(), f.t.landing!.view()?.mode, 'altitude', f.t.current().altitude.toFixed(0)); await ask(f, 'H')
  f.t.landing!.command({ type: 'cut' }); let n = 0; await quiet(f, 60 * 3000, () => (n++, false)); console.log('H after Cut reaches the ground in', (n / 60).toFixed(0), 's')
}, 60000)
