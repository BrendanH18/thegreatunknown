import { expect, it, vi } from 'vitest'
import type { Destination, Flight, Journal, Session } from '../core/contracts'
import { portPose } from '../core/ports'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { kepler } from '../physics/kepler'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { campaignHint } from './campaignHint'
import { complete, returnHint } from './guide'
import { createProgression, quoteJump } from './index'
import { driveTrade } from './upgradeCosts'
import { journalLimit } from './validation'

const system = solarSystem()
const home = system.star
const signals = { home, scanning: false, journalProblem: '' }
function orbit(id: string, altitude = 400_000, speedRatio = 1, elapsed = 0) {
  const tree = createEphemeris(system)
  const b = tree.sources.find((s) => s.body.id === id)!.body
  const x = b.radius + altitude
  const ship = createShip(b.id, {
    position: { x, y: 0, z: 0 },
    velocity: { x: 0, y: speedRatio * Math.sqrt(b.mu / x), z: 0 },
  })
  if (elapsed) Object.assign(ship, kepler(ship, b.mu, elapsed))
  const nav = {
    controls: zeroControls(),
    target: id,
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  return telemetry(tree, nav, ship).read(ship, 100 + elapsed)
}

function earth(altitude?: number) {
  return orbit('earth', altitude)
}

function read(journal: Journal, flight = earth()) {
  return { journal, flight, panel: 'flight' as const, scanProgress: 0 }
}

function funded() {
  const f = earth()
  const g = createProgression('sol', 1)
  g.act({ type: 'scan' }, f)
  g.advance(f, 4)
  g.act({ type: 'collect' }, f)
  return g
}

function ready() {
  const g = funded()
  for (const item of ['scanner', 'jump'] as const)
    expect(g.act({ type: 'upgrade', item }, earth()).accepted).toBe(true)
  return g
}

function lowOrbit(id: string, fuel = 32) {
  const f = orbit(id, id === 'jupiter' || id === 'saturn' ? 1_000_000 : 400_000)
  return { ...f, ship: { ...f.ship, fuel } }
}

function completedSurvey() {
  const g = funded()
  const moon = orbit('moon')
  expect(g.act({ type: 'scan' }, moon).accepted).toBe(true)
  g.advance(moon, 4)
  expect(g.act({ type: 'collect' }, moon).accepted).toBe(true)
  g.advance(earth(), 0)
  expect(g.journal.objective).toBe(complete)
  return g
}

it('keeps the completed survey across cooldown, target changes and the last fare home', () => {
  const g = completedSurvey()
  expect(g.act({ type: 'upgrade', item: 'jump' }, earth()).accepted).toBe(true)
  const star = { ...home, id: 'hyg/53879', name: 'Lalande 21185' }
  expect(g.act({ type: 'jump', star }, lowOrbit('earth', 1138)).accepted).toBe(true)
  const resumed = createProgression('sol', 1, g.journal)
  const { journal } = resumed
  const world = lowOrbit('mars', 638)
  const flight = { ...world, sources: [world.primary], target: null }
  const s = read(journal, flight)
  expect(returnHint(s)).toContain('Drive cooling')
  expect(campaignHint(s, signals)?.title).toBe('Let the drive cool')
  resumed.advance(flight, 60)
  expect(returnHint(s)).toContain('Maps → Galaxy → Sol')
  expect(campaignHint(s, signals)).toMatchObject({
    title: 'Review a return to Sol',
    targetId: 'sun',
    reason: expect.stringMatching(/500 kg.*Maps → Galaxy → Sol/),
  })
  const selected = read(journal, { ...flight, target: world.primary })
  expect(returnHint(selected)).toBeUndefined()
  expect(campaignHint(selected, signals)?.title).toBe('Scan Mars')
  expect(returnHint({ ...s, assignment: 'Dock at Meridian' })).toBeUndefined()
  expect(returnHint({ ...s, scanProgress: 0.2 })).toBeUndefined()
  for (const change of [
    { controls: { ...flight.controls, yaw: 1 } },
    { nodes: [{ time: 500, prograde: 1, radial: 0, normal: 0 }] },
    { orbit: { ...flight.orbit, periapsis: world.primary.body.radius - 1 } },
  ])
    expect(returnHint(read(journal, { ...flight, ...change }))).toBeUndefined()
  const fitted = { ...flight, outfit: { finish: 'ivory', payload: 'relay' } } as const
  for (const fuel of [399.99, 400, 799.99, 800]) {
    const session = read(journal, { ...fitted, ship: { ...flight.ship, fuel } })
    const last = fuel >= 400 && fuel < 800
    if (fuel < 400) expect(returnHint(session)).toContain('Jump drive 2')
    else expect(!!returnHint(session)).toBe(last)
    expect(campaignHint(session, signals)?.targetId === 'sun').toBe(last)
  }
  expect(journal.objective).toBe(complete)
  expect(createProgression('sol', 1, journal).journal.objective).toBe(complete)
})

it('guides the selected Venus survey before offering the paid way home after completion', () => {
  const g = completedSurvey()
  const f = lowOrbit('venus', 1139)
  const session = read(g.journal, f)
  expect(returnHint(session)).toBe('Scan Venus')
  expect(campaignHint(session, signals)?.title).toBe('Scan Venus')
  expect(returnHint({ ...session, scanProgress: 0.1 })).toBeUndefined()
  expect(returnHint({ ...session, assignment: 'Survey at Mars' })).toBeUndefined()
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(returnHint(session)).toBe('Collect orbital dust')
  expect(campaignHint(session, signals)?.title).toBe('Collect orbital dust')
  expect(g.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(returnHint(session)).toContain('Jump drive 1')
  expect(g.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  expect(returnHint(session)).toMatch(/Galaxy.*another star.*Sol/)
  expect(campaignHint(session, signals)).toMatchObject({
    title: 'Return to Earth by jump drive',
    reason: expect.stringMatching(/another star.*Sol.*500 kg/),
  })
  expect(returnHint(read(g.journal, { ...f, target: orbit('mars').primary }))).toBeUndefined()
  expect(g.journal.objective).toBe(complete)
})

it('respects a Venus selection and offers the two paid jumps when it is cleared', () => {
  const g = completedSurvey()
  expect(g.act({ type: 'upgrade', item: 'jump' }, earth()).accepted).toBe(true)
  const f = lowOrbit('venus', 1000)
  const selected = read(g.journal, f)
  expect(returnHint(selected)).toBe('Scan Venus')
  expect(campaignHint(selected, signals)?.title).toBe('Scan Venus')
  const high = orbit('venus', 5_000_000)
  const passing = read(g.journal, {
    ...high,
    ship: { ...high.ship, fuel: 1000 },
    orbit: { ...high.orbit, periapsis: f.orbit.periapsis },
  })
  expect(returnHint(passing)).toBe('Scan near periapsis')
  expect(campaignHint(passing, signals)?.title).toBe('Coast to periapsis')
  const unsafe = read(g.journal, {
    ...f,
    orbit: { ...f.orbit, periapsis: f.primary.body.radius - 1 },
  })
  expect(returnHint(unsafe)).toBeUndefined()
  expect(campaignHint(unsafe, signals)?.reason).toContain('Impact risk')
  for (const target of [null, f.sources.find((s) => s.body.id === 'earth')!]) {
    const session = read(g.journal, { ...f, target })
    expect(returnHint(session)).toContain('another star')
    expect(campaignHint(session, signals)?.title).toBe('Return to Earth by jump drive')
    const cheaper = read(g.journal, { ...f, target, ship: { ...f.ship, fuel: 999.99 } })
    expect(returnHint(cheaper)).toContain('Jump drive 2')
    expect(campaignHint(cheaper, signals)?.title).toBe('Review Jump drive 2')
  }
  expect(g.journal.objective).toBe(complete)
})

it('keeps the engine on a Venus transfer, including a disarmed solar coast after reload', () => {
  const g = funded()
  expect(g.act({ type: 'upgrade', item: 'engine' }, earth()).accepted).toBe(true)
  const sun = orbit('sun', 120e9)
  const target = sun.sources.find((s) => s.body.id === 'venus')!
  const s = read(g.journal, { ...sun, target })
  const autopilot = {
    phase: 'coasting',
    engaged: true,
    request: { program: 'transfer', targetId: 'venus' },
  } as NonNullable<Session['autopilot']>
  expect(campaignHint({ ...s, autopilot }, signals)).toMatchObject({
    title: 'Monitor Autopilot',
    reason: expect.stringContaining('survey'),
  })
  expect(campaignHint(s, signals)?.reason).toContain('Autopilot → Fly to…')
  for (const changed of [null, sun.sources.find((s) => s.body.id === 'moon')!])
    expect(campaignHint(read(g.journal, { ...sun, target: changed }), signals)).toMatchObject({
      title: 'Review the transfer',
      reason: expect.stringContaining('Choose a planet'),
    })
  const high = orbit('venus', 5_000_000)
  for (const apoapsis of [null, high.primary.soi * 1.1]) {
    const pass = { ...high, orbit: { ...high.orbit, apoapsis } }
    expect(campaignHint(read(g.journal, pass), signals)).toMatchObject({
      title: 'Review the approach',
      reason: expect.stringContaining('enter orbit'),
    })
  }
  expect(campaignHint(read(g.journal, high), signals)?.title).toBe('Review drive trade-in')
  expect(driveTrade(g.journal)?.item).toBe('engine')
})

it('checks the course on a high lunar flyby before offering to trade away the engine', () => {
  const g = funded()
  expect(g.act({ type: 'upgrade', item: 'engine' }, earth()).accepted).toBe(true)
  const pass = orbit('moon', 5_000_000, 1.5)
  expect(pass.orbit.apoapsis).toBeNull()
  for (const target of [pass.primary, null]) {
    expect(campaignHint(read(g.journal, { ...pass, target }), signals)).toMatchObject({
      title: 'Review the approach',
      reason: expect.stringContaining('enter orbit'),
    })
  }
  const settled = orbit('moon', 5_000_000)
  const wide = { ...settled, orbit: { ...settled.orbit, apoapsis: 0.55 * settled.primary.soi } }
  expect(campaignHint(read(g.journal, wide), signals)?.title).toBe('Review the approach')
  expect(campaignHint(read(g.journal, settled), signals)?.title).toBe('Review drive trade-in')
})

it('checks lunar dust access in both displays before ending a shield trade', () => {
  const g = funded()
  expect(g.act({ type: 'upgrade', item: 'shield' }, earth()).accepted).toBe(true)
  const moon = orbit('moon', 800_000)
  const guide = (f: Flight) => {
    g.advance(f, 0)
    return campaignHint(read(g.journal, f), signals)!
  }
  const check = guide(moon)
  expect(check.title).toBe('Check dust range before scanning')
  expect(g.journal.objective).toBe(check.title)
  expect(check.reason).toMatch(/Change altitude.*450 km.*m\/s.*scan Moon.*shield/)
  expect(guide({ ...moon, ship: { ...moon.ship, fuel: 475 } }).reason).toContain('Far Lantern')
  expect(g.journal.objective).toContain('Space stations')
  expect(guide(orbit('moon')).title).toBe('Scan Moon')
  expect(g.journal.objective).toContain('Scan the Moon')
})

it.each(['moon', 'venus', 'mars', 'callisto'])(
  'uses the live scan window on a low %s flyby before suggesting a trade',
  (id) => {
    const g = funded()
    expect(g.act({ type: 'upgrade', item: 'engine' }, earth()).accepted).toBe(true)
    const f = orbit(id, 800_000, 1.5)
    expect(f.orbit.apoapsis).toBeNull()
    // A previous low point on an outbound pass is no longer an opportunity.
    const leaving = orbit(id, 800_000, 1.5, 1200)
    expect(leaving.altitude).toBeGreaterThan(1_000_000)
    expect(leaving.orbit.periapsis).toBeCloseTo(f.orbit.periapsis)
    expect(campaignHint(read(g.journal, leaving), signals)?.title).toBe('Review the approach')
    expect(campaignHint(read(g.journal, f), signals)?.title).toBe('Scan ' + f.primary.body.name)
    expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
    const afterScan = orbit(id, 800_000, 1.5, 4)
    g.advance(afterScan, 4)
    expect(campaignHint(read(g.journal, afterScan), signals)?.title).toBe('Review Jump drive 1')
    expect(g.act({ type: 'upgrade', item: 'jump' }, afterScan).accepted).toBe(true)
    expect(g.journal.upgrades).toMatchObject({ engine: 1, jump: 1 })
  },
)

it('explains a deliberate last-fare shortfall even during cooldown and with a survey in reach', () => {
  const g = ready()
  const world = lowOrbit('mars', 138)
  const f = { ...world, sources: [world.primary], target: null }
  const star = { ...home, id: 'hyg/16496', name: 'Ran' }
  expect(g.act({ type: 'jump', star }, lowOrbit('earth', 638)).accepted).toBe(true)
  const s = read(g.journal, f)
  for (const seconds of [0, 60]) {
    g.advance(f, seconds)
    expect(returnHint(s)).toContain('Check saved flights')
    expect(campaignHint(s, signals)).toMatchObject({
      title: 'Check fuel reserves',
      reason: expect.stringMatching(/500 kg.*New & saved flights/),
    })
    const selected = read(g.journal, { ...f, target: f.primary })
    expect(returnHint(selected)).toBeUndefined()
    expect(campaignHint(selected, signals)).toMatchObject({
      title: 'Scan Mars',
      reason: expect.stringContaining('New & saved flights'),
    })
  }
})

it('earns a cheaper fare locally only if the fitted drive can actually bring the pilot back', () => {
  const g = ready()
  const planet = lowOrbit('mars', 200)
  const f = {
    ...planet,
    sources: [planet.primary],
    outfit: { finish: 'ivory', payload: 'relay' },
  } as const
  const guide = (flight: Flight) => campaignHint(read(g.journal, flight), signals)!
  const untargeted = { ...f, target: null }
  expect(returnHint(read(g.journal, untargeted))).toContain('Target Mars → Scan')
  expect(guide({ ...untargeted, ship: { ...f.ship, fuel: 199.99 } }).reason).toContain(
    'New & saved flights',
  )
  expect(guide(untargeted)).toMatchObject({
    title: 'Select Mars',
    reason: expect.stringMatching(/400 kg.*Jump drive 2.*Open Target.*survey earnings/),
  })
  expect(guide(f).title).toBe('Scan Mars')
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(returnHint(read(g.journal, untargeted))).toContain('Collect dust')
  expect(guide(f).title).toBe('Collect orbital dust')
  expect(g.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(guide(f)).toMatchObject({
    title: 'Review Jump drive 2',
    reason: expect.stringContaining('200 kg'),
  })
  expect(g.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  expect(guide(untargeted).title).toBe('Review a return to Sol')
  expect(quoteJump(home, g.journal, f).blocked).toBeNull()
})

it.each(['moon', 'venus'])('keeps the engine when a survey at %s can pay for a drive', (id) => {
  const g = funded()
  expect(g.act({ type: 'upgrade', item: 'engine' }, earth()).accepted).toBe(true)
  const f = lowOrbit(id, id === 'moon' ? 3907 : 1139)
  const guide = () => campaignHint(read(g.journal, f), signals)!
  g.advance(f, 0)
  expect(driveTrade(g.journal)?.item).toBe('engine')
  expect(guide().title).toBe('Scan ' + f.primary.body.name)
  expect(g.journal.objective).toContain('Scan')
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(guide().title).toBe('Review Jump drive 1')
  expect(g.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  expect(g.journal.upgrades).toMatchObject({ jump: 1, engine: 1 })
})

it('still offers an exchange if Venus was the only survey or the next scan is out of reach', () => {
  const f = lowOrbit('venus', 1139)
  const g = createProgression('sol', 1)
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(g.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(g.act({ type: 'upgrade', item: 'engine' }, f).accepted).toBe(true)
  expect(campaignHint(read(g.journal, f), signals)?.title).toBe('Review drive trade-in')
  expect(g.journal.objective).toContain('Trade for jump drive')
  const p = funded()
  expect(p.act({ type: 'upgrade', item: 'engine' }, earth()).accepted).toBe(true)
  const high = orbit('venus', 1_100_000)
  expect(campaignHint(read(p.journal, high), signals)?.title).toBe('Review drive trade-in')
})

it('follows the Venus-only survey through a paid return without diverting the pilot to a scanner', () => {
  const g = createProgression('sol', 1)
  const venus = lowOrbit('venus', 1139.31)
  const guide = (f: Flight) => campaignHint(read(g.journal, f), signals)!
  const high = lowOrbit('venus', venus.ship.fuel)
  const approaching = {
    ...high,
    target: high.sources.find((s) => s.body.id === 'earth')!,
    ship: { ...high.ship, position: { x: high.primary.body.radius + 20_199_000, y: 0, z: 0 } },
    altitude: 20_199_000,
    orbit: {
      ...high.orbit,
      periapsis: high.primary.body.radius + 386_000,
      apoapsis: high.primary.body.radius + 20_199_000,
    },
  }
  expect(guide(approaching).reason).toContain('Autopilot → Coast to → Periapsis')
  expect(guide(venus).title).toBe('Scan Venus')
  expect(g.act({ type: 'scan' }, venus).accepted).toBe(true)
  g.advance(venus, 4)
  expect(guide(approaching).reason).toMatch(/Periapsis.*collect dust/)
  expect(g.act({ type: 'collect' }, venus).accepted).toBe(true)
  expect(guide(venus).title).toBe('Review Jump drive 1')
  expect(g.act({ type: 'upgrade', item: 'jump' }, venus).accepted).toBe(true)
  expect(guide(venus)).toMatchObject({
    title: 'Return to Earth by jump drive',
    reason: expect.stringMatching(/Maps → Galaxy.*another star.*cool.*Sol.*500 kg/),
  })
  expect(guide(lowOrbit('venus', 999.99)).title).toBe('Check return fuel')
  expect(guide({ ...venus, warp: 10 }).title).toBe('Check the coast')
  expect(campaignHint(read(g.journal, venus), { ...signals, scanning: true })?.title).toBe(
    'Monitor the scan',
  )

  // One fare remains and a fresh survey is in range. Only an explicit
  // selection should put that new survey ahead of the return to Sol.
  const world = orbit('mars')
  const distant = {
    ...world,
    sources: [world.primary],
    target: null,
    ship: { ...world.ship, fuel: 639.31 },
  }
  const away = createProgression('sol', 1, { ...g.journal, cooldown: 60 })
  const decision = (f: Flight) => {
    away.advance(f, 0)
    return campaignHint(read(away.journal, f), signals)!
  }
  expect(decision(distant).title).toBe('Let the drive cool')
  expect(away.journal.objective).toContain('Drive cooling')
  away.advance(distant, 60)
  expect(decision(distant)).toMatchObject({
    title: 'Review a return to Sol',
    targetId: 'sun',
    reason: expect.stringContaining('Maps → Galaxy → Sol'),
  })
  expect(decision(distant).reason).not.toMatch(/Earth|Moon/)
  expect(away.journal.objective).toContain('Maps → Galaxy → Sol')
  expect(decision({ ...distant, target: world.primary }).title).toBe('Scan Mars')
  expect(away.journal.objective).toBe('Scan the selected target')
  expect(decision({ ...distant, ship: { ...distant.ship, fuel: 1000 } }).title).toBe('Select Mars')
  expect(away.journal.objective).toContain('Select a survey target or Galaxy → Sol')
  decision({ ...distant, ship: { ...distant.ship, fuel: 499.99 } })
  expect(away.journal.objective).not.toContain('Galaxy')
})

it('adds a Far Lantern route before Earth without replacing a survey or the drive offer', () => {
  const g = funded()
  const f = lowOrbit('moon', 3907)
  const guide = () => campaignHint(read(g.journal, f), signals)!
  expect(guide().reason).not.toContain('Far Lantern')
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(g.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(guide()).toMatchObject({
    title: 'Review Jump drive 1',
    reason: expect.stringContaining('2 data + 1 resource'),
  })
  expect(guide().reason).toMatch(
    /Earth.*Far Lantern.*Flights → Space stations → Quote transfer.*Guided approach.*Capture.*Service ship/,
  )
  expect(campaignHint(read(g.journal, orbit('moon')), signals)?.reason).not.toContain('Far Lantern')
})

it.each([
  ['earth', 'Meridian'],
  ['moon', 'Far Lantern'],
  ['mars', 'Aster Vale'],
  ['jupiter', 'Stormwatch'],
  ['saturn', 'Shepherd'],
])('offers the local station at %s even outside the station pose range', (id, name) => {
  const f = lowOrbit(id)
  expect(f.station).toBeNull()
  const s = read(ready().journal, f)
  const advice = campaignHint(s, signals)!
  expect(advice.reason).toContain(name)
  expect(advice.reason).toContain('Flights → Space stations → Quote transfer')
  for (const fuel of [1100, 1138.36, 1141]) {
    expect(campaignHint(read(funded().journal, lowOrbit(id, fuel)), signals)?.reason).toContain(
      name,
    )
  }
  expect(campaignHint({ ...s, assignment: 'Survey this world' }, signals)?.reason).not.toContain(
    name,
  )
})

it('checks the fitted fare and the actual transfer controls without promising service', () => {
  const g = funded()
  const f = lowOrbit('earth', 0)
  expect(g.act({ type: 'upgrade', item: 'jump' }, f).accepted).toBe(true)
  const next = (flight: Flight) => campaignHint(read(g.journal, flight), signals)!
  expect(next(f)).toMatchObject({
    title: 'Check fuel reserves',
    reason: expect.stringContaining('Flights → Space stations → Quote transfer'),
    unmet: ['500 kg required'],
  })
  expect(next(f).reason).toContain('tow')
  const station = {
    id: 'earth',
    pose: portPose(),
    range: 1000,
    ready: false,
    selected: false,
    docked: false,
  } as const
  const near = { ...lowOrbit('earth'), station }
  expect(next(near).reason).toContain('Guided approach')
  expect(next(near).reason).not.toMatch(/Quote transfer|tow/)
  const dry = next({ ...f, station })
  expect(dry.reason).not.toMatch(/Quote transfer|tow/)
  expect(dry.reason).toMatch(/Request 40 kg of emergency fuel.*Guided approach.*Service ship/)
  expect(next(near).reason).not.toContain('emergency fuel')
  expect(next({ ...near, station: { ...station, range: 1001 } }).reason).toContain('Quote transfer')
  for (const change of [{ docked: true }, { selected: true }])
    expect(next({ ...near, station: { ...station, ...change } }).reason).not.toContain(
      'Space stations',
    )
  expect(next(lowOrbit('venus')).reason).not.toContain('Space stations')
  expect(
    next({ ...f, nodes: [{ time: 300, prograde: 2, normal: 0, radial: 0 }] }).reason,
  ).not.toContain('Quote transfer')
})

it('keeps two same-seed histories independent across commands, aliases, cancellations and modes', () => {
  const first = createProgression('sol', 1),
    second = createProgression('sol', 1)
  const f = earth()
  const next = () =>
    campaignHint(read(first.journal, f), { ...signals, scanning: Boolean(first.stats().scanning) })
  const start = next()
  expect(start).toMatchObject({
    title: 'Scan Earth',
    targetId: 'earth',
    unmet: ['Drive needs 2 more data', 'Drive needs 1 resource'],
  })
  first.act({ type: 'scan' }, f)
  expect(first.scanProgress).toBe(0)
  expect(next()?.title).toBe('Monitor the scan')
  first.advance(f, 2)
  expect(
    campaignHint({ ...read(first.journal, f), scanProgress: first.scanProgress }, signals)?.title,
  ).toBe('Monitor the scan')
  first.act({ type: 'scan' }, f)
  expect(next()).toEqual(start)
  first.act({ type: 'scan' }, f)
  first.advance(f, 4)
  first.act({ type: 'rename', id: 'earth', name: 'Blue' }, f)
  expect(next()?.reason).toContain('Blue')
  expect(next()?.unmet).toEqual(['Drive needs 1 resource'])
  first.act({ type: 'collect' }, f)
  expect(next()).toMatchObject({
    title: 'Review Jump drive 1',
    reason: expect.stringContaining('2 data + 1 resource'),
    unmet: [],
  })
  for (const mode of ['sandbox', 'unknown'] as const)
    expect(campaignHint(read(createProgression(mode, 1).journal, f), signals)).toBeNull()
  expect(campaignHint(read(second.journal, f), signals)).toEqual(start)
  expect(second.journal.data).toBe(0)
  expect(first.journal.data).toBe(4)
})

it('uses the same safe dust limit for Saturn guidance, range checks and collection', () => {
  const g = createProgression('sol', 1)
  const at = orbit('saturn', 820_000)
  const far = orbit('saturn', 820_001)
  const hint = (f: Flight) => campaignHint(read(g.journal, f), signals)
  expect(hint(at)?.reason).toContain('collect dust within 820 km')
  expect(g.act({ type: 'scan' }, at).accepted).toBe(true)
  g.advance(at, 4)
  expect(hint(far)?.unmet).toContain('Within 820 km of Saturn')
  expect(g.act({ type: 'collect' }, far).message).toBe('Approach within 820 km of Saturn')
  expect(hint(at)?.title).toBe('Collect orbital dust')
  expect(g.act({ type: 'collect' }, at).accepted).toBe(true)
  expect(g.journal.resources).toBe(2)
  g.dispose()
})

it.each([0, 1, 2, 3])(
  'matches the actual scanner limit at level %i, and independent 500 km dust limit',
  (level) => {
    // Reach each level with distinct genuine surveys, no inventory edits.
    const g = createProgression('sol', 1)
    const f = earth()
    for (let n = 0; n < level; n++) {
      const name = 'survey' + n
      const target = {
        ...f.primary,
        body: { ...f.primary.body, id: name, name },
        frame: { ...f.primary.frame, id: name },
      }
      const sample = { ...f, target, sources: [...f.sources, target] }
      g.act({ type: 'scan' }, sample)
      g.advance(sample, 4)
      expect(g.act({ type: 'upgrade', item: 'scanner' }, sample).accepted).toBe(true)
    }
    for (const extra of [1, 0]) {
      const at = earth(1_000_000 * (level + 1) + extra)
      const h = campaignHint(read(g.journal, at), signals)!
      expect(h.title === 'Scan Earth').toBe(extra === 0)
      expect(g.act({ type: 'scan' }, at).accepted).toBe(extra === 0)
      if (!extra) g.advance(at, 4)
    }
    for (const extra of [1, 0]) {
      const at = earth(500_000 + extra)
      expect(campaignHint(read(g.journal, at), signals)?.title === 'Collect orbital dust').toBe(
        extra === 0,
      )
      expect(g.act({ type: 'collect' }, at).accepted).toBe(extra === 0)
    }
  },
)

it('checks real frame distances, target membership, disconnected frames and invalid IDs', () => {
  const j = createProgression('sol', 1).journal
  const f = earth()
  const moon = f.sources.find((s) => s.body.id === 'moon')!
  for (const target of [
    null,
    moon,
    earth().primary,
    { ...moon, body: { ...moon.body, radius: 0 } },
    { ...moon, body: { ...moon.body, id: 'galaxy' }, frame: { ...moon.frame, id: 'galaxy' } },
    { ...moon, frame: { ...moon.frame, parent: null } },
  ]) {
    const sources = target ? [...f.sources, target] : f.sources
    expect(campaignHint(read(j, { ...f, target, sources }), signals)).toMatchObject({
      title: 'Select Earth',
      targetId: 'earth',
    })
  }
  // In range and on the live frame tree, so only membership or the ID differs.
  const near = (id: string) => ({
    ...f.primary,
    body: { ...f.primary.body, id, name: 'Near' },
    frame: { ...f.primary.frame, id },
  })
  for (const [id, listed, title] of [
    ['near', false, 'Select Earth'],
    ['near', true, 'Scan Near'],
    ['galaxy', true, 'Select Earth'],
  ] as const) {
    const target = near(id)
    const sources = listed ? [...f.sources, target] : f.sources
    expect(campaignHint(read(j, { ...f, target, sources }), signals)?.title).toBe(title)
  }
  const g = funded()
  g.act({ type: 'upgrade', item: 'shield' }, f)
  const h = campaignHint(read(g.journal, f), signals)
  expect(h).toMatchObject({
    title: 'Check range to Moon',
    unmet: ['Drive needs 1 resource', 'Within 1000 km of Moon'],
  })
  expect(
    campaignHint(read(g.journal, { ...f, ship: { ...f.ship, fuel: 0 } }), signals)?.targetId,
  ).toBeUndefined()
})

it('uses the fitted payload for survey limits and affordable travel advice', () => {
  const survey = createProgression('sol', 1)
  const outfit = { finish: 'graphite', payload: 'spectrometer' } as const
  const edge = { ...earth(1_500_000), outfit }
  expect(campaignHint(read(survey.journal, edge), signals)).toMatchObject({
    title: 'Scan Earth',
    reason: expect.stringContaining('within 1500 km'),
  })
  survey.advance(edge, 0)
  expect(survey.journal.objective).toBe('Scan Earth')
  expect(survey.act({ type: 'scan' }, edge).accepted).toBe(true)
  survey.advance(edge, 8 / 3)
  expect(campaignHint(read(survey.journal, edge), signals)?.unmet).toContain(
    'Within 500 km of Earth',
  )

  const { journal, flight } = read(ready().journal)
  const fitted = {
    ...flight,
    ship: { ...flight.ship, fuel: 400 },
    outfit: { finish: 'ivory', payload: 'relay' },
  } as const
  expect(campaignHint(read(journal, fitted), signals)).toMatchObject({
    title: 'Browse stars',
    reason: expect.stringContaining('400 kg'),
  })
  expect(campaignHint(read(journal, { ...fitted, outfit }), signals)?.title).toBe(
    'Check fuel reserves',
  )
  const station = {
    id: 'earth',
    pose: portPose(),
    range: 160,
    ready: false,
    selected: true,
    docked: false,
  } as const
  expect(campaignHint(read(journal, { ...fitted, station }), signals)?.reason).toMatch(/station/)
})

it.each([
  [1, 1_500_000, 400],
  [2, 1_725_000, 400],
  [5, 1_725_000, 360],
  [10, 1_950_000, 360],
  [18, 1_950_000, 320],
  [30, 2_250_000, 320],
])(
  'matches first surveys and travel guidance to %i merit on the equipped ship',
  (merit, limit, fare) => {
    const p = createProgression('sol', 1)
    const outfit = { finish: 'graphite', payload: 'spectrometer' } as const
    const edge = { ...earth(limit), outfit, merit }
    const far = { ...earth(limit + 1), outfit, merit }
    const range = limit / 1000 + ' km'
    expect(campaignHint(read(p.journal, far), signals)?.unmet).toContain(
      'Within ' + range + ' of Earth',
    )
    expect(p.act({ type: 'scan' }, far).accepted).toBe(false)
    expect(campaignHint(read(p.journal, edge), signals)).toMatchObject({
      title: 'Scan Earth',
      reason: expect.stringContaining('within ' + range),
    })
    p.advance(edge, 0)
    expect(p.journal.objective).toBe('Scan Earth')
    expect(p.act({ type: 'scan' }, edge).accepted).toBe(true)
    p.advance(edge, 4_000_000 / limit)
    expect(p.journal.data).toBe(4)
    expect(p.journal.upgrades.scanner).toBe(0)
    expect(p.act({ type: 'collect' }, edge).accepted).toBe(false)
    const { journal } = ready()
    const fitted = { ...edge, outfit: { finish: 'ivory', payload: 'relay' } } as const
    const advice = (fuel: number) =>
      campaignHint(read(journal, { ...fitted, ship: { ...fitted.ship, fuel } }), signals)
    expect(advice(fare)).toMatchObject({
      title: 'Browse stars',
      reason: expect.stringContaining(fare + ' kg'),
    })
    expect(advice(fare - 0.001)?.title).toBe('Check fuel reserves')
  },
)

it('distinguishes held decisions, loss, guidance, alignment, plans and actual fare', () => {
  const s = read(ready().journal)
  const f = s.flight,
    ship = f.ship
  const next = (flight: Flight) => campaignHint({ ...s, flight }, signals)!
  for (const panel of ['menu', 'galaxy', 'upgrades', 'orbit'] as const)
    expect(campaignHint({ ...s, panel }, signals)?.title).toBe('Review flight when ready')
  expect(next({ ...f, paused: true }).title).toBe('Review flight when ready')
  const planner: NonNullable<Session['planner']> = {
    state: 'computing',
    reason: '',
    impulses: 0,
    guidance: null,
  }
  expect(campaignHint({ ...s, planner }, signals)?.title).toBe('Review flight when ready')
  for (const phase of ['waiting', 'aligning', 'burning'] as const) {
    const guidance = {
      phase,
      requested: 0,
      ignition: 0,
      duration: 0,
      mainKg: 0,
      error: 0,
      axial: 0,
      pointing: 0,
      spin: 0,
    }
    expect(
      campaignHint({ ...s, planner: { ...planner, state: 'ready', guidance } }, signals)?.title,
    ).toBe('Monitor burn guidance')
  }
  expect(next({ ...f, ship: { ...ship, hold: 'pilot' } }).title).toBe('Monitor burn guidance')
  const autopilot = { phase: 'steering' } as NonNullable<Session['autopilot']>
  expect(campaignHint({ ...s, autopilot }, signals)?.title).toBe('Monitor burn guidance')
  for (const fault of [{ landed: true }, { integrity: 0 }, { heat: 1 }, { frameId: 'moon' }])
    expect(next({ ...f, ship: { ...ship, ...fault } }).title).toBe('Check ship status')
  expect(next({ ...f, density: 1 }).title).toBe('Check ship status')
  for (const change of [{ warp: 100 }, { rails: true }, { controls: { ...f.controls, yaw: 0.1 } }])
    expect(next({ ...f, ...change }).title).toBe('Check the coast')
  expect(
    next({ ...f, nodes: [{ time: 400, prograde: 24, radial: 0, normal: 0 }] }).reason,
  ).toContain('clears the plan')
  expect(next({ ...f, ship: { ...ship, fuel: 499.999 } }).title).toBe('Check fuel reserves')
  expect(next({ ...f, ship: { ...ship, fuel: 500, hold: 'damp' } }).title).toBe('Browse stars')
})

it('never publishes a stale selection as a target or quotes observation-only stars as available', () => {
  const s = read(ready().journal)
  const star = { ...home, id: 'hyg/987', name: 'Obsolete' }
  const destination: Destination = {
    star,
    label: 'hidden',
    available: true,
    estimates: undefined,
    startId: 'secret',
  }
  expect(quoteJump(star, s.journal, s.flight).blocked).toBeNull()
  for (const selected of [
    destination,
    { ...destination, available: false },
    { ...destination, star: home },
  ]) {
    const result = campaignHint(s, { ...signals, destination: selected })
    expect(result?.title).toBe(
      selected === destination ? 'Recheck the jump quote' : 'Recheck the star map',
    )
    expect(result?.targetId).toBeUndefined()
    expect(JSON.stringify(result)).not.toMatch(/987|Obsolete|hidden|secret/)
  }
})

it('ends claims at journal ceilings and keeps exhausted local samples exhausted', () => {
  const s = read(funded().journal)
  for (const journalProblem of [
    'Voyage event log full',
    'Visit journal full',
    'Discovery journal full',
    'Visit log unavailable',
  ]) {
    expect(campaignHint(s, { ...signals, journalProblem })).toEqual({
      title: 'Check the journal',
      reason: 'Further progress may be limited.',
      unmet: [journalProblem],
    })
  }
  for (const key of ['visited', 'discoveries', 'sampled'] as const)
    expect(
      campaignHint({ ...s, journal: { ...s.journal, [key]: new Array(journalLimit) } }, signals)
        ?.title,
    ).toBe('Check the journal')
  const sampled = system.bodies
    .filter((b) => b.id !== 'moon')
    .slice(0, 12)
    .map((b) => b.id)
  const max = createProgression('sol', 1, {
    ...s.journal,
    discoveries: sampled.map((bodyId, time) => ({
      bodyId,
      time,
      first: true,
      name: 'Body ' + time,
    })),
    sampled,
    data: 0,
    resources: 0,
    upgrades: { engine: 3, scanner: 3, shield: 3, jump: 3 },
  })
  const result = campaignHint(read(max.journal), signals)
  expect(result?.title).toBe('Browse stars')
  expect(result?.reason).toContain('166.67 kg')
  expect(max.act({ type: 'collect' }, s.flight).accepted).toBe(false)
  expect(max.act({ type: 'upgrade', item: 'jump' }, s.flight).accepted).toBe(false)
  const full = createProgression('sol', 1, {
    ...s.journal,
    visited: Array.from({ length: journalLimit }, (_, i) => 'body' + i),
  })
  expect(full.stats().journalProblem).toBe('Visit journal full')
  expect(campaignHint(read(full.journal), signals)?.title).toBe('Check the journal')
})

it('withholds purchases on an inconsistent ledger without changing the original', () => {
  const s = read(funded().journal)
  const j = s.journal
  for (const patch of [
    { data: j.data + 1 },
    { resources: -1 },
    { sampled: [...j.sampled, 'earth'] },
    { seed: -1 },
    { cooldown: Infinity },
    { upgrades: { ...j.upgrades, jump: 1 } },
  ]) {
    const value = campaignHint({ ...s, journal: { ...j, ...patch } }, signals)
    expect(value?.title).toBe('Check the journal')
    expect(value?.targetId).toBeUndefined()
  }
  expect(campaignHint(s, signals)?.title).toBe('Review Jump drive 1')
})

it('keeps an in-range lunar survey available after a drive purchase', () => {
  const g = funded()
  expect(g.act({ type: 'upgrade', item: 'jump' }, earth()).accepted).toBe(true)
  const f = orbit('moon')
  const session = read(g.journal, f)
  const next = () => campaignHint(session, signals)
  expect(next()).toMatchObject({
    title: 'Scan Moon',
    reason: expect.stringContaining('6 data'),
    targetId: 'moon',
  })
  expect(g.act({ type: 'scan' }, f).accepted).toBe(true)
  g.advance(f, 4)
  expect(next()?.title).toBe('Collect orbital dust')
  expect(g.act({ type: 'collect' }, f).accepted).toBe(true)
  expect(g.journal).toMatchObject({ data: 8, resources: 3, objective: 'Target Earth' })
  expect(next()?.title).toBe('Review Scanner 1')
})

it.each([
  ['scanner', 2, 2, 'Review Jump drive 1', undefined],
  ['engine', 1, 1, 'Check range to Moon', 'Drive needs 1 more data'],
  ['shield', 3, 0, 'Check range to Moon', 'Drive needs 1 resource'],
] as const)('accounts for %s first', (item, data, resources, title, need) => {
  const g = funded()
  const s = read(g.journal)
  expect(g.act({ type: 'upgrade', item }, s.flight).accepted).toBe(true)
  const next = campaignHint(s, signals)!
  expect(next.title).toBe(title)
  expect(next.unmet[0]).toBe(need)
  if (item === 'engine') expect(next.reason).not.toContain('course')
  if (item === 'shield') expect(next.reason).toContain('Moon → Orbit')
  expect(g.act({ type: 'scan' }, s.flight).accepted).toBe(false)
  expect(g.act({ type: 'collect' }, s.flight).accepted).toBe(false)
  expect(g.journal).toMatchObject({ data, resources })
  expect(g.act({ type: 'upgrade', item: 'jump' }, s.flight).accepted).toBe(!need)
  if (need) expect(g.journal).toMatchObject({ data, resources })
})

it('runs on frozen inputs without a clock, storage, worker, draw or catalogue access', () => {
  function freeze(v: object) {
    if (Object.isFrozen(v)) return
    Object.freeze(v)
    for (const child of Object.values(v)) if (child && typeof child === 'object') freeze(child)
  }
  const frames = [
    read(createProgression('sol', 1).journal),
    read(funded().journal),
    read(ready().journal),
  ]
  freeze(frames)
  freeze(signals)
  const fail = () => {
    throw Error('unexpected side effect')
  }
  const expected = frames.map((s) => campaignHint(s, signals))
  const start = performance.now()
  try {
    vi.spyOn(Date, 'now').mockImplementation(fail)
    vi.spyOn(performance, 'now').mockImplementation(fail)
    for (const name of [
      'indexedDB',
      'localStorage',
      'document',
      'Worker',
      'requestAnimationFrame',
      'setTimeout',
      'fetch',
    ])
      vi.stubGlobal(name, new Proxy(fail, { get: fail, construct: fail }))
    for (let n = 0; n < 10000; n++)
      for (const [i, s] of frames.entries())
        if (campaignHint(s, signals)?.title !== expected[i]?.title) throw Error('unstable')
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
  console.log('30000 frozen reads, elapsed ms', performance.now() - start)
  expect(frames.map((s) => campaignHint(s, signals))).toEqual(expected)
})
