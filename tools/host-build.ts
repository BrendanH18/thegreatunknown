import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkStaticBuild } from './server-policy.ts'

const text = 'text/plain; charset=utf-8'
const binary = 'application/octet-stream'
export const installFiles = new Map([
  ['/manifest.webmanifest', 'application/manifest+json'],
  ['/apple-touch-icon.png', 'image/png'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
])
export const publicFiles = new Map([
  ...installFiles,
  ['/robots.txt', text],
  ['/sitemap.xml', 'application/xml'],
  ['/about.html', 'text/html; charset=utf-8'],
  ['/home.css', 'text/css; charset=utf-8'],
  ['/home-session.js', 'text/javascript; charset=utf-8'],
  ['/home-earth.jpg', 'image/jpeg'],
  ['/home-jupiter.jpg', 'image/jpeg'],
  ['/home-saturn.jpg', 'image/jpeg'],
  ['/home-planner.jpg', 'image/jpeg'],
  ['/home-field.jpg', 'image/jpeg'],
  ['/home-station.jpg', 'image/jpeg'],
  ['/home-mission.jpg', 'image/jpeg'],
  ['/home-unknown.jpg', 'image/jpeg'],
  ['/home-return.jpg', 'image/jpeg'],
  ['/home-atlas.jpg', 'image/jpeg'],
  ['/home-lens.jpg', 'image/jpeg'],
  ['/privacy.html', 'text/html; charset=utf-8'],
  ['/pilot.css', 'text/css; charset=utf-8'],
  ['/approach.bin', binary],
  ['/craft.bin', binary],
  ['/earth-detail.bin', binary],
  ['/lens.bin', binary],
  ['/horizon.svg', 'image/svg+xml'],
  ['/licenses/three.txt', text],
  ['/licenses/rapier.txt', text],
  ['/licenses/sentry.txt', text],
  ['/catalogue/LICENSE.txt', text],
  ['/catalogue/README.md', text],
  ['/catalogue/hyg-4.4.bin', binary],
  ['/catalogue/bright-4.4.bin', binary],
  ['/worlds/earth/CREDITS.md', text],
  ['/worlds/earth/cloud.webp', 'image/webp'],
  ['/worlds/earth/day-4096.webp', 'image/webp'],
  ['/worlds/earth/day-8192.webp', 'image/webp'],
  ['/worlds/earth/lights-4096.bin', binary],
  ['/worlds/earth/lights-8192.bin', binary],
])

export function mimeType(path: string) {
  if (path === '/v1.r32f') return binary
  if (path === '/index.html') return 'text/html; charset=utf-8'
  if (/^\/assets\/(?:forecast|contact)-[a-f0-9]{64}\.js$/.test(path))
    return 'text/javascript; charset=utf-8'
  const mime = publicFiles.get(path)
  if (mime) return mime
  if (!/^\/assets\/[\w-]+(?:\.[\w-]+)*-[\w-]{8}\.(js|css)$/.test(path)) {
    throw new Error('Unexpected asset ' + path)
  }
  return path.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8'
}

// Keep the inventory outside both the public tree and the Vite preview root.
export function inventoryPath(root: string) {
  return join(root, '../artifacts/w10/release.json')
}

export function inventory(files: Map<string, Buffer>) {
  const hashes: Record<string, string> = {}
  for (const path of [...files.keys()].sort()) {
    mimeType(path)
    hashes[path] = createHash('sha256').update(files.get(path)!).digest('hex')
  }
  return JSON.stringify(hashes, null, 2) + '\n'
}

export function readBuild(root: string): Map<string, Buffer> {
  checkStaticBuild(root)
  const files = new Map<string, Buffer>()
  const directories = new Set(['assets', 'licenses', 'catalogue', 'worlds', 'worlds/earth'])
  for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const file = join(root, path)
    if (directories.has(path) && lstatSync(file).isDirectory()) continue
    mimeType('/' + path)
    files.set('/' + path, readFileSync(file))
  }
  for (const path of ['/index.html', ...publicFiles.keys()]) {
    if (!files.has(path)) throw new Error('Missing ' + path)
  }
  const manifest = inventoryPath(root)
  const stat = lstatSync(manifest)
  if (!stat.isFile() || stat.nlink !== 1 || readFileSync(manifest, 'utf8') !== inventory(files)) {
    throw new Error('Mismatched release inventory')
  }
  return files
}

// Copy only verified bytes. The service rechecks the copy before listening.
if (import.meta.main) {
  const build = readBuild('dist')
  const destination = join(process.argv[2]!, 'dist')
  const write = (file: string, bytes: Buffer | string) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o444 })
  }
  for (const [path, bytes] of build) write(join(destination, path), bytes)
  write(inventoryPath(destination), inventory(build))
}
