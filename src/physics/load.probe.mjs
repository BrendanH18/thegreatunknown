import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

// Bundle the two entry points independently of the application and its renderer.
const outDir = mkdtempSync(join(tmpdir(), 'w4-probe-'))
export async function load(entry) {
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
            physics: entry,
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
