// Node 24 --expose-gc --trace-gc. Pass the W3 index.ts path if staged separately.
import console from 'node:console'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

// Bundle the two entry points independently of the application and its renderer.
const outDir = mkdtempSync(join(tmpdir(), 'w4-probe-'))
async function load() {
  try {
    await build({
      configFile: false,
      publicDir: false,
      build: {
        outDir,
        emptyOutDir: false,
        minify: false,
        lib: {
          entry: {
            physics: 'src/physics/ephemeris.ts',
            sol: process.argv[2] ?? 'src/universe/index.ts',
          },
          formats: ['es'],
          fileName: (_, name) => name + '.mjs',
        },
      },
    })
    const physics = await import(pathToFileURL(join(outDir, 'physics.mjs')))
    const { solarSystem } = await import(pathToFileURL(join(outDir, 'sol.mjs')))
    return { ...physics, system: solarSystem() }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

const { createEphemeris, switchFrame, system } = await load()
const sim = createEphemeris(system)
const view = createEphemeris(system)
const earth = sim.frame('earth')
const moon = sim.frame('moon')
const rendered = view.frame('moon')
const ship = { position: { x: 7.1e6, y: 1, z: 2 }, velocity: { x: 1, y: 7450, z: -2 } }
console.log(process.version, process.platform, process.arch, { bodies: sim.sources.length })
console.log(
  'SOI smaller than mean radius',
  sim.sources.filter((s) => s.soi < s.body.radius).map((s) => s.body.id),
)

function stamp(count) {
  const step = 100000 / 60
  for (let i = 0; i < count; i++) {
    sim.sample(i * step)
    view.sample((i - 0.5) * step)
  }
  return moon.position.x + rendered.velocity.y
}

function roundTrip(count) {
  for (let i = 0; i < count; i++) {
    switchFrame(ship, earth, moon, ship)
    switchFrame(ship, moon, earth, ship)
  }
  return ship.position.x + ship.velocity.y
}

function measure(run, pairs) {
  run(pairs / 5)
  run(pairs / 5)
  globalThis.gc()
  console.log('begin', run.name)
  const before = process.memoryUsage().heapUsed
  const start = performance.now()
  const checksum = run(pairs)
  const ms = performance.now() - start
  const heapDeltaBytes = process.memoryUsage().heapUsed - before
  console.log('end', run.name, { pairs, ms, heapDeltaBytes, checksum })
  if (!Number.isFinite(checksum)) throw new Error('Nonfinite probe result')
}

measure(stamp, 100_000)
measure(roundTrip, 1_000_000)

// Measure cancellation separately from throughput. Carry an arbitrary local
// offset from the Moon to each ancestor and back over one Julian year.
const offset = { position: { x: 1737410.123, y: -1.2, z: 3 }, velocity: { x: 2.5, y: -0.3, z: 1 } }
function error(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
for (const target of [earth, sim.frame('sun')]) {
  let maxMetres = 0
  let maxMetresPerSecond = 0
  for (let i = 0; i <= 4096; i++) {
    sim.sample((i * 365.25 * 86400) / 4096)
    switchFrame(offset, moon, target, ship)
    switchFrame(ship, target, moon, ship)
    maxMetres = Math.max(maxMetres, error(ship.position, offset.position))
    maxMetresPerSecond = Math.max(maxMetresPerSecond, error(ship.velocity, offset.velocity))
  }
  console.log(target.id, { maxMetres, maxMetresPerSecond })
}
