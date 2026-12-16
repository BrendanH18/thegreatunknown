import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import * as reports from '../../src/diagnostics/report'
import type { Evidence } from '../../src/diagnostics/report'
import { assess, verify } from '../../tools/perf/release/evidence'

const sha = 'cd'.repeat(20)

it('keeps native release closed while ordinary CI describes the ten missing checks', () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ['tools/perf/release/evidence.ts', ...args], { encoding: 'utf8' })
  const empty = run()
  expect(empty.status).toBe(1)
  expect(empty.stdout.match(/unknown/g)).toHaveLength(10)
  const coverage = run('--coverage')
  expect(coverage.status).toBe(0)
  expect(coverage.stdout).toContain('Native M8 acceptance unknown')
  expect(run('--coverage', 'bad.json').status).toBe(1)
})

it('refuses v1 or forged reports even before the combined v2 release', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-'))
  try {
    const file = join(dir, 'old.json')
    writeFileSync(
      file,
      JSON.stringify({
        schema: 1,
        data: { sha, scenarioVersion: 1 },
        results: { startup: 'pass' },
      }),
    )
    await expect(verify([file], sha)).rejects.toThrow()
  } finally {
    rmSync(dir, { recursive: true })
  }
})

// Boundary inputs for the validator only. They never go to a release directory.
function matrix() {
  const passes: Evidence[] = []
  function add(
    scenario: Evidence['scenario'],
    browser: 'safari' | 'chrome',
    device: 'm-series-mac' | 'iphone' | 'ipad' = 'm-series-mac',
  ) {
    const os = device === 'iphone' ? 'ios' : device === 'ipad' ? 'ipados' : 'macos'
    const owner = { device, os, browser, version: '1', attested: true, normalPower: true } as const
    const base = { sha, scenarioVersion: 2, owner }
    const id = passes.length
    if (scenario === 'startup') {
      passes.push({
        ...base,
        scenario,
        result: {
          startupMs: 6000 - id,
          startupBytes: 15000000,
          cold: true,
          freshContext: true,
          sameHost: true,
          mbps: 50,
          rttMs: 50,
        },
      })
      return
    }
    const terrain = scenario === 'terrain'
    const heap = scenario === 'heap'
    const low = scenario === 'low'
    const frames = terrain ? 601 : heap ? 36001 : 3601
    const result = {
      issue: null,
      tasksCovered: terrain,
      routeComplete: true,
      width: low ? 1920 : 2560,
      height: low ? 1080 : 1440,
      backend: 'webgpu' as const,
      frames,
      warmupMs: terrain ? 0 : 15000,
      elapsedMs: ((frames - 1) * 1000) / 60,
      longestMs: 20,
      intervalP95: 17,
      simulationP95: 3 - id / 100,
      submissionP95: 5,
      gpuSamples: frames,
      gpuInvalid: false,
      gpuP95: 12,
      minima: heap ? Array.from({ length: 10 }, (_, minute) => 1000000 + minute) : [],
      terrainMaxLevel: terrain ? 18 : -1,
      ...(terrain && {
        traverse: { finalIntervalMs: 16, syncSamples: frames, syncMs: 50, taskMs: 50 },
      }),
      terrain: terrain
        ? [0, 18, 0, -1].map((level, i) => ({
            level,
            frame: (i + 1) * 60,
            atMs: (i + 1) * 1000,
            intervals: [16, 16, 16],
            syncMs: 50,
            taskMs: 50,
          }))
        : [],
    }
    passes.push({
      ...base,
      scenario,
      result,
      calibration: { intervals: 600, ms: 5000, median: 1000 / 120, p95: 9 },
      manualConfirmed: scenario === 'native',
    })
  }
  for (const browser of ['safari', 'chrome'] as const)
    for (let i = 0; i < 3; i++) {
      add('startup', browser)
      add('high', browser)
      add('terrain', browser)
      if (browser === 'chrome') add('low', browser)
    }
  add('heap', 'chrome')
  add('native', 'safari', 'iphone')
  add('native', 'safari', 'ipad')
  return passes
}

it('keeps ten identical heap minima open even with complete metadata', () => {
  const passes = matrix()
  const heap = passes.find((p) => p.scenario === 'heap')!
  if (heap.scenario !== 'heap' || typeof heap.result === 'string') throw Error()
  heap.result = { ...heap.result, minima: Array<number>(10).fill(1000000) }
  expect(assess(passes, reports.score)).toEqual([
    `Pass ${passes.indexOf(heap) + 1} integrated-chrome/heap trend unknown`,
  ])
})

