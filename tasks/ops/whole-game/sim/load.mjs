import { ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { argv, cwd } from 'node:process'
import { build } from 'vite'

// Compile the same cockpit and harness against each application's src tree.
// The optional second tree lets a later checkout reproduce just this patch.
export async function pair(entry, instrument) {
  const [, , baseline, candidate] = argv
  ok(baseline, 'Pass a baseline source tree, then optionally a candidate tree')
  async function load(root, label) {
    const outDir = 'artifacts/whole-game/sim/' + (instrument ? 'replay-' : 'play-') + label
    await build({
      configFile: false,
      publicDir: false,
      logLevel: 'error',
      build: { ssr: entry, outDir },
      plugins: [
        {
          name: 'compare-flight',
          load(id) {
            const file = relative(cwd(), id)
            if (root && file.startsWith('src/')) return readFileSync(resolve(root, file), 'utf8')
            if (instrument && file === 'tests/autopilot/flight.ts')
              return instrument(readFileSync(id, 'utf8'))
          },
        },
      ],
    })
    return import(resolve(outDir, instrument ? 'run.js' : 'flight.js'))
  }
  return [await load(baseline, 'before'), await load(candidate, 'after')]
}
