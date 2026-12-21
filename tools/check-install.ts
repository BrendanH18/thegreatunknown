import assert from 'node:assert/strict'
import type { APIRequestContext } from '@playwright/test'

// Check the served files independently of the build inventory. Use fixed
// same-origin paths even if the deployed manifest contains a bad URL.
export async function checkInstall(request: APIRequestContext, origin: URL) {
  async function get(path: string, mime: string) {
    const response = await request.get(new URL(path, origin).href, { maxRedirects: 0 })
    try {
      assert.equal(response.status(), 200, path)
      assert.equal(response.headers()['content-type']?.split(';')[0], mime, path)
      return await response.body()
    } finally {
      await response.dispose()
    }
  }
  const bytes = await get('/manifest.webmanifest', 'application/manifest+json')
  const manifest = JSON.parse(bytes.toString('utf8'))
  assert.equal(manifest.name, 'The Great Unknown')
  assert.equal(manifest.short_name, 'TGU')
  assert.equal(manifest.id, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.start_url, '/play')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.background_color, '#070b11')
  assert.equal(manifest.theme_color, '#070b11')
  for (const size of [180, 192, 512]) {
    const path = size === 180 ? '/apple-touch-icon.png' : '/icon-' + size + '.png'
    if (size !== 180) {
      const icon = manifest.icons.find((item: { src: string }) => item.src === path)
      assert.equal(icon?.type, 'image/png', path)
      assert.equal(icon?.sizes, size + 'x' + size, path)
    }
    const png = await get(path, 'image/png')
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', path)
    assert.equal(png.toString('ascii', 12, 16), 'IHDR', path)
    assert.equal(png.readUInt32BE(16), size, path)
    assert.equal(png.readUInt32BE(20), size, path)
  }
}
