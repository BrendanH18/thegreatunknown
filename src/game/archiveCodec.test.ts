import { expect, it } from 'vitest'
import type { Authority, FieldSample, FlightRecord, MissionLedger } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { emptyMissions, reportLimit } from '../core/missions'
import { emptyShipLog } from '../core/ports'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { reportBatch, serialize } from './archiveCodec'
import { archiveCounts, archiveWeight } from './archivePressure'
import { assembler, authorize, pieces } from './chunkedCodec'
import { digest, partLimit } from './chunkedDigest'
import { currentRecord, flightEnvelope, verifyFlight } from './flightRecord'
import { createProgression } from './index'

const header = { mode: 'sandbox', seed: 7, time: -0, revision: 8 } as const
const signal = new AbortController().signal
const authority: Authority = {
  mode: 'sandbox',
  seed: 7,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? solarSystem().star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: 'sun',
      landable: id === 'earth' || id === 'moon' || id.startsWith('world/'),
    })),
}

function campaign(length: number): FlightRecord {
  const ids = Array.from({ length }, (_, i) => 'world/' + i)
  const game = createProgression(header.mode, header.seed)
  const journal = {
    ...game.journal,
    objective: 'Literal "\\u0000list" and "\\u0000"',
    sampled: ids,
    visited: ids,
    discoveries: ids.map((bodyId, i) => ({
      time: -0,
      name: '𐐀é ' + i,
      first: true,
      bodyId,
    })),
    resources: length * 2,
    data: length * 4,
  }
  game.dispose()
  return {
    version: 3,
    voyage: {
      version: 2,
      snapshot: {
        version: 1,
        generatorVersion: 1,
        time: -0,
        system: solarSystem().star,
        targetId: null,
        journal,
        ship: createShip('earth', {
          position: { x: 6800000, y: -0, z: 0 },
          velocity: { x: 1e-14, y: 7600, z: 0 },
        }),
        nodes: [],
      },
      prefix: {
        source: 'v1',
        time: -0,
        systemId: 'sun',
        landedOn: null,
        visits: length,
        discoveries: length,
        completed: false,
      },
      events: ids.map((bodyId, i) => ({
        bodyId,
        sequence: i + 1,
        systemId: 'sun',
        kind: 'landing',
        time: -0,
      })),
    },
    temperatureK: 300,
    shieldKg: 24,
  }
}

function outing() {
  const initial = campaign(1)
  const { voyage } = initial
  const surface = { bodyId: 'world/0', latitude: -0, longitude: -20, altitude: 8 }
  const walker = { ...surface, longitude: -20.01, altitude: -0, heading: -0, distance: 1234.5 }
  const samples: FieldSample[] = [{ ...surface, kind: 'ridge', altitude: -0, time: -0 }]
  return {
    ...initial,
    version: 5 as const,
    surface,
    expedition: { walker, samples },
    voyage: {
      ...voyage,
      snapshot: {
        ...voyage.snapshot,
        ship: { ...voyage.snapshot.ship, frameId: surface.bodyId, landed: true },
      },
    },
  }
}

it.each([3, 4] as const)(
  'opens a v%i slot without changing its local or cloud bytes',
  async (version) => {
    const base = campaign(0)
    const original = version === 3 ? base : { ...base, version, surface: null }
    const bytes = await serialize(header, original, signal)
    const graph = assembler()
    for (const part of pieces(header, original)) graph.append(part)
    const verified = await authorize(header.mode, graph.finish(header), authority, signal)
    const current = currentRecord(verified)
    expect(current.version).toBe(7)
    expect(current.missions).toStrictEqual(emptyMissions())
    expect(current.shipLog).toStrictEqual(emptyShipLog())
    expect(current.surface).toBeNull()
    expect(current.expedition).toEqual({ walker: null, samples: [] })
    expect(current.voyage).toEqual(original.voyage)
    expect(await serialize(header, verified, signal)).toEqual(bytes)
    expect(await serialize(header, original, signal)).toEqual(bytes)
    expect(
      flightEnvelope(
        JSON.parse(new TextDecoder().decode(await serialize(header, current, signal))).record,
      ),
    ).toEqual(current)
  },
)

