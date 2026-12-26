import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Job } from '../../src/core/contracts'
import { targets } from '../../src/observatory/contracts'
import { bufferSize } from '../../src/observatory/renderer'
import { resolveTarget } from '../../src/observatory/session'
import { starsJob } from '../../src/universe/stars.worker'

const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
const jobs = { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose: vi.fn() }

beforeEach(() => vi.stubGlobal('fetch', async () => new Response(catalogue)))
afterEach(() => vi.unstubAllGlobals())

it.each(targets)(
  'resolves $key with independent Sandbox identity and retires it',
  async (target) => {
    const request = new AbortController()
    const { voyage, proof, check } = await resolveTarget(target, jobs, request.signal)
    expect(voyage.authority).toMatchObject({
      mode: 'sandbox',
      seed: target.seed,
      generatorVersion: 1,
    })
    check()
    if (target.key === 'sun' || target.key === 'jupiter') {
      expect(proof).toBeNull()
      expect(voyage.sol.bodies.find((body) => body.id === target.id)?.mass).toBeGreaterThan(0)
    } else {
      expect(proof).toMatchObject({
        row: { id: target.id, seed: target.seed, mode: 'sandbox' },
        time: 0,
        progression: false,
        arrival: null,
      })
      if (target.key === 'pulsar') {
        expect(proof).toMatchObject({
          display: 'refused',
          route: { observation: null, arrival: null, profile: { beam: { halfAngle: 0.1 } } },
        })
      } else if (target.key === 'hole') expect(proof?.display).toBe('telescope')
      else if (target.key === 'nebula') expect(proof).toMatchObject({ cloud: { id: target.id } })
      else expect(proof).toMatchObject({ display: 'anomaly', finding: { kind: target.key } })
    }
    request.abort()
    expect(voyage.stats().disposed).toBe(true)
    expect(check).toThrow()
    expect(jobs.dispose).not.toHaveBeenCalled()
  },
)

it('interrupts resolution without waiting for a stale worker reply', async () => {
  const request = new AbortController()
  let release!: (data: Float64Array) => void
  let started!: (job: Job) => void
  const delayed = new Promise<Float64Array>((resolve) => {
    release = resolve
  })
  const read = new Promise<Job>((resolve) => {
    started = resolve
  })
  const pending = resolveTarget(
    targets[0],
    {
      ...jobs,
      submit(job) {
        started(job)
        return delayed
      },
    },
    request.signal,
  )
  const job = await read
  request.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  release(starsJob(job))
  expect(jobs.dispose).not.toHaveBeenCalled()
})

it('bounds compact buffers on high-DPI displays and thin split views', () => {
  for (const [w, h, ...expected] of [
    [390, 844, 815, 1765],
    [3840, 2160, 1600, 900],
    [8200, 90, 4096, 64],
    [90, 8200, 64, 4096],
    [1, 1, 64, 64],
  ] as const) {
    const [width, height] = bufferSize(w, h, 3)
    expect([width, height]).toEqual(expected)
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(64)
    expect(Math.max(width, height)).toBeLessThanOrEqual(4096)
    expect(width * height).toBeLessThanOrEqual(1440000)
  }
})
