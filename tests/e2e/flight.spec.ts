import { execFileSync } from 'node:child_process'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { buffer } from 'node:stream/consumers'
import { expect, test, type Page } from '@playwright/test'

test('real orbit, controlled burn, chart selection and recovery', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  await page.setViewportSize({ width: 500, height: 380 })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  await expect(page.locator('html')).toHaveAttribute('data-build', sha)
  const canvas = page.locator('#space')
  await expect(canvas).toHaveAttribute('data-backend', /^(webgpu|webgl2)$/)
  await expect(page.locator('.alt')).toHaveText('400.0')
  await expect(page.locator('.speed')).toHaveText('7.673')
  expect(requests.filter((url) => url.includes('/worlds/earth/'))).toHaveLength(3)
  expect(requests.some((url) => url.includes('diagnostics-'))).toBe(false)
  const catalogue = () => requests.filter((url) => url.includes('/catalogue/'))
  const base = new URL('/catalogue/hyg-4.4.bin', page.url()).href
  const extension = new URL('/catalogue/bright-4.4.bin', page.url()).href
  expect(catalogue()[0]).toBe(base)
  const mass = page.locator('.mass')
  await expect(mass).toHaveText('18000 kg')
  await page.keyboard.down('Space')
  await expect(page.locator('.thrust')).toHaveText('100%', { timeout: 10000 })
  await expect(mass).toHaveText(/^1[0-7]\d{3} kg$/)
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%', { timeout: 10000 })
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await expect.poll(catalogue).toEqual([base, extension])
  await page.keyboard.press('n')
  const chart = page.getByRole('dialog', { name: 'System chart' })
  await chart.getByRole('searchbox').fill('Moon')
  await chart.locator('.results button').filter({ hasText: 'Moon' }).click()
  await expect(chart.locator('.selection strong')).toHaveText('Moon')
  await chart.getByText('Return to flight').click()
  await expect(page.locator('.choose')).toHaveAttribute('value', 'moon')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  const settled = await mass.innerText()
  await page.locator('#credits summary').click()
  for (const path of [
    '/worlds/earth/CREDITS.md',
    '/catalogue/LICENSE.txt',
    '/licenses/three.txt',
    '/licenses/rapier.txt',
  ])
    await expect(page.locator('#credits a[href="' + path + '"]')).toBeVisible()
  await page.locator('#credits summary').click()
  await canvas.focus()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await page.setViewportSize({ width: 390, height: 690 })
  await expect(canvas).toHaveAttribute('height', '690', { timeout: 10000 })
  await page.screenshot({ path: info.outputPath('flight-resumed.png') })
  await canvas.evaluate((node) => {
    const surface = node as HTMLCanvasElement
    const loss =
      surface.dataset.backend === 'webgl2' &&
      surface.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (loss) loss.loseContext()
    else surface.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  })
  await expect(page.locator('#retry')).toBeVisible({ timeout: 10000 })
  await expect(canvas).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
  await page.locator('#retry').click()
  // A single unambiguous flight resumes without a recovery prompt.
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.locator('.choose')).toHaveAttribute('value', 'moon')
  await expect(mass).toHaveText(settled)
  await expect(page.locator('.tgu')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('missing map leaves a readable retry and no live flight', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 })
  await page.route('**/worlds/earth/**', (route) => route.abort())
  await page.goto('/play?mode=sol')
  await expect(page.locator('#retry')).toBeVisible({ timeout: 25000 })
  await expect(page.getByRole('button', { name: 'Restart flight' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry loading' })).toBeHidden()
  await expect(page.locator('#space')).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
})

test('waiting for slow Earth imagery is distinct from a failed launch', async ({ page }) => {
  test.setTimeout(60000)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/worlds/earth/cloud.webp', async (route) => {
    await gate
    await route.continue()
  })
  const retry = page.getByRole('button', { name: 'Retry loading' })
  try {
    await page.goto('/play?mode=sol', { waitUntil: 'domcontentloaded' })
    await expect(retry).toBeInViewport({ ratio: 1, timeout: 15000 })
    // The release collector uses this control as the terminal failure signal.
    await expect(page.locator('#retry')).toBeHidden()
    await expect(page.locator('body')).not.toHaveAttribute('data-flight', 'active')
  } finally {
    release()
  }
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(retry).toBeHidden()
  await expect(page.locator('#retry')).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
})

test('Earth imagery may arrive slowly for longer than any one silence', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000)
  // A route can only answer in one piece. Serve the game through a local
  // server that drips the cloud map and passes everything else along.
  const seconds = 28
  const server = createServer((incoming, response) => {
    const { url = '/', headers } = incoming
    const upstream = request(
      new URL(url, baseURL),
      { headers: { ...headers, host: new URL(baseURL!).host } },
      async (answer) => {
        response.writeHead(answer.statusCode!, answer.headers)
        if (!url.endsWith('/earth/cloud.webp')) return answer.pipe(response)
        const file = await buffer(answer)
        const size = Math.ceil(file.length / seconds)
        let sent = 0
        const drip = setInterval(() => {
          response.write(file.subarray(sent, (sent += size)))
          if (sent < file.length) return
          clearInterval(drip)
          response.end()
        }, 1000)
        response.on('close', () => clearInterval(drip))
      },
    )
    upstream.on('error', () => response.destroy())
    upstream.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  try {
    const requested = page.waitForRequest('**/worlds/earth/cloud.webp')
    await page.goto(`http://127.0.0.1:${port}/play?mode=sol`, { waitUntil: 'domcontentloaded' })
    await requested
    const start = Date.now()
    const outcome = page.locator('body[data-flight=active], #retry:visible').first()
    await expect(outcome).toBeAttached({ timeout: 60000 })
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active')
    // Guard the premise. Both old limits ended before this.
    expect(Date.now() - start).toBeGreaterThan(26000)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

// Leave while the opening is still waiting for its cloud layer.
async function discardHeld(page: Page, url: string) {
  await page.setViewportSize({ width: 390, height: 580 })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const cloud = '**/worlds/earth/cloud.webp'
  await page.route(cloud, async (route) => {
    await gate
    await route.continue()
  })
  try {
    const requested = page.waitForRequest(cloud)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await requested
    expect(page.workers().length).toBeGreaterThan(0)
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await expect.poll(() => page.workers().length).toBe(0)
  } finally {
    release()
  }
}

async function unrevealed(page: Page) {
  await expect(page.locator('body')).not.toHaveAttribute('data-flight', /.+/)
  await expect(page.locator('.tgu')).toHaveCount(0)
  await expect(page.locator('#retry')).toBeHidden()
}

test('discarding a lab opening retires its live workers before reveal', async ({ page }) => {
  await discardHeld(page, '/?selftest')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await unrevealed(page)
})

test('discard retires the live image worker even with a held layer', async ({ page }) => {
  await discardHeld(page, '/play?mode=sol')
  const retired = await page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )
    const [mark] = performance.getEntriesByName('scene-retired') as PerformanceMark[]
    return { ...mark?.detail, reveals: performance.getEntriesByName('flight-ready').length }
  })
  expect(retired).toEqual({
    resourceBytes: 0,
    mapLayers: 0,
    mapReservedBytes: 0,
    mapResidentBytes: 0,
    skyCpuBytes: 0,
    reveals: 0,
  })
  await unrevealed(page)
})