it('keeps a parked v4 ship and signed coordinates without inventing a walker', async () => {
  const { voyage, temperatureK, shieldKg, surface } = outing()
  const original = { version: 4 as const, voyage, temperatureK, shieldKg, surface }
  const bytes = await serialize(header, original, signal)
  const verified = await verifyFlight(original, authority, signal)
  const current = currentRecord(verified)
  expect(current).toStrictEqual({
    ...original,
    version: 7,
    expedition: { walker: null, samples: [] },
    shipLog: emptyShipLog(),
    missions: emptyMissions(),
  })
  expect(current.surface?.latitude).toBe(-0)
  expect(await serialize(header, verified, signal)).toEqual(bytes)
})

it('captures the boots and field log before a world lookup and preserves signed zero', async () => {
  const input = outing()
  const before = structuredClone(input)
  const pending = verifyFlight(input, authority, signal)
  input.surface.latitude = 50
  input.expedition.walker.heading = 180
  Object.assign(input.expedition.samples[0]!, { latitude: 45 })
  input.expedition.samples.length = 0
  const result = await pending
  expect(result).toStrictEqual(before)
  if (result.version !== 5) throw Error('Wrong version')
  const { expedition } = result
  for (const entry of [expedition, expedition.walker, expedition.samples, expedition.samples[0]])
    expect(Object.isFrozen(entry)).toBe(true)
  const bytes = await serialize(header, result, signal)
  const decoded = JSON.parse(new TextDecoder().decode(bytes))
  expect(decoded).toStrictEqual({ header, record: before })
  expect(await verifyFlight(decoded.record, authority, signal)).toStrictEqual(result)
})

it('rejects malformed expeditions, detached walkers and later archive versions', () => {
  const record = outing()
  const { walker, samples } = record.expedition
  for (const patch of [
    { version: 8 },
    { version: 7 },
    { version: 6 },
    { version: 4 },
    { expedition: undefined },
    { expedition: null },
    { expedition: { samples } },
    { expedition: { walker } },
    { expedition: { walker, samples, extra: 1 } },
    { expedition: { walker: undefined, samples } },
  ])
    expect(() => flightEnvelope(Object.assign({}, record, patch))).toThrow()
  expect(() =>
    flightEnvelope({ ...currentRecord(campaign(0)), expedition: record.expedition }),
  ).toThrow()
  for (const patch of [
    { bodyId: 'moon' },
    { latitude: NaN },
    { latitude: -91 },
    { longitude: 180.01 },
    { altitude: 16_001 },
    { altitude: -16_001 },
    { heading: Infinity },
    { heading: 360 },
    { heading: -1 },
    { distance: -1 },
    { distance: Infinity },
    { extra: true },
  ]) {
    expect(() =>
      flightEnvelope({ ...record, expedition: { walker: { ...walker, ...patch }, samples } }),
    ).toThrow()
  }
})

it('checks the v7 ledger before traversing fieldwork or voyage lists', async () => {
  const input = currentRecord(outing())
  let touched = false
  const fail = () => {
    touched = true
    throw Error('Unexpected traversal')
  }
  const samples = Object.defineProperty([{}], 0, { get: fail, enumerable: true })
  const voyage = Object.defineProperty({ ...input.voyage }, 'events', { get: fail })
  for (const missions of [
    null,
    undefined,
    { active: null },
    { active: null, reports: new Array(reportLimit + 1) },
    { active: null, reports: [], merit: 50 },
  ]) {
    const invalid = Object.assign({}, input, {
      missions,
      voyage,
      expedition: { walker: null, samples },
    })
    await expect(verifyFlight(invalid, authority, signal)).rejects.toThrow()
    expect(touched).toBe(false)
  }
  const { missions, ...missing } = input
  expect(() => flightEnvelope(missing as FlightRecord)).toThrow()
  expect(() => flightEnvelope({ ...missing, version: 6, ...{ missions } })).toThrow()
})

