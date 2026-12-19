import { deepStrictEqual } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { relative, resolve } from 'node:path'
import { build } from 'vite'
import type { sample } from './run'

// Run in Boat with Node 24. Isolate the autopilot by default. Pass --full
// to compare the whole game behind the same pilot and timing driver.
const base = '1d4c80302094dbb777f11f4a331d0afe69cdf2db'
const args = process.argv.slice(2)
const full = args[0] === '--full'
if (full) args.shift()
const scope = full ? 'src/' : 'src/autopilot/'
async function load(variant: 'before' | 'after') {
  const outDir = 'artifacts/autopilot50/' + variant
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: { ssr: 'tools/perf/autopilot50/run.ts', outDir },
    plugins: [
      {
        name: 'control-autopilot',
        load(id) {
          const file = relative(process.cwd(), id)
          if (variant === 'before' && file.startsWith(scope))
            return execFileSync('git', ['show', base + ':' + file], { encoding: 'utf8' })
        },
      },
    ],
  })
  const api: { sample: typeof sample } = await import(resolve(outDir, 'run.js'))
  return api.sample
}

const [mode = 'quote', count = '7', ...routes] = args
const runs = Number(count)
if (!Number.isSafeInteger(runs) || runs < 1) throw Error('Expected a positive sample count')
if (!routes.length) routes.push('moon', 'mars', 'venus')
const before = await load('before')
const after = await load('after')

function median(times: number[]) {
  times.sort((a, b) => a - b)
  const middle = Math.floor(times.length / 2)
  return (times[middle]! + times[times.length - 1 - middle]!) / 2
}

for (const route of routes) {
  // Alternate order in the same process. Report the warm-up separately.
  function pair(i: number) {
    const { result, ...one } = (i % 2 ? after : before)(mode, route)
    const { result: other, ...two } = (i % 2 ? before : after)(mode, route)
    deepStrictEqual(result, other)
    return { result, timing: i % 2 ? { before: two, after: one } : { before: one, after: two } }
  }
  const { result, timing: warmup } = pair(0)
  const samples = Array.from({ length: runs }, (_, i) => {
    const sample = pair(i + 1)
    deepStrictEqual(sample.result, result)
    return sample.timing
  })
  const beforeMs = median(samples.map((s) => s.before.ms))
  const afterMs = median(samples.map((s) => s.after.ms))
  console.log(
    JSON.stringify({
      scope,
      mode,
      route,
      beforeMs,
      afterMs,
      speedup: beforeMs / afterMs,
      warmup,
      samples,
      result,
    }),
  )
}
