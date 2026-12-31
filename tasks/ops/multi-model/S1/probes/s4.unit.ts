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
// Round 3. autopilotFirst exists from 99c63a6c.
const plan = (f: ReturnType<typeof fly>) => { f.play.dispatch({ type: 'execute' }); return f.play.read().message }
const above = (id: string, height: number, rise: number) => {
  const ship = circularStart(system.bodies.find((b) => b.id === id)!, arrivalTime, height, 20, 40, 70); const r = norm(ship.position)
  for (const a of ['x', 'y', 'z'] as const) ship.velocity[a] = (ship.position[a] / r) * rise
  return ship
}
const spot = async (bodyId: string, latitude = 15, longitude = 0) => { const s = await nearSurfaceStart(system, 1, { bodyId, site: { latitude, longitude } }, undefined, new AbortController().signal); return s }
async function near(bodyId: string, latitude = 15, longitude = 0) { const s = await spot(bodyId, latitude, longitude); const { t, play, ship, close } = openJourney(system, 1, 'sandbox', s); onTestFinished(close)
  const until = async (stop: () => boolean, secs: number) => { for (let i = 0; i < 60 * secs && !stop() && !t.endCause; i++) { play.step(1 / 60); if (!t.stats().accepted && t.landing!.local) { await new Promise<void>((r) => setImmediate(r)); i--; continue } play.present(1, 1 / 60) } }
  return { t, play, ship, until, deck: t.landing! } }