it('rejects a repeated observation, mixed versions, missing passes and unconfirmed phone controls', () => {
  const passes = matrix()
  const review = () => assess(passes, reports.score)
  if (!('importPacket' in reports)) {
    expect(review).toThrow()
    return
  }
  expect(review()).toEqual([])
  const first = passes[0]!
  const second = passes[3]!
  if (first.scenario !== 'startup' || second.scenario !== 'startup') throw Error()
  second.result = { ...second.result, startupMs: first.result.startupMs }
  second.result.mbps++
  second.owner.version = '2'
  const phone = passes.at(-2)!
  if (phone.scenario !== 'native') throw Error()
  phone.manualConfirmed = false
  passes.pop()
  expect(review().join(' ')).toMatch(/duplicate observation/)
  expect(review().join(' ')).toMatch(/mixed configurations/)
  expect(review().join(' ')).toMatch(/manual unknown/)
  expect(review().join(' ')).toMatch(/ipad-safari\/native unknown/)
  first.owner = { ...first.owner, device: 'boat', os: 'linux', browser: 'chromium' }
  expect(review().join(' ')).toContain('boat-chromium/startup unsupported')
  const high = passes[1]!
  if (high.scenario !== 'high' || typeof high.result === 'string') throw Error()
  high.calibration = { intervals: 300, ms: 5005, median: 16.68, p95: 17 }
  high.result = { ...high.result, frames: 3597, gpuSamples: 0, gpuP95: -1 }
  expect(review().join(' ')).toContain('cadence refresh-limited')
  expect(review().join(' ')).toContain('gpu unknown')
})

it('fails over-budget or incomplete v2 evidence even alongside passing attempts', async () => {
  const passes = matrix()
  if (!('exportPacket' in reports) || typeof reports.exportPacket !== 'function') {
    expect(() => reports.exportReport(passes[0]!)).toThrow()
    return
  }
  const dir = mkdtempSync(join(tmpdir(), 'packets-'))
  try {
    const files = []
    for (const [start, end] of [
      [0, 9],
      [9, 22],
      [22, 23],
      [23, 24],
    ] as const) {
      const file = join(dir, start + '.json')
      writeFileSync(file, reports.exportPacket(passes.slice(start, end)))
      files.push(file)
    }
    expect(await verify(files, sha)).toEqual([])
    await expect(verify(files, 'de'.repeat(20))).rejects.toThrow()
    expect((await verify([...files, files[0]!], sha)).join(' ')).toContain('duplicate observation')
    const extra = structuredClone(passes[0]!)
    if (extra.scenario !== 'startup') throw Error()
    const file = join(dir, 'single.json')
    for (const [ms, bytes, expected] of [
      [6001, 15_000_000, 'fail'],
      [6000, 15_000_001, 'fail'],
      [-1, 0, 'unknown'],
    ] as const) {
      extra.result = { ...extra.result, startupMs: ms, startupBytes: bytes }
      writeFileSync(file, reports.exportReport(extra))
      expect((await verify([...files, file], sha)).join(' ')).toContain('startup ' + expected)
    }
    const terrain = passes[2]!
    if (terrain.scenario !== 'terrain' || typeof terrain.result === 'string') throw Error()
    const r = terrain.result
    const t = r.traverse!
    // The four crossing windows stay in budget in every case.
    for (const change of [
      { longestMs: 60 },
      { longestMs: 400 },
      { longestMs: 950 },
      { traverse: { ...t, syncMs: 51 } },
      { traverse: { ...t, taskMs: 51 } },
      { traverse: { ...t, finalIntervalMs: 51 } },
    ]) {
      const json = reports.exportReport({ ...terrain, result: { ...r, ...change } })
      writeFileSync(file, json)
      expect(await verify([...files, file], sha)).toEqual([
        'Pass 25 mac-safari/terrain crossings fail',
      ])
      writeFileSync(file, json.replace('"crossings":"fail"', '"crossings":"pass"'))
      await expect(verify([file], sha)).rejects.toThrow()
    }
    const incomplete = {
      ...r,
      issue: 'incomplete' as const,
      traverse: { ...t, syncSamples: r.frames - 1 },
    }
    const json = reports.exportReport({ ...terrain, result: incomplete })
    writeFileSync(file, json)
    expect(await verify([...files, file], sha)).toEqual([
      'Pass 25 mac-safari/terrain crossings unknown',
    ])
    writeFileSync(file, json.replace('"issue":"incomplete"', '"issue":null'))
    await expect(verify([file], sha)).rejects.toThrow()
  } finally {
    rmSync(dir, { recursive: true })
  }
})
