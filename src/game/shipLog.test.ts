import { expect, it } from 'vitest'
import type { Authority, FlightRecord, HistoryEvent, PortCall } from '../core/contracts'
import { emptyShipLog } from '../core/ports'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { serialize } from './archiveCodec'
import { assembler, authorize, pieces } from './chunkedCodec'
import { flightEnvelope, verifyFlight } from './flightRecord'
import { createProgression } from './index'

const signal = new AbortController().signal
const header = { mode: 'sandbox', seed: 1, time: 100, revision: 2 } as const
const remote = 'hyg/42'
const authority: Authority = {
  mode: header.mode,
  seed: header.seed,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? solarSystem().star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: id === remote ? remote : 'sun',
      landable: id === 'earth' || id === 'moon',
    })),
}

// Primary events occur only on the first visit, even after jumping home.
// The most recent capture is at the first port, after a lunar excursion.
function trip() {
  const game = createProgression(header.mode, header.seed)
  const journal = { ...game.journal, visited: ['earth', 'moon', remote, 'sun'] }
  game.dispose()
  const ship = createShip('earth', {
    position: { x: 6800000, y: -0, z: 0 },
    velocity: { x: 0, y: 7600, z: 0 },
  })
  ship.hold = 'damp'
  ship.integrity = 0.75
  const events: HistoryEvent[] = [
    { sequence: 1, kind: 'primary', systemId: 'sun', bodyId: 'earth', time: -10 },
    { sequence: 2, kind: 'primary', systemId: 'sun', bodyId: 'moon', time: 5 },
    { sequence: 3, kind: 'landing', systemId: 'sun', bodyId: 'moon', time: 10 },
    { sequence: 4, kind: 'arrival', systemId: remote, bodyId: remote, time: 40 },
    { sequence: 5, kind: 'arrival', systemId: 'sun', bodyId: 'sun', time: 70 },
  ]
  const calls: PortCall[] = [
    { bodyId: 'earth', first: -0, last: 95, count: 2 },
    { bodyId: 'moon', first: 25, last: 25, count: 1 },
  ]
  return {
    version: 6,
    temperatureK: 300,
    shieldKg: 24,
    surface: null,
    expedition: {
      walker: null,
      samples: [
        { bodyId: 'moon', latitude: -0, longitude: 5, altitude: 10, kind: 'core', time: 15 },
      ],
    },
    shipLog: {
      outfit: { finish: 'graphite', payload: 'relay' },
      berth: { bodyId: 'earth', time: 95 },
      calls,
    },
    voyage: {
      version: 2,
      snapshot: {
        version: 1,
        generatorVersion: 1,
        time: header.time,
        system: solarSystem().star,
        journal,
        ship,
        targetId: 'mars',
        nodes: [],
      },
      prefix: {
        source: 'new',
        systemId: 'sun',
        time: -20,
        visits: 0,
        discoveries: 0,
        landedOn: null,
        completed: false,
      },
      events,
    },
  } satisfies FlightRecord
}

it('detaches every part of the ship log before lookup and preserves the v6 wire bytes', async () => {
  const source = trip()
  const before = structuredClone(source)
  const pending = verifyFlight(source, authority, signal)
  Object.assign(source.shipLog.outfit, { payload: 'standard' })
  source.shipLog.berth.time = 0
  Object.assign(source.shipLog.calls[0]!, { count: 10 })
  source.shipLog.calls.length = 0
  const record = await pending
  if (record.version !== 6) throw Error('Wrong wire version')
  expect(record).toStrictEqual(before)
  const { shipLog } = record
  for (const item of [shipLog, shipLog.outfit, shipLog.berth, shipLog.calls, ...shipLog.calls])
    expect(Object.isFrozen(item)).toBe(true)
  const bytes = await serialize(header, record, signal)
  const graph = assembler()
  let offset = 0
  for (const part of pieces(header, record)) {
    expect(part).toEqual(bytes.subarray(offset, offset + part.length))
    offset += part.length
    graph.append(part)
  }
  expect(offset).toBe(bytes.length)
  const result = await authorize(header.mode, graph.finish(header), authority, signal)
  expect(result).toStrictEqual(before)
  expect(await serialize(header, result, signal)).toEqual(bytes)
})

