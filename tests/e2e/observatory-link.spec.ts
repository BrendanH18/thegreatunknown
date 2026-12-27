import { expect, test, type Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce', viewport: { width: 900, height: 650 } })

async function openDeck(page: Page) {
  await page.goto('/play?mode=sol&unrelated=private#omit')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Flights').click()
  await button('Observatory').click()
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  await expect(deck).toHaveAttribute('data-target', 'hole')
  return {
    button,
    deck,
    copy: button('Copy link'),
    manual: page.getByRole('dialog', { name: 'Copy link manually' }),
    base: new URL(page.url()).origin + '/play?observatory=',
  }
}

test('Copy link follows the current instrument and discards late clipboard responses', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { button, deck, copy, manual, base } = await openDeck(page)
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  const clipboard = await page.evaluateHandle(() => {
    let last = ''
    let pending = false
    const writes: { allow(): void; deny(): void }[] = []
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(url: string) {
          last = url
          if (!pending) return Promise.resolve()
          return new Promise<void>((allow, reject) => {
            const deny = () => reject(new DOMException('Denied', 'NotAllowedError'))
            writes.push({ allow, deny })
          })
        },
      },
    })
    return {
      read: () => last,
      delay: () => (pending = true),
      finish: (result: 'allow' | 'deny') => writes.shift()![result](),
    }
  })
  await copy.press('Enter')
  expect(await clipboard.evaluate((c) => c.read())).toBe(base + 'hole')
  const toast = deck.getByRole('status').filter({ hasText: 'Link copied' })
  await expect(toast).toBeVisible()
  await expect(copy).toBeFocused()
  await expect(toast).toBeHidden()
  await button('Jupiter').click()
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  await copy.click()
  expect(await clipboard.evaluate((c) => c.read())).toBe(base + 'jupiter')
  await expect(toast).toBeVisible()

  await clipboard.evaluate((c) => c.delay())
  await copy.click()
  await button('Sun').click()
  await clipboard.evaluate((c) => c.finish('deny'))
  await expect(manual).toHaveCount(0)
  await expect(toast).toBeHidden()
  await expect(button('Sun')).toBeFocused()
  // A stale success must not announce the next link before it is written.
  await copy.click()
  await button('Jupiter').click()
  await copy.click()
  await clipboard.evaluate((c) => c.finish('allow'))
  // Check at once. A wrong notice would clear itself after two seconds.
  expect(await toast.isVisible()).toBe(false)
  await clipboard.evaluate((c) => c.finish('allow'))
  await expect(toast).toBeVisible()
  await copy.click()
  await button('Close observatory').click()
  await clipboard.evaluate((c) => c.finish('deny'))
  await expect(manual).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
})

test.describe('Touch Observatory', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a short phone keeps the disc and the storm clear of the readout', async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/play?observatory=hole')
    const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
    const button = (name: string) => deck.getByRole('button', { name, exact: true })
    async function checkView(key: string) {
      await expect(deck).toHaveAttribute('data-target', key, { timeout: 60_000 })
      await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
      await expect(deck.locator('.zoom')).toHaveText('1.00×')
      await expect(deck.locator('.copy')).toContainText('Sandbox seed')
      const bounds = await deck.evaluate((node) => {
        const view = node.querySelector('canvas')!.getBoundingClientRect()
        const copy = node.querySelector('.copy')!.getBoundingClientRect()
        const controls = Array.from(node.querySelectorAll('.tools button:not([hidden])'))
        return {
          centre: view.top + view.height / 2,
          readout: copy.top,
          fits: controls.every((control) => {
            const r = control.getBoundingClientRect()
            return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth
          }),
        }
      })
      expect(bounds.fits).toBe(true)
      // Allow for the lower lensed ring and the storm below Jupiter's equator.
      expect(bounds.readout - bounds.centre).toBeGreaterThan(key === 'hole' ? 110 : 50)
    }
    await checkView('hole')
    await button('Jupiter').tap()
    await checkView('jupiter')
    await button('Pulsar').tap()
    await checkView('pulsar')
    const lines = button('Highlight field lines')
    await expect(lines).toHaveAttribute('aria-pressed', 'false')
    await lines.tap()
    await expect(lines).toHaveAttribute('aria-pressed', 'true')
    await expect(deck.locator('.caption')).toContainText('Dipole sketch')
    await button('Reset view').tap()
    await expect(lines).toHaveAttribute('aria-pressed', 'false')
  })

  test('a denied or missing clipboard offers a selected read-only link and returns focus', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const { button, deck, copy, manual, base } = await openDeck(page)
    await button('Sun').tap()
    await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    for (const denied of [true, false]) {
      await page.evaluate((blocked) => {
        const writeText = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: blocked ? { writeText } : undefined,
        })
      }, denied)
      await copy.tap()
      const input = manual.getByRole('textbox', { name: 'Copy the selected link manually' })
      await expect(input).toBeFocused()
      await expect(input).toHaveValue(base + 'sun')
      expect(
        await input.evaluate(
          (node: HTMLTextAreaElement) =>
            node.readOnly &&
            node.selectionStart === 0 &&
            node.selectionEnd === node.value.length &&
            node.scrollWidth <= node.clientWidth &&
            node.scrollHeight <= node.clientHeight,
        ),
      ).toBe(true)
      if (denied) await page.keyboard.press('Escape')
      else await button('Done').tap()
      await expect(manual).toHaveCount(0)
      await expect(copy).toBeFocused()
    }
    await button('Close observatory').tap()
    await expect(page.locator('#space')).toBeFocused()
  })
})
