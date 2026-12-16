import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { arrive } from '../../src/flight/arrival'
import { createTicks } from '../../src/flight/ticks'
import { createForecast, createOrbitStepper } from '../../src/physics'
import { surface } from '../../src/planet'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe/sol'
import { createRelease } from '../../tools/flight/earth-transfer'
import { guideHeld } from '../../tools/flight/earth-waypoints'
import { advancing, choices, createMission, phase } from '../../tools/flight/pilot-release/mission'
import { prepareHeld } from '../../tools/flight/return-guidance'
import { prepareAir } from '../../tools/physics/air-resume'

// Start at orbit. No imported gate, contact pose or replacement airborne ship.
async function start(signal: AbortSignal) {
  const bits = new Uint8Array(gunzipSync(readFileSync('public/approach.bin')))
  const connect = await prepareHeld(bits)
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  const { ship, time: epoch } = arrive(earth, false)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const pilot = createPilot()
  const t = createTicks(
    ship,
    epoch,
    dynamics,
    createOrbitStepper(system, surface),
    pilot,
    0,
    beginPrediction,
  )
  t.tick(1 / 60, 0)
  t.pause(true)
  const source = connect({ earth, ship, epoch, pilot, dynamics, t })
  const first = source.sample()
  return createMission(bits, source, (s) => guideHeld(s, first), createRelease(prepareAir), signal)
}

async function depart(policy: 'ascent' | 'coast') {
  const owner = new AbortController()
  const flight = await start(owner.signal)
  // Supply matching display receipts. The integration walkthrough owns rendering.
  function show() {
    const page = flight.read()
    const { tick, time, clearance } = page.picture
    if (!flight.publish(page, { tick, time, clearance, shipClearance: clearance }))
      throw Error('Stale flight picture')
    return page
  }
  function send(action: string) {
    const page = show()
    expect(choices(page, false)).toContain(action)
    expect(flight.send(action, page)).toBe(true)
    expect(flight.read().picture.time).toBe(page.picture.time)
  }
  function advance() {
    for (let i = 0; i < 50000; i++) {
      const page = show()
      if (!advancing(page)) return page
      const n = flight.step(64, 8)
      if (flight.read().picture.tick !== page.picture.tick + n) throw Error('Lost flight step')
    }
    throw Error('Flight did not reach a decision')
  }
  try {
    for (const action of ['begin', 'brake', 'approach', 'descend', 'lower']) {
      send(action)
      advance()
    }
    expect(await flight.land(show())).toBe(true)
    const support = advance()
    expect(phase(support)).toBe('supported')
    send('depart')
    const choice = advance()
    const exit = choice.picture
    if (phase(choice) !== 'choice' || !('contact' in exit)) throw Error('Missing departure')
    expect(exit.contact.stats.padClearance).toBeGreaterThanOrEqual(5)
    expect(exit.fuel).toBeLessThan(support.picture.fuel)
    expect(flight.step(64, 8)).toBe(0)
    send(policy)
    expect(phase(show())).toBe('arming')
    expect(flight.step(64, 8)).toBe(0)
    expect(show().picture).toBe(exit)
    const decision = advance()
    const held = decision.picture
    if (!('padGap' in held)) throw Error('No airborne sample')
    expect(held.generation).toBe(exit.generation)
    expect(held.time).toBe(exit.time + 1)
    expect(held.tick).toBe(exit.tick + 60)
    expect(held.temperature).toBeLessThan(exit.temperature)
    expect(held.ablator).toBe(exit.ablator)
    expect(flight.step(64, 8)).toBe(0)
    if (policy === 'coast') {
      expect(phase(decision)).toBe('finished')
      expect(held.fuel).toBe(exit.fuel)
      expect(held.throttle).toBe(0)
      expect(held.up).toBeLessThan(0)
      expect(flight.send('hover', decision)).toBe(false)
      return
    }
    expect(phase(decision)).toBe('hold')
    expect(held.fuel).toBeLessThan(exit.fuel)
    expect(held.up).toBeGreaterThan(0)
    send('hover')
    expect(flight.step(64, 8)).toBe(0) // pending publication
    expect(phase(show())).toBe('continuing')
    flight.setHidden(true)
    flight.setHidden(false)
    expect(flight.step(64, 8)).toBe(0)
    send('resume')
    expect(phase(show())).toBe('hold')
    expect(flight.send('hover', decision)).toBe(false)
    expect(flight.read().picture).toBe(held)
    send('hover')
    show()
    expect(flight.step(1, 3)).toBe(1)
    const first = show()
    expect(phase(first)).toBe('target')
    expect(first.picture.fuel).toBeLessThan(held.fuel)
    send('pause')
    expect(flight.step(64, 8)).toBe(0)
    expect(show().picture).toBe(first.picture)
    send('resume')
    // Check the last ten seconds of powered hover, including the terminal sample.
    for (let i = 0; i < 1800 && !flight.read().done; i++) {
      const before = show().picture
      expect(flight.step(64, 8)).toBeGreaterThan(0)
      const p = flight.read().picture
      if (!('padGap' in p)) throw Error('Lost airborne owner')
      expect(p.generation).toBe(exit.generation)
      expect(p.fuel).toBeLessThan(before.fuel)
      expect(p.throttle).toBeGreaterThan(0)
      if (p.steps >= 1200) {
        expect(Math.abs(p.padGap - 20)).toBeLessThan(0.1)
        expect(p.relativeSpeed).toBeLessThan(0.1)
      }
    }
    const end = show()
    expect(phase(end)).toBe('complete')
    expect(end.picture.time).toBe(exit.time + 30)
    expect(end.picture.tick).toBe(exit.tick + 1800)
    expect(end.picture.fuel).toBeGreaterThan(1000)
    expect(flight.step(1, 3)).toBe(0)
    expect(flight.read()).toBe(end)
  } finally {
    owner.abort()
    flight.dispose()
  }
}

it.each(['ascent', 'coast'] as const)('flies a supported departure into %s', depart, 60000)