it('accepts each outfit and all five stations in a verified legacy visit prefix', async () => {
  // Fixed by the v6 format. Never derive these from the current catalogue.
  const ports = ['earth', 'moon', 'mars', 'jupiter', 'saturn'] as const
  const record = trip()
  const { voyage } = record
  const legacy = {
    ...record,
    expedition: { walker: null, samples: [] },
    voyage: {
      ...voyage,
      prefix: { ...voyage.prefix, source: 'v1' as const, visits: ports.length },
      snapshot: {
        ...voyage.snapshot,
        journal: { ...voyage.snapshot.journal, visited: [...ports] },
      },
      events: [],
    },
  }
  const calls = ports.map((bodyId, i) => ({ bodyId, first: i, last: i, count: 1 }))
  for (const finish of ['ivory', 'cobalt', 'vermilion', 'graphite'] as const)
    for (const payload of ['standard', 'spectrometer', 'relay'] as const) {
      const shipLog = { outfit: { finish, payload }, calls, berth: null }
      const input = { ...legacy, shipLog }
      await expect(verifyFlight(input, authority, signal)).resolves.toStrictEqual(input)
    }
})

it('rejects incomplete, sparse, unordered and inconsistent station logs at capture', () => {
  const record = trip()
  const { outfit, berth, calls } = record.shipLog
  const first = calls[0]!
  const next = calls[1]!
  const check = (shipLog: unknown) => flightEnvelope(Object.assign({}, record, { shipLog }))
  for (const invalid of [
    undefined,
    null,
    {},
    { outfit, calls },
    { calls, berth },
    { outfit, berth },
    { outfit, calls, berth, extra: 1 },
    { outfit: { ...outfit, finish: 'red' }, calls, berth },
    { outfit: { ...outfit, payload: 'constructor' }, calls, berth },
    { outfit: { ...outfit, bay: 'extra' }, calls, berth },
    { outfit: null, calls, berth },
    { outfit, calls, berth: { ...berth, extra: true } },
    { outfit, calls, berth: { ...berth, time: NaN } },
    { outfit, calls, berth: { ...berth, time: 94 } },
    { outfit, calls, berth: { ...berth, bodyId: 'moon' } },
    { outfit, calls, berth: { ...berth, bodyId: 'pluto' } },
    { outfit, calls: [], berth },
    { outfit, calls: [first, { ...next, first: 97, last: 97 }], berth },
  ])
    expect(() => check(invalid)).toThrow()
  for (const invalid of [
    undefined,
    null,
    {},
    [null],
    new Array(1),
    new Array(6),
    Object.assign([first], { extra: true }),
    [next, first],
    [first, { ...next, bodyId: 'earth' }],
    [first, { ...next, first: 95, last: 95 }],
    [first, { ...next, first: 0, last: 0 }],
    ...[
      { bodyId: 'pluto' },
      { bodyId: 'toString' },
      { count: 0 },
      { count: -1 },
      { count: 0.5 },
      { count: Number.MAX_SAFE_INTEGER + 1 },
      { count: 1 },
      { first: NaN },
      { first: -21 },
      { last: Infinity },
      { last: 101 },
      { last: 0 },
      { last: -1 },
      { extra: 0 },
    ].map((patch) => [{ ...first, ...patch }]),
  ])
    expect(() => check({ outfit, berth: null, calls: invalid })).toThrow()
})

