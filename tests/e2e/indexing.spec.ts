import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

test('the crawl policy, sitemap and public pages agree without scripts', async ({ page }) => {
  const site = 'https://thegreatunknown.space'
  const pages = ['/', '/play', '/privacy.html']
  const robots = await page.request.get('/robots.txt', { maxRedirects: 0 })
  expect(robots.status()).toBe(200)
  expect(robots.headers()['content-type']?.split(';')[0]).toBe('text/plain')
  expect((await robots.text()).trim().split(/\r?\n/).filter(Boolean)).toEqual([
    'User-agent: *',
    'Disallow: /account',
    'Disallow: /api/',
    ...pages.map((path) => 'Allow: ' + path),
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
  expect(entries.urls).toEqual(pages.map((path) => site + path))

  for (const [path, canonical] of [
    ['/', '/'],
    ['/about.html', '/'],
    ['/play', '/play'],
    ['/index.html', '/play'],
    ['/play?intro=1&mode=sandbox', '/play'],
    ['/privacy.html', '/privacy.html'],
  ] as const) {
    await page.goto(path, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
      'href',
      site + canonical,
    )
  }
})
