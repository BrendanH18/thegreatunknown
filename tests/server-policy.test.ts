import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { expect, test } from 'vitest'
import { checkStaticBuild, previewHeaders } from '../tools/server-policy'
import config from '../vite.config'

test('dev and preview isolate pages and only the static preview accepts Boat hosts', () => {
  for (const server of [config.server, config.preview]) {
    expect(server?.headers).toMatchObject({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    })
  }
  expect(config.server?.host).toBe('127.0.0.1')
  expect(config.server?.allowedHosts).toBeUndefined()
  expect(config.preview).toMatchObject({
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: ['.on.boat.dev'],
    cors: false,
  })
})

test('Railway applies the full preview policy without a path matcher', () => {
  const caddy = readFileSync('Caddyfile', 'utf8')
  const block = caddy.match(/^\s*header \{([^{}]*)\}/m)?.[1]
  expect(block).toBeDefined()
  const fields = [...block!.matchAll(/^\s*([\w-]+)\s+"([^"]+)"\s*$/gm)]
  expect(Object.fromEntries(fields.map(([, key, value]) => [key, value]))).toEqual(previewHeaders)
  expect(caddy).toContain('root * /app/dist')
  expect(caddy).toContain(':{$PORT:8080}')
})

test('only successful worker loads and revalidations get the private immutable cache rule', () => {
  const caddy = readFileSync('Caddyfile', 'utf8')
  expect(caddy).toMatch(/^\s*@workers path \*\.worker-\*$/m)
  const block = caddy.match(/^\s*header @workers \{([^{}]*)\}/m)?.[1]
  expect(block).toMatch(/^\s*match status 2xx 304$/m)
  expect(block).toMatch(/^\s*Cache-Control "private, max-age=31536000, immutable"$/m)
})

test('preview rejects symlinks at the root and inside the build', ({ onTestFinished }) => {
  const root = mkdtempSync(join(tmpdir(), 'tgu-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const dist = join(root, 'dist')
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<title>Test</title>')
  expect(() => checkStaticBuild(dist)).not.toThrow()
  const link = join(root, 'link')
  symlinkSync(dist, link)
  expect(() => checkStaticBuild(link)).toThrow('static build directory')
  const outside = join(root, 'private')
  mkdirSync(outside)
  symlinkSync(outside, join(dist, 'assets', 'outside'))
  expect(() => checkStaticBuild(dist)).toThrow('Non-static entry')
})

test('preview serves the introduction from the selected build', async ({ onTestFinished }) => {
  const outDir = mkdtempSync(join(tmpdir(), 'tgu-'))
  onTestFinished(() => rmSync(outDir, { recursive: true, force: true }))
  writeFileSync(join(outDir, 'about.html'), '<head></head>Selected build')
  const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
  onTestFinished(() => server.close())
  const response = await fetch(server.resolvedUrls!.local[0]!)
  expect(await response.text()).toContain('Selected build')
})
