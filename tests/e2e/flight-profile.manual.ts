import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { fly, launch } from '../../tools/perf/flight-route'
import { download } from '../fixtures/device'

test.use({ viewport: { width: 320, height: 480 }, serviceWorkers: 'block' })

test('isolated manual flight, local round trip and teardown', async ({
  page,
  baseURL,
  browser,
  viewport,
}, info) => {
  test.setTimeout(120000)
  const violations: string[] = []
  page.on('pageerror', (e) => violations.push(e.message))
  await page.context().route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.protocol === 'blob:') return route.continue()
    if (
      request.method() === 'GET' &&
      url.origin === baseURL &&
      (url.pathname + url.search === '/?selftest' ||
        (!url.search &&
          (url.pathname === '/horizon.svg' ||
            /^\/(assets\/[\w-]+\.(js|css)|worlds\/earth\/[\w.-]+)$/.test(url.pathname))))
    )
      return route.continue()
    violations.push(request.method() + ' ' + url.pathname)
    return route.abort()
  })
  await page.context().routeWebSocket('**/*', (socket) => {
    violations.push('socket')
    return socket.close()
  })
  await page.addInitScript(() => {
    function block(key: string) {
      const denied = () => {
        document.documentElement.dataset.forbidden = key
        throw Error('Persistent storage forbidden')
      }
      return { get: denied, set: denied }
    }
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'cookieStore'])
      Object.defineProperty(window, key, block(key))
    Object.defineProperty(document, 'cookie', block('cookie'))
    Object.defineProperty(navigator, 'storage', block('storage'))
  })
  const lab = await launch(page, info.project.name, browser.version())
  // Let launch paints settle before the first audio-unlocking gesture.
  // The production collector includes all these frames and any stalls.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let remaining = 12
        function paint() {
          if (--remaining) requestAnimationFrame(paint)
          else resolve()
        }
        requestAnimationFrame(paint)
      }),
  )
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  // Software graphics can exceed one second during launch or first input.
  // Exercise reset once for that outcome, retaining the failed observation.
  const article = lab.locator('article')
  if (!(await article.isVisible())) {
    await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
    await page.keyboard.press('f')
    await expect(page.getByText('Collect', { exact: true }).or(article)).toBeVisible({
      timeout: 15000,
    })
  }
  if (await article.isVisible()) {
    const interrupted = await download(page)
    await writeFile(info.outputPath('interrupted.json'), interrupted)
    expect(JSON.parse(interrupted.toString())).toMatchObject({
      data: {
        sha,
        scenario: 'native',
        interruption: 'frame',
        manualConfirmed: false,
        result: 'interrupted',
      },
      results: { workload: 'unknown' },
    })
    await lab.locator('.reset').click()
    await lab.locator('form button').click()
    await lab.locator('.launch').click()
    await expect(lab.locator('.toggle')).toBeVisible({ timeout: 30000 })
    await page.locator('#space').focus()
    await page.keyboard.press('f')
  }
  const backend = await page.locator('#space').getAttribute('data-backend')
  await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
  await expect(page.locator('.scan span')).toHaveText('Collect', { timeout: 15000 })
  await fly(page)
  await page.keyboard.press(',')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings.locator('[value=low]')).toBeChecked()
  await settings.locator('label.subtitles').click()
  await expect(settings.locator('[name=subtitles]')).not.toBeChecked()
  await settings.getByText('Done').click()
  await expect(settings).toHaveCount(0)
  await lab.locator('.toggle').click()
  await expect(lab.locator('.confirm')).toBeDisabled()
  for (const item of await lab.locator('.manual input').all()) await item.check()
  await lab.locator('.confirm').click()
  await expect(lab.locator('article')).toContainText('GPU unknown')
  await expect(page.locator('.tgu')).toHaveCount(0)
  await expect(page.locator('#space')).toBeHidden()
  await page.screenshot({ path: info.outputPath('manual.png') })
  const buffer = await download(page)
  const report = JSON.parse(buffer.toString())
  expect(report).toMatchObject({
    data: {
      sha,
      scenarioVersion: 1,
      scenario: 'native',
      manualConfirmed: true,
      owner: { device: 'boat', os: 'linux', browser: info.project.name },
      result: { ...viewport, backend, gpuP95: -1, gpuSamples: 0, issue: null },
    },
    results: { descriptive: true },
  })
  expect(report.data.result.simulationP95).toBeGreaterThanOrEqual(0)
  expect(report.data.result.submissionP95).toBeGreaterThanOrEqual(0)
  expect(report.data.result.longestMs).toBeGreaterThanOrEqual(report.data.result.intervalP95)
  await lab.locator('summary').click()
  const file = { name: 'manual.json', mimeType: 'application/json', buffer }
  await lab.locator('[type=file]').setInputFiles(file)
  await expect(lab.locator('.checked p')).toHaveText(await lab.locator('.results p').innerText())
  await lab.locator('[type=file]').setInputFiles({
    ...file,
    buffer: Buffer.from(buffer.toString().replace('"descriptive":true', '"descriptive":false')),
  })
  await expect(lab.locator('.checked')).toContainText('Invalid report')
  await lab.locator('.reset').click()
  await expect(lab.locator('.results a')).toHaveCount(0)
  await lab.locator('form button').click()
  await lab.locator('.abort').click()
  await expect(lab.locator('article')).toContainText('Stopped by owner')
  await expect(lab.locator('article')).toContainText('workload · unknown')
  await expect(page.locator('html')).not.toHaveAttribute('data-forbidden', /.+/)
  expect(violations).toEqual([])
})
