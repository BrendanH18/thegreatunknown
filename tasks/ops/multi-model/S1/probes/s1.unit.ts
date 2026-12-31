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

it('bounce', async () => {
  for (const [id, lon, v] of [['moon', 112, -1.7], ['deimos', 10, -1.9], ['enceladus', 10, -1.7]] as const) {
    const f = fly(hover(id, 0.5, v, 12000, lon), 'bounce ' + id); f.t.landing!.command({ type: 'mode', mode: 'manual' })
    await f.step(600, () => (f.t.landing!.view()?.reading.gap ?? 9) < 0.12); thrust(f, 1); await f.step(id === 'deimos' ? 7000 : 300, () => (f.t.landing!.view()?.reading.gap ?? 99) > 50); console.log('bounce', id, 'held 5 s:', f.at(), 'landed', f.ship.landed, 'hull', f.ship.integrity); thrust(f, 0)
  }
}, 60000)
it('dry in Rate', async () => {
  const f = fly(hover('moon', 25, 0, 60), 'dry'); f.t.landing!.command({ type: 'mode', mode: 'rate' }); await f.step(3000)
}, 60000)
it('level pass, follow the advice', async () => {
  const body = system.bodies.find((b) => b.id === 'moon')!
  for (const how of ['level', 'rate']) {
    const ship = circularStart(body, arrivalTime, 30000, 20, 40, 70); for (const a of ['x', 'y', 'z'] as const) ship.velocity[a] *= 0.977
    const f = fly(ship, 'pass ' + how, false); for (const factor of [2, 5, 10, 100]) f.play.dispatch({ type: 'warp', factor })
    await f.step(4000, () => f.t.nav.warp === 1); console.log('pass stopped', f.at())
    f.t.landing!.command({ type: 'toggle' }); f.t.landing!.command({ type: 'mode', mode: how as 'level' }); await f.step(480)
    if (how === 'level') { thrust(f, 1); await f.step(600); thrust(f, 0); await f.step(5) } else await f.step(3000)
    console.log('pass', how, f.at()); f.t.landing!.command({ type: 'cut' })
    for (const factor of [2, 5, 10, 100]) { f.play.dispatch({ type: 'warp', factor }); console.log('rewarp', factor, f.t.nav.warp, f.play.read().message) } await f.step(120); console.log('pass end', how, f.at())
  }
}, 90000)
it('steep fall, Rate to brake', async () => {
  const ship = createShip('moon', { position: vec(2400000, 0, 0), velocity: vec(-500, 60, 0), angularVelocity: vec(), attitude: { x: 0, y: 0, z: 0, w: 1 } }); ship.fuel = 5900
  const f = fly(ship, 'steep', false); for (const factor of [2, 5, 10, 100]) f.play.dispatch({ type: 'warp', factor }); await f.step(4000, () => f.t.nav.warp === 1); console.log('steep stopped', f.at())
  f.play.dispatch({ type: 'hold', hold: 'retrograde' }); await f.step(1200); thrust(f, 1); await f.step(12000, () => norm(ship.velocity) < 60); thrust(f, 0); await f.step(3); console.log('steep braked', f.at())
}, 90000)
it('thrust pressed just before contact', async () => {
  for (const [id, lon] of [['moon', 112], ['deimos', 10], ['enceladus', 10]] as const) for (const v of [-0.6, -1.2, -1.9]) for (const gap of [0.02, 0.1, 0.25]) {
    const f = fly(hover(id, 0.6, v, 12000, lon), 'quiet'); const l = console.log; console.log = () => {}; f.t.landing!.command({ type: 'mode', mode: 'manual' })
    await f.step(600, () => (f.t.landing!.view()?.reading.gap ?? 9) < gap); thrust(f, 1); let touched = false
    await f.step(1200, () => { const g = f.t.landing!.view(); touched ||= g?.phase === 'contact' && (g.reading.gap ?? 9) < 0.03; return (g?.reading.gap ?? 99) > 30 }); console.log = l
    console.log('press', id, 'v', v, 'gap', gap, 'touched', touched, '->', f.at(), 'landed', f.ship.landed, 'hull', f.ship.integrity, f.t.landing!.view()?.phase, f.play.read().message)
  }
}, 60000)
it('message order: refused warp, then flight', async () => {
  const f = fly(hover('moon', 400, -20), 'order'); const send = (c: object) => f.t.landing!.command(c as never); const faster = () => f.play.dispatch({ type: 'faster' })
  send({ type: 'mode', mode: 'manual' }); await f.step(6); faster(); await f.step(12); console.log('order warp', f.t.nav.warp, '|', f.play.landingHint(), '|', f.play.read().message)
  send({ type: 'mode', mode: 'rate' }); await f.step(30); console.log('order Rate chosen ->', f.play.landingHint(), '|', f.play.read().message); faster(); await f.step(6); console.log('order pressed again ->', f.t.nav.warp, f.play.landingHint())
  await f.step(300); send({ type: 'cut' }); await f.step(3); faster(); await f.step(6); thrust(f, 1); await f.step(30); console.log('order burning ->', f.play.landingHint(), '|', f.play.read().message); faster(); await f.step(6); console.log('order warp under thrust ->', f.t.nav.warp, f.play.read().message, f.at()); thrust(f, 0); await f.step(12); console.log('order after', f.t.nav.warp, f.at())
}, 60000)
it('low guided burn that meets the ground', async () => {
  const ship = circularStart(system.bodies.find((b) => b.id === 'moon')!, arrivalTime, 60000, 20, 40, 70)
  const f = fly(ship, 'armed', false); f.play.dispatch({ type: 'panel', panel: 'orbit' }); const now = f.t.current().time
  f.play.dispatch({ type: 'burn', nodes: [{ time: now + 1500, prograde: -120, normal: 0, radial: 0 }] })
  for (let i = 0; i < 4000 && f.t.planning.display.state === 'computing'; i++) f.play.present(1, 1 / 60)
  console.log('armed plan', f.t.planning.display.state, f.t.planning.display.reason, f.play.read().message, 'coast', f.t.planning.display.coastRate)
  f.play.dispatch({ type: 'execute' }); console.log('armed exec', f.play.read().message, f.t.nav.warp); await f.step(30000, () => !f.t.planning.display.guidance); console.log('armed burnt', f.at(), f.t.nav.nodes.length)
  for (const factor of [2, 5, 10, 100, 1000]) { f.play.dispatch({ type: 'warp', factor }); await f.step(1); console.log('armed warp', factor, '->', f.t.nav.warp, f.play.read().message) } await f.step(6000, () => f.t.nav.warp === 1); console.log('armed stop', f.at(), f.play.read().message)
}, 60000)
it('autopilot descent against the pilot', async () => {
  const ship = circularStart(system.bodies.find((b) => b.id === 'moon')!, arrivalTime, 104000, 20, 40, 70)
  const f = fly(ship, 'desc', false); const land = f.t.landing!; land.command({ type: 'toggle' }); land.command({ type: 'mode', mode: 'approach' })
  await f.step(60 * 900, () => !!f.t.autopilot?.engaged); console.log('desc engaged', f.at(), f.t.autopilot?.engaged)
  await f.step(60 * 900, () => (land.view()?.reading.gap ?? 1e9) < 3000); console.log('desc 3 km', f.at(), f.play.helm?.().who)
  f.play.dispatch({ type: 'faster' }); await f.step(3); console.log('desc warp', f.t.nav.warp, f.play.read().message)
  f.play.dispatch({ type: 'execute' }); await f.step(3); console.log('desc execute', f.play.read().message, f.t.autopilot?.engaged)
  await f.step(60 * 600, () => /Hover/.test(land.view()?.message ?? '')); console.log('desc hover', f.at(), land.view()?.mode, land.view()?.message)
  land.command({ type: 'mode', mode: 'rate' }); land.command({ type: 'rate', vertical: -0.5, east: 0, north: 0 }); await f.step(60 * 120, () => ship.landed); console.log('desc landed', ship.landed, ship.integrity)
  thrust(f, 1); await f.step(30); land.command({ type: 'launch' }); await f.step(600); console.log('desc launch with a stale hold', f.at(), land.view()?.mode); thrust(f, 0); await f.step(60)
  land.command({ type: 'mode', mode: 'rate' }); await f.step(300); land.command({ type: 'mode', mode: 'ascent' }); await f.step(60 * 1200, () => land.view()?.mode !== 'ascent'); console.log('desc ascent end', f.at(), land.view()?.message, f.play.read().message)
  land.command({ type: 'close' }); for (const factor of [10, 100, 1000, 10000]) f.play.dispatch({ type: 'warp', factor }); await f.step(120); console.log('desc warp on', f.at(), f.play.read().message)
}, 90000)