it('requires a live ship in the same Sol frame, with no landing or maneuver plan', () => {
  const record = trip()
  const { voyage, shipLog } = record
  const { snapshot } = voyage
  for (const patch of [
    { frameId: 'moon' },
    { landed: true },
    { integrity: 0 },
    { integrity: 1.1 },
    { hold: 'manual' as const },
  ])
    expect(() =>
      flightEnvelope({
        ...record,
        voyage: { ...voyage, snapshot: { ...snapshot, ship: { ...snapshot.ship, ...patch } } },
      }),
    ).toThrow()
  for (const patch of [
    { system: { ...snapshot.system, id: remote } },
    { nodes: [{ time: 101, prograde: 1, normal: 0, radial: 0 }] },
  ])
    expect(() =>
      flightEnvelope({ ...record, voyage: { ...voyage, snapshot: { ...snapshot, ...patch } } }),
    ).toThrow()
  const surface = { bodyId: 'earth', latitude: -0, longitude: 0, altitude: 8 }
  const parked = {
    ...record,
    surface,
    expedition: { walker: { ...surface, heading: 0, distance: 3 }, samples: [] },
    voyage: {
      ...voyage,
      snapshot: { ...snapshot, ship: { ...snapshot.ship, landed: true, hold: 'manual' as const } },
    },
  }
  expect(() => flightEnvelope(parked)).toThrow()
  expect(() => flightEnvelope({ ...parked, shipLog: { ...shipLog, berth: null } })).not.toThrow()
})

it('checks both endpoints against real Sol visits and rejects later travel while attached', async () => {
  const input = trip()
  const verify = (calls: PortCall[], berth: typeof input.shipLog.berth | null = null) =>
    verifyFlight({ ...input, shipLog: { ...input.shipLog, calls, berth } }, authority, signal)
  const call = input.shipLog.calls[0]!
  await expect(verify([{ ...call, first: -10 }])).resolves.toBeDefined()
  for (const patch of [
    { first: -11 },
    { first: 50 },
    { last: 50 },
    { bodyId: 'mars' as const },
    { bodyId: 'moon' as const, first: 4 },
  ])
    await expect(verify([{ ...call, ...patch }])).rejects.toThrow('Invalid voyage history')
  await expect(verify([{ ...call, last: 30 }], { bodyId: 'earth', time: 30 })).rejects.toThrow(
    'Invalid voyage history',
  )
  input.expedition.samples[0]!.time = 98
  await expect(verifyFlight(input, authority, signal)).rejects.toThrow('Invalid voyage history')
})

it('keeps a prior Sol call while the ship is in another system', async () => {
  const input = trip()
  const { snapshot, events } = input.voyage
  const star = { ...snapshot.system, id: remote }
  const world = { ...authority, star: async () => star }
  const away = {
    ...input,
    shipLog: {
      ...input.shipLog,
      berth: null,
      calls: [{ ...input.shipLog.calls[0]!, last: 35 }, input.shipLog.calls[1]!],
    },
    voyage: {
      ...input.voyage,
      events: events.slice(0, -1),
      snapshot: {
        ...snapshot,
        journal: { ...snapshot.journal, visited: ['earth', 'moon', remote] },
        ship: { ...snapshot.ship, frameId: remote },
        system: star,
        targetId: null,
      },
    },
  }
  await expect(verifyFlight(away, world, signal)).resolves.toStrictEqual(away)
  Object.assign(away.shipLog.calls[0]!, { last: 45 })
  await expect(verifyFlight(away, world, signal)).rejects.toThrow('Invalid voyage history')
})

it('requires exactly the v6 calls list in the streamed format', () => {
  const input = { ...trip(), shipLog: emptyShipLog() }
  const graph = assembler()
  for (const part of pieces(header, input)) {
    const text = new TextDecoder().decode(part).replace('"version":6,', '"version":5,')
    graph.append(new TextEncoder().encode(text))
  }
  expect(() => graph.finish(header)).toThrow()
  const calls = Array(6).fill(trip().shipLog.calls[0])
  expect(() => [...pieces(header, { ...input, shipLog: { ...input.shipLog, calls } })]).toThrow()
})