it('requires a dense, bounded, chronological field log with distinct physical sites', () => {
  const record = outing()
  const row = record.expedition.samples[0]!
  const check = (samples: unknown) =>
    flightEnvelope({
      ...record,
      expedition: { walker: null, samples: samples as FieldSample[] },
    })
  for (const patch of [
    { kind: 'dust' },
    { bodyId: 'local/earth/1' },
    { latitude: 91 },
    { longitude: -181 },
    { latitude: NaN },
    { altitude: 16_000.01 },
    { altitude: -Infinity },
    { time: NaN },
    { time: 1 },
    { time: -1 },
    { extra: true },
  ])
    expect(() => check([{ ...row, ...patch }])).toThrow()
  for (const bad of [
    null,
    {},
    [null],
    new Array(1),
    Object.assign([row], { extra: true }),
    new Array(sampleLimit + 1),
    [row, { ...row, kind: 'core', latitude: 0, altitude: 4 }],
    [
      { ...row, longitude: -180 },
      { ...row, longitude: 180 },
    ],
    [
      { ...row, latitude: 90 },
      { ...row, latitude: 90, longitude: 25 },
    ],
  ])
    expect(() => check(bad)).toThrow()
  Object.assign(record.voyage.prefix, { time: -10 })
  expect(() => check([row, { ...row, latitude: 1, time: -2 }])).toThrow()
  expect(() => check([row, { ...row, bodyId: 'moon' }])).not.toThrow()
})

it('looks up sample bodies in the visited system at collection time, including after a jump home', async () => {
  const remote = 'hyg/42'
  const bodyId = remote + '/disk/p1'
  const base = currentRecord(campaign(0))
  const { voyage } = base
  const { snapshot } = voyage
  const trip = {
    ...base,
    voyage: {
      ...voyage,
      prefix: { ...voyage.prefix, time: -10 },
      snapshot: { ...snapshot, journal: { ...snapshot.journal, visited: [remote, bodyId, 'sun'] } },
      events: [
        { sequence: 1, time: -9, systemId: remote, bodyId: remote, kind: 'arrival' as const },
        { sequence: 2, time: -8, systemId: remote, bodyId, kind: 'primary' as const },
        { sequence: 3, time: -3, systemId: 'sun', bodyId: 'sun', kind: 'arrival' as const },
      ],
    },
  }
  const lookup: Authority = {
    ...authority,
    bodies: async (ids) =>
      ids.map((id) => ({
        id,
        systemId: id === remote || id === bodyId ? remote : 'sun',
        landable: id !== remote,
      })),
  }
  const collected = {
    bodyId,
    latitude: -0,
    longitude: 180,
    altitude: -30,
    kind: 'core' as const,
    time: -4,
  }
  const verify = (change: Partial<FieldSample> = {}, world = lookup) =>
    verifyFlight(
      {
        ...trip,
        expedition: { walker: null, samples: [{ ...collected, ...change }] },
      },
      world,
      signal,
    )
  await expect(verify()).resolves.toMatchObject({ expedition: { samples: [collected] } })
  for (const change of [
    { bodyId: remote },
    { bodyId: 'sun' },
    { bodyId: 'earth', time: -2 },
    { bodyId: 'not-visited' },
    { time: -8.5 },
    { time: -2 },
  ])
    await expect(verify(change)).rejects.toThrow()
  for (const identity of [
    null,
    { id: bodyId, systemId: remote, landable: false },
    { id: 'wrong', systemId: remote, landable: true },
  ])
    await expect(
      verify(
        {},
        {
          ...lookup,
          bodies: async (ids, s) =>
            (await lookup.bodies(ids, s)).map((row) => (row?.id === bodyId ? identity : row)),
        },
      ),
    ).rejects.toThrow()
})

