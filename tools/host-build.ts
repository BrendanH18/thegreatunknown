import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkStaticBuild } from './server-policy.ts'

// M0 Vite output only. Extend this list deliberately when the build changes.
// Reject stale extra chunks as well as source files, maps and hidden files.
export function readBuild(root: string): Map<string, Buffer> {
  checkStaticBuild(root)
  if (readdirSync(root).sort().join('/') !== 'assets/index.html') {
    throw new Error('Unexpected build layout')
  }
  const assets = readdirSync(join(root, 'assets'))
  const entry = assets.find((name) => /^index-[\w-]{8}\.js$/.test(name))
  const render = assets.find((name) => /^render-[\w-]{8}\.js$/.test(name))
  if (assets.length !== 2 || !entry || !render) throw new Error('Unexpected M0 assets')

  const html = readFileSync(join(root, 'index.html'))
  const script = readFileSync(join(root, 'assets', entry))
  if (!html.includes('src="/assets/' + entry + '"') || !script.includes(render)) {
    throw new Error('Mismatched M0 chunks')
  }
  return new Map([
    ['/index.html', html],
    ['/assets/' + entry, script],
    ['/assets/' + render, readFileSync(join(root, 'assets', render))],
  ])
}

// Copy only verified bytes from the private checkout into a fresh stage.
// The unprivileged server independently reads and validates its copy at boot.
if (import.meta.main) {
  const build = readBuild('dist')
  const destination = join(process.argv[2]!, 'dist')
  mkdirSync(destination)
  mkdirSync(join(destination, 'assets'))
  for (const [path, bytes] of build) {
    writeFileSync(join(destination, path), bytes, { flag: 'wx', mode: 0o444 })
  }
}
