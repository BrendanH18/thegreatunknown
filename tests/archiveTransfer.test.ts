import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { gunzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import type { FlightRecord, Mode } from '../src/core/contracts'
import { isSave } from '../src/core/cloudProtocol'
import { emptyMissions } from '../src/core/missions'
import { emptyShipLog } from '../src/core/ports'
import { transferHeader } from '../src/game/archive'
import { serialize } from '../src/game/archiveCodec'
import { assembler, authorize, pieces } from '../src/game/chunkedCodec'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { previewFlight, saveDetails } from '../src/game/saveDetails'
import { saveDescription } from '../src/ui/saveDescription'
import { flightSurface } from '../src/flight/journeyOrbit'
import { transferWorlds } from '../src/flight/transferWorld'
import { offsetPoint, siteDistance } from '../src/planet/footing'
import { createLandingMap } from '../src/planet/landingMap'
import { solarSystem } from '../src/universe/sol'
import { receive, saveApi } from '../tools/cloud/api'
import { digest } from '../tools/cloud/storage'
import { issuer, listen, signing, testStorage } from './cloudFixture'

const signal = new AbortController().signal
const worlds = transferWorlds({
  async submit() {
    throw Error('Unexpected star request in Sol')
  },
  stats: () => ({}),
  dispose() {},
})
const open = (mode: Mode) => worlds(mode, 1, signal)

// Saved by the codecs on ee964db0 (Earth survey), de23a79e (lunar landing),
// 097d4c42 (lunar walk) and 162a7c52 (Earth berth). Keep the original bytes.
function legacy(version: 3 | 4 | 5 | 6) {
  return readFileSync('tests/fixtures/archive/flight-v' + version + '.txt')
}

test.each([
  [3, 'Earth orbit'],
  [4, 'Landed on Moon'],
  [5, 'Exploring Moon'],
  [6, 'Docked at Meridian'],
] as const)('describes v%i without inventing a save date', (version, location) => {
  const record: FlightRecord = JSON.parse(legacy(version).toString()).record
  const details = saveDetails(record)
  expect(details.preview).toEqual({
    location,
    surveyed: record.voyage.snapshot.journal.discoveries.length,
  })
  expect(saveDescription(details)).toMatch(/worlds? surveyed · Save date unavailable$/)
})

test('labels an orbit of either star in a pair by its own name', () => {
  const record: FlightRecord = JSON.parse(legacy(3).toString()).record
  const { snapshot } = record.voyage
  const id = 'gen/1/11,0,1/1'
  const location = (frameId: string) => {
    Object.assign(snapshot, { system: { ...snapshot.system, id, name: 'TGU 11,0,1 1' } })
    Object.assign(snapshot.ship, { frameId })
    return previewFlight(record)?.location
  }
  expect(location(id)).toBe('TGU 11,0,1 1 orbit')
  expect(location(id + '/binary/b')).toBe('TGU 11,0,1 1 B orbit')
  expect(location(id + '/disk/p0')).toBe('World 1 orbit · TGU 11,0,1 1')
})

test.each([3, 4, 5, 6] as const)(
  'opens and transfers release v%i without rewriting the archive',
  async (version) => {
    const bytes = legacy(version)
    const header = transferHeader(bytes)
    const world = await open(header.mode)
    try {
      const record: FlightRecord = JSON.parse(bytes.toString()).record
      expect(record.version).toBe(version)
      expect(record).not.toHaveProperty('missions')
      if (version === 6)
        expect(record).toMatchObject({
          shipLog: {
            outfit: { finish: 'cobalt', payload: 'spectrometer' },
            berth: { bodyId: 'earth' },
            calls: [{ bodyId: 'earth', count: 1 }],
          },
        })
      else expect(record).not.toHaveProperty('shipLog')
      if (version === 5)
        expect(record).toMatchObject({
          expedition: { walker: { bodyId: 'moon' }, samples: [{ bodyId: 'moon', kind: 'core' }] },
        })
      const verified = await verifyFlight(record, world.authority, signal)
      await world.verifyStart(verified)
      expect(Buffer.from(await serialize(header, verified, signal))).toEqual(bytes)
      const graph = assembler()
      const parts = [...pieces(header, verified)]
      for (const part of parts) graph.append(part)
      expect(Buffer.concat(parts)).toEqual(bytes)
      const loaded = await authorize(header.mode, graph.finish(header), world.authority, signal)
      const upgraded = currentRecord(loaded)
      expect(upgraded).toStrictEqual({
        surface: null,
        expedition: { walker: null, samples: [] },
        shipLog: emptyShipLog(),
        ...record,
        version: 7,
        missions: emptyMissions(),
      })
      expect(await verifyFlight(upgraded, world.authority, signal)).toStrictEqual(upgraded)
      const { data } = await receive(
        Readable.from([bytes]),
        bytes.length,
        digest(bytes),
        header.mode,
      )
      expect(gunzipSync(data.compressed)).toEqual(bytes)
    } finally {
      world.dispose()
    }
  },
)

test.each([
  [3, 'inside Earth'],
  [3, 'empty burn'],
  [3, 'unaffordable burn'],
  [4, 'unsupported landing'],
  [4, 'misplaced gear'],
  [5, 'walker above the ground'],
  [6, 'displaced berth'],
] as const)('rejects an unplayable v%i transfer before adoption (%s)', async (version, damage) => {
  const file = JSON.parse(legacy(version).toString())
  const { ship, nodes, time } = file.record.voyage.snapshot
  if (damage === 'inside Earth') ship.position = { x: 100, y: 200, z: 300 }
  else if (damage === 'displaced berth') ship.position.x += 120
  else if (damage === 'walker above the ground') file.record.expedition.walker.altitude += 120
  else if (version === 4) {
    // Matching position and altitude alone are insufficient to prove support.
    const lift = damage === 'misplaced gear' ? 0.1 : 120
    const p = ship.position
    const ratio = 1 + lift / Math.hypot(p.x, p.y, p.z)
    p.x *= ratio
    p.y *= ratio
    p.z *= ratio
    file.record.surface.altitude += lift
  } else {
    const prograde = damage === 'empty burn' ? 0 : 24
    ship.fuel = 1
    nodes.push({ time: time + 60, prograde, normal: 0, radial: 0 })
  }
  const world = await open(file.header.mode)
  try {
    const record = await verifyFlight(file.record, world.authority, signal)
    await expect(world.verifyStart(record)).rejects.toThrow(RangeError)
  } finally {
    world.dispose()
  }
})

test('checks a walker against the ship even when the stored landing site is rounded', async () => {
  const { record, header } = JSON.parse(legacy(5).toString())
  const moon = solarSystem().bodies.find((body) => body.id === 'moon')!
  const map = createLandingMap(flightSurface(header.seed))
  const world = await open(header.mode)
  try {
    const { ship, time } = record.voyage.snapshot
    const parked = map.read(moon, ship, time)
    const { walker } = record.expedition
    // Both descriptions are within the angular tolerance. Only the ship's
    // actual position determines whether the suit is clear of its gear.
    for (const direction of [-1, 1]) {
      record.surface.latitude = parked.latitude + direction * 0.000008
      offsetPoint(moon.radius, record.surface, 0, 5.15, walker)
      walker.altitude = map.inspect(moon, walker).height
      const verified = await verifyFlight(record, world.authority, signal)
      expect(siteDistance(moon.radius, record.surface, walker)).toBeCloseTo(5.15)
      if (direction < 0) {
        expect(siteDistance(moon.radius, parked, walker)).toBeLessThan(5.1)
        await expect(world.verifyStart(verified)).rejects.toThrow('Inconsistent surface walk')
      } else {
        expect(siteDistance(moon.radius, parked, walker)).toBeGreaterThan(5.1)
        await world.verifyStart(verified)
      }
    }
  } finally {
    world.dispose()
    map.dispose()
  }
})

test('uploads a v5 expedition, v6 berth and v7 mission history and refuses stale devices', async () => {
  const original = legacy(5)
  const header = transferHeader(original)
  const previous: FlightRecord = JSON.parse(original.toString()).record
  if (previous.version !== 5) throw Error('Wrong fixture')
  const { snapshot } = previous.voyage
  const time = snapshot.time + 6000
  // An archive fixture. Physical pose verification belongs to flight activation.
  const aboard: FlightRecord = {
    ...previous,
    version: 6,
    surface: null,
    expedition: { walker: null, samples: previous.expedition.samples },
    voyage: {
      ...previous.voyage,
      snapshot: {
        ...snapshot,
        time,
        ship: { ...snapshot.ship, hold: 'damp', landed: false },
      },
    },
    shipLog: {
      outfit: { finish: 'graphite', payload: 'relay' },
      berth: { bodyId: 'moon', time: time - 30 },
      calls: [{ bodyId: 'moon', first: time - 30, last: time - 30, count: 1 }],
    },
  }
  const moon = { bodyId: 'moon', fromId: 'moon', systemId: 'sun', reference: null }
  const departed: FlightRecord = {
    ...aboard,
    version: 7,
    shipLog: { ...aboard.shipLog, berth: null },
    voyage: {
      ...aboard.voyage,
      snapshot: { ...aboard.voyage.snapshot, time: time + 20 },
    },
    missions: {
      active: { ...moon, kind: 'survey', started: time + 10, proofs: [] },
      reports: [
        {
          ...moon,
          kind: 'shakedown',
          started: time - 600,
          filed: time + 5,
          proofs: [
            { type: 'dock', bodyId: 'moon', time: time - 30, call: 1 },
            { type: 'depart', bodyId: 'moon', time: time + 1, payload: 'relay' },
          ],
        },
      ],
    },
  }
  const world = await open(header.mode)
  const origin = 'https://thegreatunknown.space'
  const auth = await signing()
  const user = 'user_' + randomUUID()
  const player = { Authorization: 'Bearer ' + (await auth.token(origin, user)), 'X-Player': user }
  const { storage, close } = testStorage()
  const server = createServer(
    saveApi({ issuer, origin, storage, authenticate: auth.authenticate(origin) }),
  )
  const url = (await listen(server)) + '/api/saves/sandbox'
  const upload = (body: Buffer<ArrayBuffer>, parent?: string, preview?: unknown) =>
    fetch(url, {
      method: 'PUT',
      headers: {
        ...player,
        Origin: origin,
        'Content-Type': 'application/octet-stream',
        'Idempotency-Key': randomUUID(),
        'X-Save-Digest': digest(body),
        ...(preview !== undefined && {
          'X-Save-Preview': encodeURIComponent(JSON.stringify(preview)),
        }),
        ...(parent ? { 'If-Match': '"' + parent + '"' } : { 'If-None-Match': '*' }),
      },
      body,
    })
  try {
    const old = await (await upload(original)).json()
    if (!isSave(old)) throw Error('Missing v5 receipt')
    expect(old.preview).toBeUndefined()
    const verified = await verifyFlight(aboard, world.authority, signal)
    const saved = { ...header, revision: 2, time }
    const bytes = Buffer.from(await serialize(saved, verified, signal))
    const head = await (await upload(bytes, old.id, { location: '<img>', surveyed: -1 })).json()
    if (!isSave(head)) throw Error('Missing v6 receipt')
    expect(head.digest).toBe(digest(bytes))
    expect(head.preview).toBeUndefined()
    expect((await upload(original, old.id)).status).toBe(409)
    const latest = await verifyFlight(departed, world.authority, signal)
    const next = { ...saved, revision: 3, time: time + 20 }
    const payload = Buffer.from(await serialize(next, latest, signal))
    const label = previewFlight(departed)
    const receipt = await (
      await upload(payload, head.id, { ...label, extra: 'not an index field' })
    ).json()
    if (!isSave(receipt)) throw Error('Missing v7 receipt')
    expect(receipt.digest).toBe(digest(payload))
    expect(receipt.preview).toEqual(label)
    expect(receipt.preview?.location).toBe('Moon orbit')
    expect((await upload(bytes, head.id)).status).toBe(409)
    expect((await storage.history(issuer + '/' + user)).sandbox).toEqual([receipt, head, old])
    for (const [entry, expected, source] of [
      [old, original, previous],
      [head, bytes, aboard],
      [receipt, payload, departed],
    ] as const) {
      const download = await fetch(url + '/' + entry.id, { headers: player })
      const copy = Buffer.from(await download.arrayBuffer())
      expect(download.headers.get('X-Save-Digest')).toBe(digest(copy))
      expect(copy).toEqual(expected)
      const read = await verifyFlight(JSON.parse(copy.toString()).record, world.authority, signal)
      expect(read).toStrictEqual(source)
      expect(currentRecord(read)).toStrictEqual(currentRecord(source))
    }
  } finally {
    world.dispose()
    await server[Symbol.asyncDispose]()
    await close()
  }
})
