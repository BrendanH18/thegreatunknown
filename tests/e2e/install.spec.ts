import { expect, test } from '@playwright/test'

test.use({ javaScriptEnabled: false })

test('the homepage and flight publish the same share card and install links without scripts', async ({
  page,
}) => {
  const home = 'https://thegreatunknown.space/'
  await page.goto('/')
  const hero = page.locator('img.earth')
  const { width, height, alt } = await hero.evaluate((image: HTMLImageElement) => ({
    width: image.naturalWidth,
    height: image.naturalHeight,
    alt: image.alt,
  }))
  expect(width).toBeGreaterThan(0)
  expect(height).toBeGreaterThan(0)
  expect(alt).toContain('Earth')
  const description = await page.locator('meta[property="og:description"]').getAttribute('content')
  expect(description).toContain('Moon')
  for (const path of ['/', '/play']) {
    if (path !== '/') await page.goto(path)
    for (const [name, content] of Object.entries({
      'og:type': 'website',
      'og:url': home,
      'og:title': 'The Great Unknown',
      'og:description': description!,
      'og:image': home + 'home-earth.jpg',
      'og:image:alt': alt,
      'og:image:width': String(width),
      'og:image:height': String(height),
      'twitter:card': 'summary_large_image',
      'twitter:title': 'The Great Unknown',
      'twitter:description': description!,
      'twitter:image': home + 'home-earth.jpg',
      'twitter:image:alt': alt,
      'theme-color': '#070b11',
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-status-bar-style': 'black-translucent',
    })) {
      const key = name.startsWith('og:') ? 'property' : 'name'
      await expect(page.locator(`head meta[${key}="${name}"]`)).toHaveAttribute('content', content)
    }
    await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest',
    )
    const touch = page.locator('head link[rel="apple-touch-icon"]')
    await expect(touch).toHaveAttribute('href', '/apple-touch-icon.png')
    await expect(touch).toHaveAttribute('sizes', '180x180')
  }
})

test('phone navigation clears the status bar and camera cutout', async ({ page, browserName }) => {
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined
  for (const [width, height, top, side] of [
    [393, 852, 59, 0],
    [852, 393, 0, 59],
  ] as const) {
    await page.setViewportSize({ width, height })
    await cdp?.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top, left: side, right: side },
    })
    await page.goto('/')
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /viewport-fit=cover/,
    )
    const links = page.locator('header a:visible')
    await expect(page.getByRole('link', { name: 'Flight modes', exact: true })).toBeVisible()
    for (const link of await links.all()) {
      const box = (await link.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(cdp ? top : 0)
      expect(box.x).toBeGreaterThanOrEqual(cdp ? side : 0)
      expect(box.x + box.width).toBeLessThanOrEqual(width - (cdp ? side : 0))
    }
  }
})