const msg = (f: { play: { read(): { message: string } } }) => f.play.read().message
it('L does the wait for the gear keep its Pace on a real landing', async () => {
  for (const [id, lat, lon] of [['deimos', 15, 0], ['enceladus', -30, 0], ['moon', 15, 112]] as const) for (const speed of [-0.5, -1.5]) {
    const { t, deck, until, ship } = await near(id, lat, lon); deck.command({ type: 'rate', vertical: speed, east: 0, north: 0 }); let sets = 0, drops = 0, was = 1, waited = 0
    await until(() => { const v = deck.view()!; if (v.settling) { waited++; if (deck.pace === 1) { if (was === 16) drops++; deck.command({ type: 'pace' }); deck.command({ type: 'pace' }); sets++ } } else if (was === 16 && deck.pace === 1 && !ship.landed) drops++; was = deck.pace; return ship.landed }, 700)
    console.log('L', id, speed, 'm/s: landed', ship.landed, t.endCause, '| settling ticks', waited, '| pace set', sets, 'times, dropped before landing', drops)
  }
}, 100000)
it('M To orbit with too little fuel', async () => {
  for (const fuel of [6000, 1500, 400]) {
    const f = await near('moon', 15, 112); f.ship.fuel = fuel; f.deck.command({ type: 'mode', mode: 'ascent' }); await f.until(() => f.deck.view()?.phase !== 'preparing', 3); let last = ''
    await f.until(() => { f.play.dispatch({ type: 'execute' }); const k = `${f.deck.view()?.mode} asc=${f.deck.ascending} ${f.deck.view()?.message} || Execute: ${msg(f)}`; if (k !== last) console.log('M', fuel, 'alt', f.t.current().altitude.toFixed(0), 'fuel', f.ship.fuel.toFixed(0), k); last = k; return !f.deck.ascending && f.t.current().altitude > 20000 && !f.deck.assisted }, 900); console.log('M', fuel, 'END', f.t.endCause, 'fuel', f.ship.fuel.toFixed(0), 'ascending', f.deck.ascending)
  }
}, 100000)
it('N Autopilot hover: every way out', async () => {
  const { autopilotFirst } = await import('../src/flight/autopilot')
  for (const out of ['engage climb', 'rate', 'approach', 'disengage', 'wait']) {
    const f = await near('moon', 15, 112); await f.until(() => false, 0.2); f.deck.command({ type: 'cut' }); f.deck.command({ type: 'close' }); f.play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 500 } }); const d = () => f.t.autopilot!.display
    if (out === 'engage climb') { await f.until(() => d().phase === 'steering', 60); f.play.dispatch({ type: 'execute' }); console.log('N first', d().label, d().steering?.phase, msg(f)) }
    await f.until(() => !!d().steering?.phase.startsWith('Hover'), 400); f.play.dispatch({ type: 'execute' }); const a = msg(f); f.play.dispatch({ type: 'panel', panel: 'orbit' }); f.play.dispatch({ type: 'burn', nodes: [] }); const b = msg(f); f.play.dispatch({ type: 'panel', panel: 'flight' }); console.log('N hover', d().steering?.phase, '| Execute:', a, '| Clear plan:', b, '| engaged', f.t.autopilot!.engaged)
    if (out === 'engage climb') f.play.dispatch({ type: 'engage', request: { program: 'ascend', altitude: 100000 } }); else if (out === 'disengage') f.play.dispatch({ type: 'disengage' }); else if (out !== 'wait') { f.deck.command({ type: 'toggle' }); f.deck.command({ type: 'mode', mode: out as 'rate' }) }
    let last = ''; const m0 = msg(f); let i = 0
    await f.until(() => { if (i++ % 30) return false; const busy = f.t.autopilot!.busy; const k = `${d().request?.program} ${d().label} ${d().phase} ${(d().steering?.phase ?? '').replace(/[\d.]+/g, '#')} -> ${busy ? autopilotFirst(d()) : 'free'} | ${f.deck.view()?.mode} assisted ${f.deck.assisted}`; if (k !== last) console.log('N', out, 'alt', f.t.current().altitude.toFixed(0), 'fuel', f.ship.fuel.toFixed(0), k); last = k; return !f.t.autopilot!.engaged && !f.deck.assisted && f.t.current().altitude > 20000 }, out === 'disengage' ? 5 : out === 'wait' ? 2500 : out === 'engage climb' ? 6000 : 60)
    console.log('N', out, 'message after:', m0, '| END', f.t.endCause, 'alt', f.t.current().altitude.toFixed(0), 'gap', f.deck.view()?.reading.gap?.toFixed(1))
    if (out === 'engage climb') { f.play.dispatch({ type: 'panel', panel: 'orbit' }); f.play.dispatch({ type: 'burn', nodes: [{ time: f.t.current().time + 600, prograde: 5, normal: 0, radial: 0 }] }); console.log('N in orbit, Add burn ->', msg(f)) }
  }
}, 100000)
it('H where Cut shows, what it costs', async () => {
  for (const [id, height, rise] of [['moon', 50000, 299], ['moon', 30000, 49], ['moon', 30000, 47], ['moon', 20000, 55], ['enceladus', 30000, 4], ['enceladus', 30000, 3], ['mimas', 30000, 3], ['deimos', 500, 1], ['mars', 130000, 150], ['earth', 130000, 330], ['earth', 90000, 600]] as const) {
    const f = fly(above(id, height, rise), 'H', false); f.t.landing!.command({ type: 'toggle' }); f.t.landing!.command({ type: 'mode', mode: 'level' }); f.t.landing!.command({ type: 'throttle', value: 0 }); await quiet(f, 10)
    const m = plan(f), ok = f.t.landing!.assisted; f.t.landing!.command({ type: 'cut' }); let n = 0; await quiet(f, 60 * 600, () => (n++, false)); console.log('H', id, height, 'm', rise, 'm/s assisted', ok, '->', m, '| after Cut:', f.t.endCause ? 'ground in ' + (n / 60).toFixed(0) + ' s' : 'flying after 600 s')
  }
}, 60000)
it('T fast Deimos touch, thrust held from different heights', async () => {
  for (const vz of [-1.9]) for (const from of [0.34, 0.15, 0.12, 0.1, 0.07, 0.03, -1]) {
    const f = fly(hover('deimos', 0.34, vz, 18000, 10), 'T'); const deck = f.t.landing!; deck.command({ type: 'mode', mode: 'manual' }); let held = false, max = 0, last = 0, settle = 0
    for (let i = 0; i < 60 * 150 && !f.t.endCause && last < 60; i++) { f.play.step(1 / 60); const v = deck.view(); if (v?.phase === 'preparing') { await new Promise<void>((r) => setImmediate(r)); continue } f.play.present(1, 1 / 60); last = v?.reading.gap ?? 60; if (v?.settling) settle++; max = Math.max(max, last); if (!held && last <= from) { held = true; thrust(f, 1) } }
    console.log('T', vz, 'held from', from, '-> end', f.t.endCause, 'landed', f.ship.landed, 'gap', last.toFixed(2), 'max', max.toFixed(1), 'settled', (settle / 60).toFixed(0), 's tilt', deck.view()?.reading.tilt?.toFixed?.(0), 'thr', f.t.nav.controls.throttle)
  }
}, 100000)
