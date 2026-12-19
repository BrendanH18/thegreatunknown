// Node 24 in Boat. Pass a clean baseline tree with the same locked dependencies.
import assert from 'node:assert/strict'
import console from 'node:console'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { capture, departure, epoch } from '../../../src/physics/lunar.fixture.ts'
import { checkBoundaries } from './check.mjs'

async function load(root) {
  const outDir = await mkdtemp(join(tmpdir(), 'physics50-'))
  const paths = [
    'physics/index',
    'universe/sol',
    'flight/journeyOrbit',
    'flight/ticks',
    'ship/index',
  ]
  try {
    await build({
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'error',
      build: {
        outDir,
        lib: {
          entry: Object.fromEntries(paths.map((p, i) => [i, join(root, 'src', p + '.ts')])),
          formats: ['es'],
          fileName: (_, name) => name + '.mjs',
        },
      },
    })
    const modules = await Promise.all(
      paths.map((_, i) => import(pathToFileURL(join(outDir, i + '.mjs')))),
    )
    const api = Object.assign({}, ...modules)
    const sol = api.solarSystem()
    const surface = api.flightSurface(1)
    return { ...api, sol, surface, chart: api.createForecast(sol, surface) }
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
}

// Each measured pair starts at a different epoch. Alternate the order and
// check every point, velocity, time, closest approach and final ship exactly.
function measure(label, prepare, warmup, count) {
  const before = []
  const after = []
  for (let i = -warmup; i < count; i++) {
    const time = epoch + i / 60
    const run = (api, samples) => {
      const task = prepare(api, time)
      const start = performance.now()
      const result = task.run()
      const us = 1000 * (performance.now() - start)
      task.dispose?.()
      if (i >= 0) samples.push(us)
      return result
    }
    if (i % 2) assert.deepStrictEqual(run(candidate, after), run(baseline, before))
    else assert.deepStrictEqual(run(baseline, before), run(candidate, after))
  }
  function quantile(samples, probability) {
    samples.sort((a, b) => a - b)
    return samples[Math.ceil(probability * count) - 1]
  }
  const medianBefore = quantile(before, 0.5)
  const medianAfter = quantile(after, 0.5)
  console.log({
    label,
    count,
    medianBefore,
    medianAfter,
    p95Before: quantile(before, 0.95),
    p95After: quantile(after, 0.95),
    speedup: medianBefore / medianAfter,
  })
}

assert(process.argv[2], 'Pass the path to the baseline tree.')
const baseline = await load(resolve(process.argv[2]))
const candidate = await load(process.cwd())
console.log(process.version, process.arch, 'CPU microseconds per forecast or 250 simulation ticks')
for (const [name, target, nodes] of [
  ['Earth orbit', 'earth', []],
  ['Moon selected', 'moon', []],
  ['Lunar flyby', 'moon', capture.slice(0, 2)],
  ['Lunar capture', 'moon', capture],
  ['Planned burn', 'earth', [{ time: epoch + 20_000, prograde: 20, normal: 0, radial: 0 }]],
]) {
  measure(
    name,
    ({ chart }, time) => ({
      run() {
        const request = chart.beginPrediction(departure, 'earth', time, target, nodes)
        for (;;) {
          const path = request.step(16)
          if (path) return path
        }
      },
    }),
    60,
    101,
  )
}
for (const warp of [1, 1000, 100_000]) {
  measure(
    'Flight at ' + warp + '×',
    (api, time) => {
      const { sol, surface } = api
      const { dynamics, beginPrediction } = api.createForecast(sol, surface)
      const preview = api.createOrbitStepper(sol, surface)
      const ship = api.createShip('earth', departure)
      const ticks = api.createTicks(
        ship,
        time,
        dynamics,
        preview,
        api.createPilot(),
        0,
        beginPrediction,
        undefined,
        surface,
        sol,
      )
      assert(ticks.warp(warp))
      return {
        run() {
          for (let i = 0; i < 250; i++) ticks.tick(1 / 60, 0)
          return { ship, time: ticks.current().time, steps: ticks.stats(), warp: ticks.nav.warp }
        },
        dispose: ticks.dispose,
      }
    },
    8,
    31,
  )
}
checkBoundaries(baseline, candidate)
baseline.chart.dynamics.dispose()
candidate.chart.dynamics.dispose()
