import { expect, it } from 'vitest'
import { digest, partLimit } from './chunkedDigest'
import { pieces, assembler } from './chunkedCodec'
import { serialize, reportBatch } from './archiveCodec'
import { reportLimit } from '../core/missions'
import { createProgression } from './index'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import type { FlightRecord } from '../core/contracts'

const header = { mode: 'sandbox', seed: 7, time: -0, revision: 2 } as const
const encode = (s: string) => new TextEncoder().encode(s)

it.each([0, 1, 55, 56, 63, 64, 65, 128, 513, partLimit])(
  'SHA-256 agrees with Web Crypto at %i bytes',
  async (n) => {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 3 + 19) % 256)
    const web = await crypto.subtle.digest('SHA-256', bytes)
    expect(digest(bytes)).toBe(
      Array.from(new Uint8Array(web), (b) => b.toString(16).padStart(2, '0')).join(''),
    )
  },
)

it('refuses to digest more than one part', () => {
  expect(() => digest(new Uint8Array(partLimit + 1))).toThrow()
})

it('caps active proofs, nested report proofs and complete report batches during assembly', () => {
  const active = assembler()
  active.append(encode('{"proofs":'))
  expect(() => active.append(encode('[1,2,3,4]'))).toThrow()
  for (const rows of [
    [{ proofs: [1, 2, 3, 4] }],
    new Array(reportBatch + 1).fill({ proofs: [] }),
  ]) {
    const graph = assembler()
    graph.append(encode('{"reports":'))
    expect(() => graph.append(encode(JSON.stringify(rows)))).toThrow()
  }
  const graph = assembler()
  const part = new Array(reportBatch).fill('{"proofs":[]}').join(',')
  graph.append(encode('{"reports":'))
  for (let i = 0; i < reportLimit; i += reportBatch) graph.append(encode((i ? ',' : '[') + part))
  expect(() => graph.append(encode(',{"proofs":[]}]'))).toThrow()
})

it('bounds streamed calls, samples and burns before building the complete graph', () => {
  const batch = new Array(512).fill('0').join(',')
  for (const [field, batches] of [
    ['samples', 4],
    ['nodes', 2],
  ] as const) {
    const graph = assembler()
    graph.append(encode('{"' + field + '":'))
    for (let i = 0; i < batches; i++) graph.append(encode((i === 0 ? '[' : ',') + batch))
    expect(() => graph.append(encode(',1]'))).toThrow()
  }
  for (const extra of [0, 1]) {
    const graph = assembler()
    graph.append(encode('{"visited":'))
    const append = () => graph.append(encode(JSON.stringify(['a'.repeat(partLimit - 4 + extra)])))
    if (extra) expect(append).toThrow()
    else expect(append).not.toThrow()
  }
  const ports = assembler()
  ports.append(encode('{"calls":'))
  expect(() => ports.append(encode('[1,2,3,4,5,6]'))).toThrow()
  const disguised = assembler()
  disguised.append(encode('{"sam\\u0070les":'))
  expect(() => disguised.append(encode('[]'))).toThrow()
})

it.each([0, 1, 511, 512, 513, 1024, 1025])(
  'preserves v3 field order, escaping and signed zeros at %i rows',
  async (n) => {
    const p = createProgression('sandbox', 7)
    const ids = Array.from({ length: n }, (_, i) => 'id/' + i)
    const record: FlightRecord = {
      version: 3,
      voyage: {
        version: 2,
        snapshot: {
          version: 1,
          generatorVersion: 1,
          time: -0,
          system: solarSystem().star,
          ship: createShip('earth', {
            position: { x: 6800000, y: -0, z: 0 },
            velocity: { x: 0, y: 7600, z: 0 },
          }),
          nodes: [],
          targetId: null,
          journal: {
            ...p.journal,
            objective: 'Literal "\\u0000list"',
            visited: ids,
            sampled: ids,
            discoveries: ids.map((bodyId, i) => ({
              bodyId,
              first: true,
              name: '𐐀 ' + i,
              time: -0,
            })),
          },
        },
        prefix: {
          source: 'new',
          time: 0,
          systemId: 'sun',
          landedOn: null,
          visits: 0,
          discoveries: 0,
          completed: false,
        },
        events: ids.map((id, i) => ({
          time: -0,
          bodyId: id,
          systemId: 'sun',
          kind: 'primary',
          sequence: i + 1,
        })),
      },
      temperatureK: 300,
      shieldKg: 24,
    }
    p.dispose()
    const expected = await serialize(header, record, new AbortController().signal)
    const builder = assembler()
    let cursor = 0
    for (const b of pieces(header, record)) {
      expect(b.length).toBeLessThanOrEqual(partLimit)
      expect(b.every((x, i) => expected[cursor + i] === x)).toBe(true)
      builder.append(b)
      cursor += b.length
    }
    expect(cursor).toBe(expected.length)
    expect(builder.finish(header)).toEqual(record)
  },
)
