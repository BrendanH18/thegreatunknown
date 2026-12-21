import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { checkInstall } from '../../tools/check-install.ts'

const dev = 'http://127.0.0.1:5173'

for (const [name, url] of [
  ['dev', dev + '/play'],
  ['preview', '/play'],
] as const) {
  test(`${name} serves the pinned license files as UTF-8`, async ({ request }) => {
    for (const [file, pkg] of [
      ['three', 'three'],
      ['rapier', '@dimforge/rapier3d-compat'],
    ]) {
      const path = `/licenses/${file}.txt`
      const response = await request.get(name === 'dev' ? dev + path : path)
      expect(response.status()).toBe(200)
      expect(response.headers()['content-type']).toMatch(/^text\/plain;\s*charset=utf-8$/i)
      const original = await readFile(`node_modules/${pkg}/LICENSE`)
      const body = await response.body()
      if (file === 'rapier') {
        expect(body.equals(await readFile('public' + path))).toBe(true)
        expect(body.toString()).toContain('bincode 1.3.3')
        expect(body.toString()).toContain('ordered-float 5.3.0')
        expect(body.subarray(0, original.length).equals(original)).toBe(true)
        expect(body.subarray(original.length).toString()).toContain(
          'Rapier 3D compat 0.21.0 — source code and supplemental notices',
        )
      } else {
        expect(body.equals(original)).toBe(true)
      }
    }
  })

  test(`${name} serves the standalone manifest and its icons`, async ({ request, baseURL }) => {
    await checkInstall(request, new URL(url, baseURL))
  })

  test(`${name} isolates the document and module response`, async ({ request }) => {
    const document = await request.get(url)
    expect(document.status()).toBe(200)
    const html = await document.text()
    if (name === 'preview') {
      const policy = document.headers()['content-security-policy']
      expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
      expect(policy).not.toContain("'unsafe-eval'")
      expect(policy).toContain("object-src 'none'")
      expect(document.headers()['x-content-type-options']).toBe('nosniff')
    }
    const script = html.match(/<script type="module"[^>]*src="([^"]+)"/g)?.at(-1)
    const src = script?.match(/src="([^"]+)"/)?.[1]
    if (!src) throw new Error('Missing module entry')
    const module = await request.get(new URL(src, document.url()).href)
    expect(module.status()).toBe(200)
    expect(module.headers()['content-type']).toContain('javascript')
    for (const response of [document, module]) {
      expect(response.headers()['cross-origin-opener-policy']).toBe('same-origin')
      expect(response.headers()['cross-origin-embedder-policy']).toBe('require-corp')
    }
  })
}

test('only preview accepts the Boat host and refuses lookalikes', async ({ request }) => {
  const host = 'box-node-0000000000000000-4173.on.boat.dev'
  const headers = { host }
  expect((await request.get('/', { headers })).status()).toBe(200)
  expect((await request.get(dev, { headers })).status()).toBe(403)
  for (const invalid of [host + '.example.org', 'noton.boat.dev', 'example.org']) {
    expect((await request.get('/', { headers: { host: invalid } })).status()).toBe(403)
  }
})

test('preview serves no source, configuration, git metadata or dev endpoints', async ({
  request,
}) => {
  for (const path of [
    '/src/main.ts',
    '/package.json',
    '/.git/HEAD',
    '/@vite/client',
    '/@fs/etc/hosts',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})
