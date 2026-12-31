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
it('H Moon climb in Level, engine off', async () => {
  for (const [height, rise] of [[50000, 299], [12000, 100], [12000, 20], [12000, 2], [6000, 100], [50000, -299]]) {
    const f = fly(above('moon', height!, rise!), 'H', false); f.t.landing!.command({ type: 'toggle' }); f.t.landing!.command({ type: 'mode', mode: 'level' }); f.t.landing!.command({ type: 'throttle', value: 0 }); await quiet(f, 30)
    const m = plan(f); f.t.landing!.command({ type: 'cut' }); let n = 0; await quiet(f, 60 * 900, () => (n++, false)); console.log('H', height, 'm', rise, 'm/s ->', m, '| ground after Cut in', (n / 60).toFixed(0), 's', f.t.endCause)
  }
}, 60000)
it('J high hover in Rate and Level', async () => {
  for (const [id, height] of [['moon', 12000], ['moon', 30000], ['enceladus', 20000], ['deimos', 3000]] as const) for (const mode of ['rate', 'level'] as const) {
    const f = fly(above(id, height, 0), 'J', false); f.t.landing!.command({ type: 'toggle' }); f.t.landing!.command({ type: 'mode', mode }); await quiet(f, 1200)
    const seen: Record<string, number> = {}; let flips = 0, last = ''
    for (let i = 0; i < 120; i++) { await quiet(f, 10); const m = plan(f); seen[m] = (seen[m] ?? 0) + 1; if (last && m !== last) flips++; last = m }
    const at = f.at(); f.t.landing!.command({ type: 'cut' }); let n = 0; await quiet(f, 60 * 900, () => (n++, false)); console.log('J', id, height, mode, at, JSON.stringify(seen), 'flips', flips, '| Cut then', (n / 60).toFixed(0), 's', f.t.endCause)
  }
}, 100000)
it('K autopilot descent and climb', async () => {
  const { autopilotFirst } = await import('../src/flight/autopilot')
  const ship = circularStart(system.bodies.find((b) => b.id === 'moon')!, arrivalTime, 104000, 20, 40, 70); ship.fuel = 18000
  const f = fly(ship, 'K', false); const land = f.t.landing!; land.command({ type: 'toggle' }); land.command({ type: 'mode', mode: 'approach' })
  const watch = async (secs: number, stop: () => boolean) => { let last = ''; for (let i = 0; i < secs && !f.t.endCause && !stop(); i++) { await quiet(f, 60); const p = f.t.autopilot!; const k = `${p.display.phase} req=${p.display.request?.program} -> ${p.busy ? autopilotFirst(p.display, 'before X') : 'not busy'} || Execute: ${plan(f)} || assisted ${land.assisted} ${land.view()?.mode}`; if (k !== last) console.log('K', f.at(), k); last = k } }
  await watch(9000, () => /Hover/.test(land.view()?.message ?? '')); await quiet(f, 600); console.log('K HOVER', f.at(), land.view()?.message, 'busy', f.t.autopilot?.busy)
  land.command({ type: 'mode', mode: 'ascent' }); await watch(9000, () => inner(ship.position, ship.velocity) < 1 && f.t.current().altitude > 20000 && !f.t.autopilot?.engaged && !land.assisted); console.log('K END', f.at(), 'alt', f.t.current().altitude.toFixed(0), f.t.endCause)
}, 100000)