it('accepts a sample from a legacy landed prefix on a known solid body', async () => {
  const record = currentRecord(campaign(0))
  const input = {
    ...record,
    voyage: { ...record.voyage, prefix: { ...record.voyage.prefix, landedOn: 'earth' } },
    expedition: {
      walker: null,
      samples: [{ ...outing().expedition.samples[0]!, bodyId: 'earth' }],
    },
  }
  await expect(verifyFlight(input, authority, signal)).resolves.toStrictEqual(input)
  await expect(
    verifyFlight({ ...input, voyage: record.voyage }, authority, signal),
  ).rejects.toThrow()
})

it('does not place a sample before the first known touchdown', async () => {
  const input = outing()
  Object.assign(input.voyage.prefix, { time: -10 })
  Object.assign(input.expedition.samples[0]!, { time: -1 })
  await expect(verifyFlight(input, authority, signal)).rejects.toThrow()
})

it.each([0, 1, 512, 513, 1024, 1025, sampleLimit])(
  'agrees on canonical v5 bytes with %i samples in the streamed and local codecs',
  async (length) => {
    const original = outing()
    const first = original.expedition.samples[0]!
    original.expedition.samples = Array.from({ length }, (_, i) => ({
      ...first,
      longitude: -i / 100,
    }))
    const captured = await verifyFlight(original, authority, signal)
    const bytes = await serialize(header, captured, signal)
    const graph = assembler()
    let offset = 0
    for (const part of pieces(header, captured)) {
      expect(part.every((v, i) => v === bytes[offset + i])).toBe(true)
      graph.append(part)
      offset += part.length
    }
    expect(offset).toBe(bytes.byteLength)
    const restored = await authorize('sandbox', graph.finish(header), authority, signal)
    expect(restored).toStrictEqual(original)
    if (restored.version !== 5) throw Error('Wrong wire version')
    expect(restored.expedition.walker?.heading).toBe(-0)
    if (length) expect(restored.expedition.samples[0]?.longitude).toBe(-0)
  },
)

it('requires the samples list for v5, refuses it in v4 and rejects over-capacity fieldwork', async () => {
  const input = outing()
  const parts = [...pieces(header, flightEnvelope(input))].map((b) => new TextDecoder().decode(b))
  function finish(rows: string[]) {
    const graph = assembler()
    for (const row of rows) graph.append(new TextEncoder().encode(row))
    return graph.finish(header)
  }
  const field = ',"samples":'
  const at = parts.findIndex((part) => part.endsWith(field))
  const before = parts.slice(0, at)
  const [frame, , next, ...after] = parts.slice(at)
  expect(finish([...before, frame!, '[]', next!, ...after]).version).toBe(5)
  const joined = frame!.slice(0, -field.length) + next!
  expect(() => finish([...before, joined, ...after])).toThrow()
  expect(() => finish(parts.map((s) => s.replace('"version":5,', '"version":4,')))).toThrow()
  input.expedition.samples = Array.from({ length: sampleLimit + 1 }, (_, i) => ({
    ...input.expedition.samples[0]!,
    longitude: i / 100,
  }))
  expect(() => [...pieces(header, input)]).toThrow()
  await expect(authorize('sandbox', input, authority, signal)).rejects.toThrow()
})

it('isolates a captured landing and rejects mismatched or unbounded surface records', () => {
  const record = currentRecord(campaign(0))
  const ship = record.voyage.snapshot.ship
  const site = { bodyId: ship.frameId, latitude: 15, longitude: -17, altitude: 8 }
  expect(() => flightEnvelope({ ...record, surface: site })).toThrow()
  const voyage = {
    ...record.voyage,
    snapshot: { ...record.voyage.snapshot, ship: { ...ship, landed: true } },
  }
  const landed = { ...record, voyage, surface: site }
  const before = currentRecord(landed)
  site.longitude = 0
  expect(before.surface?.longitude).toBe(-17)
  for (const patch of [
    { bodyId: 'moon' },
    { latitude: 91 },
    { longitude: 181 },
    { altitude: Infinity },
    { height: 3 },
  ]) {
    expect(() => flightEnvelope({ ...landed, surface: { ...site, ...patch } })).toThrow()
  }
  expect(() => flightEnvelope({ ...landed, surface: null })).toThrow()
  expect(() => flightEnvelope({ ...campaign(0), voyage })).toThrow()
})

