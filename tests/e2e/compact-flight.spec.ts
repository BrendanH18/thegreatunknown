import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { layout } from '../../tools/compact-flight/layout'
const url = 'http://127.0.0.1:5173/tools/'
const thrust = (page: Page) => page.getByRole('button', { name: /^Thrust/ })
const capture = process.env.COMPACT_CAPTURE
async function save(page: Page, name: string, info?: unknown) {
  if (!capture) return
  const path =
    'artifacts/w8/compact-flight/' + capture + '/' + test.info().project.name + '-' + name
  await page.screenshot({ path: path + '.png' })
  if (info) await writeFile(path + '.json', JSON.stringify(info, null, 2))
}
test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 480 } })

test('mass remains legible beside live warnings, guidance and all held controls', async ({
  page,
}) => {
  await page.goto(url + 'entry-instruments/?mock&safe')
  await expect(page.locator('.entry strong')).toContainText('Ablating')
  const failures: string[] = []
  for (const [width, height, inset = '0'] of [
    [320, 480],
    [320, 568],
    [360, 480],
    [375, 667],
    [390, 844, '47px 0 34px'],
    [470, 930, '48px 14px 34px'],
    [320, 640, '24px 0 16px'],
    [393, 852, '44px 0 34px'],
    [430, 932],
    [320, 540],
    [390, 720],
    [480, 320],
    [529, 390],
    [568, 320],
    [640, 360],
    [844, 390, '0 44px 21px'],
    [930, 470, '0 50px 21px'],
    [375, 812, '59px 0 34px'],
    [320, 600],
    [320, 680],
    [320, 741],
    [530, 320],
    [667, 375],
    [480, 360],
    [812, 375, '0 44px 21px'],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(
      ({ inset, width }) => {
        document.querySelector<HTMLElement>('.tgu')!.style.inset = inset
        document.body.style.background = width % 3 ? 'white' : '#0f638b'
        document.documentElement.style.fontSize = inset === '0' ? '16px' : '20px'
        window.instruments.phase(null)
        window.instruments.firing(false)
      },
      { inset, width },
    )
    async function check(state: string) {
      const id = width + 'x' + height + '-' + state
      const m = await page.evaluate(layout)
      if (inset !== '0' && width <= 470) expect(m.size).toBe(18)
      if (m.issues.length) failures.push(id + ' ' + m.issues.join(', '))
      await save(page, id, m)
    }
    await check('offer')
    await page.evaluate(() => {
      window.instruments.firing(true)
      window.instruments.phase('burning')
    })
    await check('burn')
    await page.locator('.controls').tap({ timeout: 2500 })
    await page.evaluate(() => window.instruments.render())
    await expect(thrust(page)).toBeVisible()
    await check('tray')
    await page.locator('.controls').tap()
  }
  expect(failures).toEqual([])
})

async function withoutEntry(page: Page, prefix: string) {
  await expect(page.locator('.entry')).toHaveCount(0)
  await expect(page.locator('.mass')).toHaveText('18000 kg')
  const issues: string[] = []
  for (const [width, height] of [
    [320, 480],
    [390, 844],
    [480, 320],
    [568, 320],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const expanded of [false, true]) {
      await expect(thrust(page)).toBeVisible({ visible: expanded })
      const key = prefix + '-' + width + '-' + expanded
      const result = await page.evaluate(layout)
      if (result.issues.length) issues.push(key + ' ' + result.issues.join(', '))
      await save(page, key, result)
      await page.locator('.controls').tap({ timeout: 2500 })
    }
  }
  expect(issues).toEqual([])
}

test('the optional entry source can be absent', async ({ page }) => {
  await page.goto(url + 'entry-instruments/?off')
  await withoutEntry(page, 'off')
})

test('guidance and a framed Moon stay clear without the lesson', async ({ page }) => {
  await page.goto(url + 'target-view/')
  await page.getByRole('button', { name: /^Frame target/ }).tap()
  await expect(page.locator('#space')).toBeFocused()
  await page.evaluate(() => window.targetView.burn('Camera facing Moon'))
  await withoutEntry(page, 'moon')
})

test('a real burn and the paused replacement show the correct mass immediately', async ({
  page,
}) => {
  await page.goto(url + 'compact-flight/')
  const fuel = page.locator('.flight .fuel')
  await expect(fuel).toBeVisible()
  await expect(fuel).toHaveText('Fuel 18000 kg')
  await expect(fuel).not.toHaveAttribute('aria-live', /.+/)
  const idle = await page.evaluate(() => window.compact.idle())
  expect(idle.mutations).toBe(0)
  expect(idle.stable).toBe(true)
  await save(page, 'vacuum', idle)
  const kg = await page.evaluate(() => window.compact.burn())
  expect(kg).toBeLessThan(18000)
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(fuel).toHaveText('Fuel ' + Math.round(kg) + ' kg')
  await save(page, 'spent', { kg })
  const result = await page.evaluate(() => window.compact.refuel())
  expect(result).toEqual({ near: 'Fuel  <1 kg', empty: 'Fuel  0 kg', full: 'Fuel  18000 kg' })
  await expect(page.locator('.objective')).toHaveText('Tank filled to 18,000 kg · free')
  await save(page, 'refuel', result)
})
