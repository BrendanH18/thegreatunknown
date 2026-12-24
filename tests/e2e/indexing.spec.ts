import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

test('crawlers can read the game’s noindex while the introduction and privacy stay searchable', async ({
  page,
}) => {
  const site = 'https://thegreatunknown.space'
  const robots = await page.request.get('/robots.txt', { maxRedirects: 0 })
  expect(robots.status()).toBe(200)
  expect(robots.headers()['content-type']?.split(';')[0]).toBe('text/plain')
  expect((await robots.text()).trim().split(/\r?\n/).filter(Boolean)).toEqual([
    'User-agent: *',
    'Disallow: /account',
    'Disallow: /api/',
    'Allow: /',
    'Allow: /play',
    'Allow: /privacy.html',
    'Sitemap: ' + site + '/sitemap.xml',
  ])

  const sitemap = await page.request.get('/sitemap.xml', { maxRedirects: 0 })
  expect(sitemap.status()).toBe(200)
  expect(sitemap.headers()['content-type']?.split(';')[0]).toBe('application/xml')
  const entries = await page.evaluate(
    (xml) => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      return {
        namespace: doc.documentElement.namespaceURI,
        urls: Array.from(doc.querySelectorAll('urlset > url > loc'), (loc) => loc.textContent),
      }
    },
    await sitemap.text(),
  )
  expect(entries.namespace).toBe('http://www.sitemaps.org/schemas/sitemap/0.9')
  expect(entries.urls).toEqual([site + '/', site + '/privacy.html'])

  for (const [path, canonical] of [
    ['/', '/'],
    ['/about.html', '/'],
    ['/play', '/play'],
    ['/index.html', '/play'],
    ['/play?intro=1&mode=sandbox', '/play'],
    ['/play?seed=42&body=moon', '/play'],
    ['/play?observatory=sun', '/play'],
    ['/privacy.html', '/privacy.html'],
  ] as const) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)
    const robots = page.locator('head meta[name="robots"]')
    if (canonical === '/play') await expect(robots).toHaveAttribute('content', 'noindex')
    else {
      await expect(robots).toHaveCount(0)
      expect(response?.headers()['x-robots-tag'] ?? '').not.toContain('noindex')
    }
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
      'href',
      site + canonical,
    )
  }
})