it.each([0, 1024, 1025, 2048, 2049])('matches C807 JSON bytes at %i entries', async (n) => {
  const record = campaign(n)
  const json = JSON.stringify({ header, record }, (_, v: unknown) =>
    Object.is(v, -0) ? '\0' : v,
  ).replaceAll('"\\u0000"', '-0')
  const bytes = await serialize(header, record, new AbortController().signal)
  const expected = new TextEncoder().encode(json)
  expect(bytes.length).toBe(expected.length)
  expect(bytes.every((b, i) => b === expected[i])).toBe(true)
  expect(bytes.byteLength).toBe(bytes.buffer.byteLength)
})

it('allows cancellation between capture and encoding a long list', async () => {
  const stop = new AbortController()
  const task = serialize(header, campaign(1025), stop.signal)
  stop.abort()
  await expect(task).rejects.toBe(stop.signal.reason)
})

function surveys(count: number) {
  const base = currentRecord(campaign(count))
  const { voyage } = base
  const { snapshot } = voyage
  const time = -10 * (count + 1)
  const visited = snapshot.journal.visited.map((id) => id.padEnd(256, 'x'))
  const journal = {
    ...snapshot.journal,
    visited,
    sampled: visited.slice(),
    discoveries: snapshot.journal.discoveries.map((d, i) => ({ ...d, bodyId: visited[i]!, time })),
  }
  const missions: MissionLedger = {
    active:
      count === reportLimit
        ? null
        : {
            kind: 'field',
            bodyId: visited[0]!,
            fromId: visited[0]!,
            systemId: 'sun',
            started: -1,
            reference: null,
            proofs: [],
          },
    reports: visited.map((bodyId, i) => {
      const started = time + 10 * i + 1
      const reading = {
        type: 'reading' as const,
        bodyId,
        height: 200000,
        speed: 5000,
        z: -0,
        elevation: -0,
      }
      return {
        kind: 'baseline',
        bodyId,
        systemId: 'sun',
        fromId: bodyId,
        reference: null,
        started,
        filed: started + 5,
        proofs: [
          { ...reading, time: started + 1, x: 1, y: 0 },
          { ...reading, time: started + 4, x: 0, y: 1 },
        ],
      }
    }),
  }
  return {
    ...base,
    missions,
    voyage: {
      ...voyage,
      prefix: { ...voyage.prefix, time },
      snapshot: { ...snapshot, journal },
      events: [],
    },
  }
}

it.each([1, reportBatch, reportBatch + 1, reportLimit - 1, reportLimit])(
  'round-trips %i filed missions with long IDs and nested readings in bounded parts',
  async (length) => {
    const record = await verifyFlight(surveys(length), authority, signal)
    const bytes = await serialize(header, record, signal)
    const counts = archiveCounts(record)
    expect(counts.missionCount).toBe(Math.min(length + 1, reportLimit))
    expect(archiveWeight(counts)).toBeLessThan(Infinity)
    expect(bytes.length).toBeLessThan(archiveWeight(counts))
    const graph = assembler()
    let offset = 0
    for (const part of pieces(header, record)) {
      expect(part.byteLength).toBeLessThanOrEqual(partLimit)
      expect(digest(part)).toHaveLength(64)
      expect(part.every((v, i) => v === bytes[offset + i])).toBe(true)
      graph.append(part)
      offset += part.length
    }
    expect(offset).toBe(bytes.length)
    const result = await authorize('sandbox', graph.finish(header), authority, signal)
    expect(result).toStrictEqual(record)
    if (!('missions' in result)) throw Error('Missing missions')
    const first = result.missions.reports[0]!.proofs[0]!
    expect(first.type === 'reading' && first.elevation).toBe(-0)
  },
)

it('can cancel a mission-only encoding between report batches', async () => {
  const stop = new AbortController()
  const pending = serialize(header, surveys(reportBatch + 1), stop.signal)
  stop.abort()
  await expect(pending).rejects.toBe(stop.signal.reason)
})
