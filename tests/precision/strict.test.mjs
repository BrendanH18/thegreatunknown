// Run after the default C710 probe. Change only the classified patch on a
// copy of a real passing trace. These signatures come from dd416c1 at 10 m.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { check } from '../../tools/precision/check.mjs'

for (const [name, arc, peak, sectors, meanRadius] of [
  ['webgpu', 85, 27, 5, 0.611],
  ['webgl2', 83, 27, 5, 0.612],
  ['webkit', 101, 30, 4, 0.625],
]) {
  const backend = name === 'webgpu' ? name : 'webgl2'
  const trace = JSON.parse(await readFile(`artifacts/w10/precision-r2/${name}.json`, 'utf8'))
  const ring = { arc, peak, sectors, meanRadius }
  const historical = { requireArc: true }
  test(`${name} clean trace passes only the default`, () => {
    assert.deepEqual(check(trace, backend).ground.arcs, Array(8).fill(0))
    assert.throws(() => check(trace, backend, historical), /missing historical/)
  })
  for (const i of [0, 1, 2, 3, 675, 676, 677, 678]) {
    const where = `${i < 4 ? 'outbound' : 'inbound'} ${trace.rows[i].h} m`
    test(`${name} rejects ${arc} hits on ${where} alone`, () => {
      const copy = globalThis.structuredClone(trace)
      Object.assign(copy.rows[i].ground, ring)
      assert.throws(() => check(copy, backend), {
        message: `polar arc on ${where}`,
        actual: arc,
        expected: 0,
      })
    })
  }
  test(`${name} historical mode still requires both terminals and a bounded arc`, () => {
    const copy = globalThis.structuredClone(trace)
    Object.assign(copy.rows[0].ground, ring)
    assert.throws(() => check(copy, backend, historical), /missing historical/)
    Object.assign(copy.rows[678].ground, ring)
    check(copy, backend, historical)
    copy.rows[0].ground.peak = 19
    assert.throws(() => check(copy, backend, historical), /missing historical/)
    copy.rows[0].ground.peak = peak
    copy.rows[0].ground.arc = 49
    assert.throws(() => check(copy, backend, historical), /missing historical/)
    copy.rows[0].ground.arc = 131
    assert.throws(() => check(copy, backend, historical), assert.AssertionError)
  })
}
