// OUT=<new directory> node tests/host-https.ts --local --revisit
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import { chromium, expect } from '@playwright/test'
import { sample } from '../m7-flight/optics.ts'

const catalogue = '/catalogue/hyg-4.4.bin'
const tables = ['/lens.bin', '/v1.r32f']
const watched = [catalogue, ...tables]

export async function revisit(url: URL, host: Server, spki: string) {
  const out = process.env.OUT
  assert.ok(out, 'Set OUT to a fresh directory')
  await mkdir(out)
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const responses: {
    path: string
    step: string
    status: number
    tag: string
    condition: string
    body: number
    wire: number
  }[] = []
  let step = 'flight'
  // Routing disables browser caching. Observe the HTTP/1.1 origin instead,
  // before TLS termination and before Chromium combines a 304 with stored bytes.
  host.prependListener('request', (req, res) => {
    const path = req.url ?? ''
    if (!watched.includes(path)) return
    const socket = req.socket
    const before = socket.bytesWritten
    const condition = req.headers['if-none-match'] ?? ''
    const phase = step
    res.on('finish', () => {
      responses.push({
        path,
        step: phase,
        status: res.statusCode,
        tag: String(res.getHeader('etag')),
        condition,
        body: Number(res.getHeader('content-length') ?? 0),
        wire: socket.bytesWritten - before,
      })
    })
  })

  const browser = await chromium.launch({
    args: [
      '--disable-webgpu',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-certificate-errors-spki-list=' + spki,
    ],
  })
  try {
    const viewport = { width: 1280, height: 800 }
    const page = await browser.newPage({ viewport })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const report: Record<string, unknown> = {
      sha,
      browser: browser.version(),
      viewport,
      errors,
      responses,
    }
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const deck = page.getByRole('dialog', { name: 'Observatory' })
    const ready = { timeout: 60000 }
    async function open() {
      await click('Flights')
      await click('Observatory')
    }
    async function target(key: string) {
      await expect(deck).toHaveAttribute('data-target', key, ready)
      await expect(deck).toHaveAttribute('data-phase', 'ready', ready)
      await expect(deck.locator('canvas')).toHaveAttribute('data-backend', 'webgl2')
      if (key === 'hole') await expect(deck.locator('.caption')).toContainText('enhanced colour')
      // The phase and backend have already been checked. Software WebGL can
      // still have several draws queued when the compositor reads the PNG.
      const start = performance.now()
      const png = await page.screenshot({ path: out + '/' + step + '.png', timeout: 120_000 })
      console.log('Readback', step, Math.round(performance.now() - start), 'ms')
      report[step] = await sample(page, png)
    }
    async function close() {
      await click('Close observatory')
      await expect(deck).toHaveCount(0)
      await expect(page.locator('#space')).toBeFocused()
    }
    try {
      await page.goto(new URL('/play?mode=sol', url).href)
      await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
      assert.equal(await page.evaluate(() => document.documentElement.dataset.build), sha)
      assert.ok(await page.evaluate(() => crossOriginIsolated))
      assert.deepEqual(
        responses.map((r) => r.path),
        [catalogue],
      )
      step = 'first'
      await open()
      await target('hole')
      step = 'away'
      await click('Nebula')
      await target('nebula')
      step = 'retarget'
      await click('Black hole')
      await target('hole')
      await close()
      step = 'reopen'
      await open()
      await target('hole')
      await close()

      step = 'lab'
      await page.goto(new URL('?selftest', url).href)
      const lab = page.locator('.flight-test')
      await expect(lab).toBeVisible(ready)
      await lab.locator('.device').selectOption('boat')
      await lab.locator('.os').selectOption('linux')
      await lab.locator('.browser').selectOption('chromium')
      await lab.locator('.version').fill(browser.version())
      await lab.locator('.mode').selectOption('startup')
      await lab.locator('.attest').check()
      await lab.locator('form button').click()
      await expect(lab.locator('.results')).toContainText('cold load unverified')
      report.startup = await lab.locator('.results').innerText()
      const timing = await page.evaluate((path) => {
        const [entry] = performance.getEntriesByName(new URL(path, location.href).href)
        const { transferSize, encodedBodySize } = entry as PerformanceResourceTiming
        return { transferSize, encodedBodySize }
      }, catalogue)
      report.lab = timing
      assert.ok(timing.transferSize < timing.encodedBodySize, 'Warm catalogue looks cold')
      for (const path of watched) {
        const rows = responses.filter((r) => r.path === path)
        const first = rows[0]!
        assert.equal(first.status, 200)
        assert.equal(first.condition, '')
        assert.match(first.tag, /^"[a-f0-9]{64}"$/)
        assert.ok(first.wire > first.body && first.body > 0)
        const steps = rows.map((r) => r.step)
        if (path === catalogue) assert.equal(steps.at(-1), 'lab')
        else assert.deepEqual(steps, ['first', 'retarget', 'reopen'])
        for (const row of rows.slice(1)) {
          assert.equal(row.status, 304, path + ' ' + row.step)
          assert.equal(row.condition, first.tag)
          assert.equal(row.tag, first.tag)
          assert.equal(row.body, 0)
          assert.ok(row.wire > 0 && row.wire < first.body)
        }
      }
      assert.deepEqual(errors, [])
    } catch (error) {
      report.failure = String(error)
      await page.screenshot({ path: out + '/failure.png' }).catch(() => {})
      throw error
    } finally {
      await writeFile(out + '/report.json', JSON.stringify(report, null, 2) + '\n')
    }
  } finally {
    await browser.close()
  }
}
