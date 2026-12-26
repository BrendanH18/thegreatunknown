import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import type { Body, Job } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { flightGround, flightReliefBound } from '../../src/planet/flightGround'
import { createFlightTerrain } from '../../src/planet/flightTerrain'
import { litSlotBytes } from '../../src/planet/ground/material'
import { kinds } from '../../src/planet/ground/relief'
import { header, stride, tileLength } from '../../src/planet/ground/tile'
import { terrainJob } from '../../src/planet/terrain.worker'
import { solarSystem } from '../../src/universe/sol'

const bodies = solarSystem().bodies
const mercury = bodies.find((b) => b.id === 'mercury')!
const seed = 1
const direction = new Vector3(1, 0, 0)

function terrain() {
  return createFlightTerrain(seed, createRandom(seed).fork('terrain'))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test('flight skips Earth and unsupported bodies, keys visits by object and relief by stable id', () => {
  const owner = terrain()
  const surface = flightGround(seed)
  const first = owner.pass(mercury)!
  expect(owner.pass(mercury)).toBe(first)
  const copy = { ...mercury }
  expect(owner.pass(copy)).toMatchObject({ seed: first.seed, generation: first.generation + 1 })
  expect(owner.pass(copy)!.body).toBe(copy)
  const height = surface.height(mercury, direction)
  expect(height).not.toBe(flightGround(2).height(mercury, direction))
  for (const body of bodies) {
    if (body.id !== 'earth' && body.kind !== 'star' && body.kind !== 'gas') continue
    expect(owner.pass(body)).toBeUndefined()
    expect(surface.height(body, direction)).toBe(0)
    expect(flightReliefBound(body)).toBe(0)
  }
  const other = owner.pass(bodies.find((b) => b.id === 'phobos')!)!
  expect(other.seed).not.toBe(first.seed)
  expect(flightReliefBound(other.body)).toBeCloseTo(88.64)
  const restored = owner.pass({ ...mercury })!
  expect(restored).not.toBe(first)
  expect(restored.queue).toBe(first.queue)
  expect(restored.seed).toBe(first.seed)
  expect(restored.ground.height(restored.body, direction)).toBe(height)
  expect(first.queue.stats().submitted).toBe(0)
  owner.dispose()
  expect(owner.pass(mercury)).toBeUndefined()
})

test.each(kinds)('%s terrain and flight use identical body-fixed contact heights', (kind) => {
  const body: Body = { ...mercury, id: 'fixture/' + kind, kind }
  const owner = terrain()
  const pass = owner.pass(body)!
  const surface = flightGround(seed)
  expect(pass.seed).toBe(createRandom(seed).fork('terrain').fork(body.id).uint32())
  const data = terrainJob({
    domain: 'terrain',
    key: kind,
    seed: pass.seed,
    id: 1,
    params: new Float64Array([body.radius, 2, 0, 0, 0]),
  })
  const up = new Vector3()
  for (let i = header; i < data.length; i += stride) {
    up.fromArray(data, i + 3)
    const height = surface.height(body, up)
    expect(height).toBe(data[i + 7])
    expect(Math.abs(height)).toBeLessThanOrEqual(flightReliefBound(body))
    if (kind === 'ocean') expect(height).toBeGreaterThanOrEqual(0)
  }
  owner.dispose()
})

test.each([false, true])('bounded cover and teardown with isolation %s', async (shared) => {
  vi.stubGlobal('crossOriginIsolated', shared)
  const stop = vi.fn()
  const jobs: Job[] = []
  let workers = 0
  class DelayedWorker {
    constructor() {
      workers++
    }
    postMessage(job: Job) {
      jobs.push(job)
    }
    terminate = stop
  }
  vi.stubGlobal('Worker', DelayedWorker)
  const owner = terrain()
  const pass = owner.pass(mercury)!
  const { terrainBudget, detailBytes, queue } = pass
  const geometry = terrainBudget.gpu - detailBytes
  expect(geometry).toBe(2 * 438 * litSlotBytes)
  expect(geometry + 2_956_340).toBeLessThan(19_922_944)
  expect(terrainBudget.decoded).toBe((6 + 4 * 144) * (tileLength * 8 + 8))
  const globe = { root: new Group(), update() {}, stats: () => ({}), dispose: vi.fn() }
  const camera = new PerspectiveCamera(12, 16 / 9, 0.02, 1e14)
  const primary = { id: mercury.id, parent: null, position: new Vector3(), velocity: new Vector3() }
  const observer = { ...primary, parent: primary, id: 'eye', position: new Vector3(0, 0, 1e10) }
  const source = { ...primary, parent: primary, id: 'sun', position: new Vector3(1e11, 0, 0) }
  const view = pass.createTerrainView(
    mercury,
    pass.seed,
    pass.pool,
    pass.random.fork(mercury.id),
    globe,
    { initTexture: vi.fn() },
    queue,
  )
  const frame = {
    primary,
    observer,
    source,
    camera,
    time: 0,
    pixelHeight: 4320,
    allowance: terrainBudget.upload,
  }
  view.update(frame)
  expect(workers).toBe(0)
  observer.position.z = mercury.radius + 20
  view.update(frame)
  expect(view.stats().limited).toBe(true)
  expect(view.stats().pending).toBe(6 + 4 * 144)
  expect(workers).toBe(2)
  expect(jobs).toHaveLength(2)
  for (const job of jobs) {
    expect(job.seed).toBe(pass.seed)
    expect(job.key).toBe(mercury.kind)
    expect(!!job.shared).toBe(shared)
  }
  view.dispose()
  expect(queue.stats().detached).toBe(2)
  owner.dispose()
  owner.dispose()
  await Promise.resolve()
  expect(stop).toHaveBeenCalledTimes(2)
  expect(globe.dispose).toHaveBeenCalledOnce()
  expect(queue.stats()).toMatchObject({
    running: 0,
    detached: 0,
    discarded: 2,
    residentBytes: 0,
    outstandingBytes: 0,
    parameterBytes: 0,
  })
})
