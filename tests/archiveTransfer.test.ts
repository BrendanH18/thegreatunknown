import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { gunzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { createRandom } from '../src/core'
import type { FlightRecord, Mode } from '../src/core/contracts'
import { isSave } from '../src/core/cloudProtocol'
import { emptyShipLog } from '../src/core/ports'
import { transferHeader } from '../src/game/archive'
import { serialize } from '../src/game/archiveCodec'
import { assembler, authorize, pieces } from '../src/game/chunkedCodec'
import { currentRecord, verifyFlight } from '../src/game/flightRecord'
import { createVoyage } from '../src/universe'
import { receive, saveApi } from '../tools/cloud/api'
import { digest } from '../tools/cloud/storage'
import { issuer, listen, signing, testStorage } from './cloudFixture'

const signal = new AbortController().signal
const open = (mode: Mode) =>
  createVoyage(
    mode,
    1,
    createRandom(1),
    {
      async submit() {
        throw Error('Unexpected star request in Sol')
      },
      stats: () => ({}),
      dispose() {},
    },
    signal,
  )

// Saved by the release codecs on ee964db0 (Earth survey), de23a79e
// (lunar landing) and 097d4c42 (lunar walk). Keep the original UTF-8 bytes.
function legacy(version: 3 | 4 | 5) {
  return readFileSync('tests/fixtures/archive/flight-v' + version + '.txt')
}

test.each([3, 4, 5] as const)(
  'opens and transfers release v%i without rewriting the archive',
  async (version) => {
    const bytes = legacy(version)
    const header = transferHeader(bytes)
    const world = await open(header.mode)
    try {
      const record: FlightRecord = JSON.parse(bytes.toString()).record
      expect(record.version).toBe(version)
      expect(record).not.toHaveProperty('shipLog')
      if (version === 5)
        expect(record).toMatchObject({
          expedition: { walker: { bodyId: 'moon' }, samples: [{ bodyId: 'moon', kind: 'core' }] },
        })
      const verified = await verifyFlight(record, world.authority, signal)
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
        ...record,
        version: 6,
        shipLog: emptyShipLog(),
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

test('uploads a fitted v6 ship over a v5 expedition and refuses an older device parent', async () => {
  const original = legacy(5)
  const header = transferHeader(original)
  const previous = currentRecord(JSON.parse(original.toString()).record)
  const { snapshot } = previous.voyage
  const time = snapshot.time + 6000
  // An archive fixture. Physical pose verification belongs to flight activation.
  const aboard: FlightRecord = {
    ...previous,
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
  const upload = (body: Buffer<ArrayBuffer>, parent?: string) =>
    fetch(url, {
      method: 'PUT',
      headers: {
        ...player,
        Origin: origin,
        'Content-Type': 'application/octet-stream',
        'Idempotency-Key': randomUUID(),
        'X-Save-Digest': digest(body),
        ...(parent ? { 'If-Match': '"' + parent + '"' } : { 'If-None-Match': '*' }),
      },
      body,
    })
  try {
    const old = await (await upload(original)).json()
    if (!isSave(old)) throw Error('Missing v5 receipt')
    const verified = await verifyFlight(aboard, world.authority, signal)
    const saved = { ...header, revision: 2, time }
    const bytes = Buffer.from(await serialize(saved, verified, signal))
    const head = await (await upload(bytes, old.id)).json()
    if (!isSave(head)) throw Error('Missing v6 receipt')
    expect(head.digest).toBe(digest(bytes))
    expect((await upload(original, old.id)).status).toBe(409)
    expect((await storage.history(issuer + '/' + user)).sandbox).toEqual([head, old])
    for (const [entry, expected] of [
      [old, original],
      [head, bytes],
    ] as const) {
      const download = await fetch(url + '/' + entry.id, { headers: player })
      const copy = Buffer.from(await download.arrayBuffer())
      expect(download.headers.get('X-Save-Digest')).toBe(digest(copy))
      expect(copy).toEqual(expected)
      const read = await verifyFlight(JSON.parse(copy.toString()).record, world.authority, signal)
      expect(currentRecord(read)).toStrictEqual(entry === head ? aboard : previous)
    }
  } finally {
    world.dispose()
    await server[Symbol.asyncDispose]()
    await close()
  }
})
