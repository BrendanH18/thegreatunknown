import { afterEach, expect, it, vi } from 'vitest'
import { createLoop, defaultSettings } from '../core'
import type { Authority } from '../core/contracts'
import { createProgression } from '../game'
import { currentRecord } from '../game/flightRecord'
import { createOrbitStepper } from '../physics'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { createActions } from './actions'
import { arrive } from './arrival'
import type { Passage } from './journey'
import { restoredShip } from './journeyOrbit'
import { trackFlight } from './journeyRecord'
import { serviceFlight, verifiedService } from './journeyService'
import { createTicks } from './ticks'

afterEach(() => vi.unstubAllGlobals())

const system = solarSystem()
const authority: Authority = {
  mode: 'sandbox',
  seed: 42,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? system.star : null),
  bodies: async (ids) => ids.map((id) => ({ id, systemId: 'sun', landable: true })),
}

// Exercise the real flight loop and verification with a controlled GPU
// delay and ownership switch. Browser tests exercise both views.
it.each([
  'adopt',
  'unvisited',
  'cancel',
  'hidden',
  'generation',
  'time',
  'fuel',
  'candidate',
  'thermal',
  'stale',
  'oversize',
  'grew',
  'journal',
  'request',
  'prepared',
  'plan',
  'stock',
  'unknown',
] as const)('holds a moving orbit through a delayed service (%s)', async (outcome) => {
  const page = { hidden: false }
  vi.stubGlobal('document', page)
  const { ship, time } = arrive(
    system.bodies.find((b) => b.id === 'earth')!,
    false,
  )
  ship.fuel -= 40
  const build = () => createOrbitStepper(system, { height: () => 0 })
  const mode = outcome === 'stock' ? 'sol' : outcome === 'unknown' ? 'unknown' : 'sandbox'
  const game = createProgression(mode, 42)
  const t = createTicks(ship, time, build(), build(), createPilot(), 0)
  const play = createActions(t, {
    settings: defaultSettings(),
    isolated: false,
    campaign: { live: true },
    game,
    input: { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose: vi.fn() },
    audio: {
      update: vi.fn(),
      cue: vi.fn(),
      unlock: vi.fn(),
      stats: () => ({}),
      dispose: vi.fn(),
    },
    focus: vi.fn(),
    store: () => true,
    diagnostics: () => ({}),
  })
  const owner = new AbortController()
  let generation = 1
  let committed = false
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const exchange: Passage['exchange'] = async (request, signal) => {
    if (request.kind !== 'service') throw Error('Unexpected transfer')
    await gate
    if (outcome === 'request') Object.assign(request.record.voyage, { events: new Array(65536) })
    const verified = await verifiedService(request, passage.voyage, play.read(), signal)
    if (outcome === 'adopt')
      expect(verified).toMatchObject({
        version: 5,
        expedition: { walker: null, samples: [{ bodyId: 'earth', longitude: -121, latitude: -0 }] },
      })
    const record = outcome === 'prepared' ? structuredClone(verified) : verified
    const replacement = restoredShip(system, record)
    if (outcome === 'candidate') replacement.velocity.x++
    if (outcome === 'stale') Object.assign(passage, { generation: 2 })
    const { snapshot } = record.voyage
    if (outcome === 'prepared') Object.assign(snapshot.journal, { sampled: new Array(65536) })
    request.confirm(
      {
        ...play.read(),
        journal: snapshot.journal,
        flight: { ...t.current(), paused: false, time: snapshot.time, ship: replacement },
      },
      system,
      outcome === 'thermal' ? { ...record, temperatureK: record.temperatureK + 10 } : record,
    )
    expect(snapshot.time).toBe(t.current().time)
    expect(replacement.position).toEqual(ship.position)
    expect(replacement.velocity).toEqual(ship.velocity)
    expect(replacement.fuel).toBe(18000)
    committed = true
  }
  // No worker, decoder or persistent archive is involved in a service.
  const passage = {
    system,
    time,
    ship,
    voyage: { authority: { ...authority, mode } },
    generation: 1,
    exchange,
  } as Passage
  const transfer = vi.spyOn(passage, 'exchange')
  const log = trackFlight(passage, game, t, play)
  log.adopt()
  if (outcome === 'adopt' || outcome === 'unvisited') {
    // Supply one field observation to both the quote and the final live
    // comparison. A well-formed sample on an unvisited world must still fail.
    const { snapshot, stats } = log
    const sample = {
      bodyId: outcome === 'adopt' ? 'earth' : 'moon',
      latitude: -0,
      longitude: -121,
      altitude: 0,
      kind: 'core' as const,
      time,
    }
    log.stats = () => ({ ...stats(), fieldSamples: 1 })
    log.snapshot = () => ({
      ...currentRecord(snapshot()),
      expedition: { walker: null, samples: [{ ...sample }] },
    })
  }
  const loop = createLoop({
    step: play.step,
    render(alpha, seconds) {
      play.present(alpha, seconds)
      log.observe()
    },
  })
  let frame = 0
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) loop.tick((++frame * 1000) / 60)
  }
  try {
    loop.tick(0)
    const start = { ...ship.position }
    advance(12)
    const at = t.current().time
    expect(at - time).toBeCloseTo(0.2, 7)
    const { x, y, z } = ship.position
    expect(Math.hypot(x - start.x, y - start.y, z - start.z)).toBeGreaterThan(1200)
    const manual = t.nav.paused
    play.dispatch({ type: 'panel', panel: 'menu' })
    if (outcome === 'plan')
      t.nav.nodes = Array.from({ length: 1024 }, (_, i) => ({
        time: at + 100 + i,
        prograde: 0.01,
        normal: 0,
        radial: 0,
      }))
    const before = log.snapshot()
    const copy = vi.spyOn(log, 'snapshot')
    const over = () =>
      vi.spyOn(log, 'stats').mockReturnValue({ ...log.stats(), events: 65536, remaining: 0 })
    if (outcome === 'oversize') over()
    const service = serviceFlight(
      'refuel',
      passage,
      game,
      t,
      play,
      log,
      manual,
      () => generation === 1,
      owner.signal,
    )
    advance(12)
    if (
      outcome === 'oversize' ||
      outcome === 'plan' ||
      outcome === 'stock' ||
      outcome === 'unknown'
    ) {
      expect(transfer).not.toHaveBeenCalled()
      await expect(service).resolves.toContain(
        outcome === 'oversize'
          ? 'keep flying'
          : outcome === 'plan'
            ? 'clear the burn plan'
            : 'only available',
      )
      expect(copy).not.toHaveBeenCalled()
      expect(t.nav.paused).toBe(true)
      expect(log.snapshot()).toEqual(before)
      play.dispatch({ type: 'panel', panel: 'flight' })
      advance(1)
      expect(t.current().time - at).toBeCloseTo(1 / 60, 7)
      return
    }
    expect(log.snapshot()).toEqual(before)
    if (outcome === 'generation') generation++
    if (outcome === 'hidden') page.hidden = true
    if (outcome === 'cancel') owner.abort()
    if (outcome === 'time') {
      t.pause(false)
      advance(12)
      t.pause(true)
      expect(t.current().time - at).toBeCloseTo(0.2, 7)
    }
    if (outcome === 'fuel') {
      ship.fuel--
      t.refresh(0)
    }
    if (outcome === 'journal') Object.assign(game.journal, { cooldown: 1 })
    if (outcome === 'grew') over()
    const latest = log.snapshot()
    copy.mockClear()
    advance(120)
    release()
    if (outcome === 'adopt') await expect(service).resolves.toBe('')
    else if (outcome === 'unvisited')
      await expect(service).rejects.toThrow('Invalid voyage history')
    else if (outcome === 'cancel')
      await expect(service).rejects.toMatchObject({ name: 'AbortError' })
    else if (
      outcome === 'time' ||
      outcome === 'fuel' ||
      outcome === 'thermal' ||
      outcome === 'stale' ||
      outcome === 'grew' ||
      outcome === 'journal' ||
      outcome === 'prepared'
    )
      await expect(service).rejects.toThrow('Source flight changed')
    else if (outcome === 'candidate' || outcome === 'request')
      await expect(service).rejects.toThrow('Service flight changed')
    else await expect(service).rejects.toThrow('Inactive menu')
    expect(committed).toBe(outcome === 'adopt')
    if (outcome === 'grew' || outcome === 'prepared' || outcome === 'request')
      expect(copy).not.toHaveBeenCalled()
    expect(log.snapshot()).toEqual(latest)
    expect(t.nav.paused).toBe(true)
    // Resuming the retained source must charge exactly one new tick.
    if (!committed) {
      page.hidden = false
      play.dispatch({ type: 'panel', panel: 'flight' })
      advance(1)
      expect(t.current().time - latest.voyage.snapshot.time).toBeCloseTo(1 / 60, 7)
    }
  } finally {
    loop.dispose()
    log.dispose()
    play.dispose()
  }
})
