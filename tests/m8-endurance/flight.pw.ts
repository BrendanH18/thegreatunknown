import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { expect, test } from '@playwright/test'
import { controls } from './control'
import { trend, type Reading } from './heap'
import { observe, probe } from './probe'

test('ordinary Sol flight returns from repeated observations with one ship', async ({
  page,
  browser,
}, info) => {
  const control = process.env.ENDURANCE === 'control'
  const long = control || process.env.ENDURANCE === '1'
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const system = await browser.newBrowserCDPSession()
  const { gpu } = await system.send('SystemInfo.getInfo')
  const renderer = gpu.auxAttributes?.glRenderer
  await system.detach()
  console.log(renderer)
  expect(renderer).toMatch(process.env.LIBGL_ALWAYS_SOFTWARE === '1' ? /llvmpipe/i : /SwiftShader/i)
  const cdp = await page.context().newCDPSession(page)
  const errors: string[] = []
  const samples: Reading[] = []
  const checkpoints: unknown[] = []
  const workers: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (
      message.type() === 'error' ||
      /GL_INVALID|shader error|validation error/i.test(message.text())
    )
      errors.push(message.text())
  })
  page.on('worker', (worker) => {
    workers.push('start ' + worker.url())
    worker.on('close', () => workers.push('stop ' + worker.url()))
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const flight = page.locator('#space')
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const camera = page.locator('.cycleView span')
  const stats = page.locator('pre.telemetry')
  let start = performance.now()
  const elapsed = () => performance.now() - start
  const until = (ms: number) => sleep(Math.max(0, ms - elapsed()))
  let cancelled = false
  let sampling: Promise<void> | undefined
  async function sample() {
    for (let i = 0; i < 600 && !cancelled; i++) {
      await until(i * 1000 + 100)
      if (cancelled) break
      const requestMs = elapsed()
      const heap = await cdp.send('Runtime.getHeapUsage')
      const point = { requestMs, elapsedMs: elapsed(), ...heap }
      samples.push(point)
      if (i % 60 === 59)
        console.log('minute', (i + 1) / 60, Math.min(...samples.slice(-60).map((s) => s.usedSize)))
    }
  }
  async function record(stage: string, telemetry?: string) {
    const state = await page.evaluate(observe)
    const dom = await cdp.send('Memory.getDOMCounters')
    const entry = {
      stage,
      elapsedMs: elapsed(),
      ...state,
      dom,
      workers: page.workers().length,
      telemetry,
    }
    checkpoints.push(entry)
    expect(state.gl?.interrupted).toBe(false)
    expect([state.width, state.height]).toEqual([1280, 800])
    return entry
  }
  async function interact(index: number) {
    await page.keyboard.press('f')
    await expect(page.locator('.objective')).toContainText('already surveyed')
    await page.keyboard.press('v')
    await expect(camera).toHaveText('cockpit')
    await record('cockpit ' + index)
    await page.keyboard.press('v')
    await expect(camera).toHaveText('chase')
    await button('Flights').click()
    await button('Observatory').click()
    await expect(deck).toHaveAttribute('data-target', 'hole')
    await expect(deck).toHaveAttribute('data-phase', 'ready')
    await expect(deck.locator('canvas')).toHaveAttribute('data-backend', 'webgl2')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await button('Sun').click()
    await expect(deck).toHaveAttribute('data-target', 'sun')
    await expect(deck).toHaveAttribute('data-phase', 'ready')
    await record('sun ' + index)
    await button('Close observatory').click()
    await expect(deck).toHaveCount(0)
    await expect(flight).toBeFocused()
    await expect(page.locator('.factor')).toHaveText('1×')
    await expect.poll(async () => (await page.evaluate(observe)).gl?.lost).toBe(index + 1)
    await page.keyboard.press('Backquote')
    await expect(stats).toContainText('resourcePreset high')
    await expect(stats).toContainText('earthDetail full')
    await expect(stats).toContainText('earthStatus ready')
    await expect(stats).toContainText('observatory   phase closed')
    await expect(stats).toContainText('graphics   devices 1    retiring 0')
    await expect(stats).toContainText('discoveries 1')
    await expect(stats).toContainText('storageOverBudget false')
    const result = await record('resumed ' + index, await stats.innerText())
    await page.keyboard.press('Backquote')
    await expect(stats).toBeHidden()
    return result
  }
  let drive: Awaited<ReturnType<typeof controls>> | undefined
  async function cycle(index: number) {
    const result = drive ? await record('resumed ' + index, await drive()) : await interact(index)
    expect(result.gl?.opened).toBe(index + 2)
    expect(result.gl?.lost).toBe(index + 1)
    expect(result.dialogs).toBe(0)
    expect(errors).toEqual([])
    console.log('resumed', index, Math.round(elapsed()), result.workers, result.elements, result.gl)
    return result
  }

  try {
    await page.addInitScript(probe)
    await page.goto('/play?mode=sol')
    await expect(page.locator('html')).toHaveAttribute('data-build', sha)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await expect(flight).toHaveAttribute('data-backend', 'webgl2')
    await button('Fly silent').click()
    await expect(flight).toBeFocused()
    await expect(button('Select target')).toHaveAccessibleDescription('Earth')
    await page.keyboard.down('Space')
    await expect(page.locator('.thrust')).toHaveText('100%')
    await expect(page.locator('.fuel')).not.toHaveText(/18000/)
    await page.keyboard.up('Space')
    await expect(page.locator('.thrust')).toHaveText('0%')
    await page.keyboard.press('f')
    await expect(page.getByRole('button', { name: /^Collect/ })).toBeEnabled()
    if (control) drive = await controls(page)
    start = performance.now()
    const warm = await cycle(0)
    // Predeclare the same three complete visits over 90 s in every
    // control. Warm all lazy code without looking at heap values.
    if (control) {
      for (const i of [1, 2]) {
        await until(i * 30000)
        await cycle(i)
      }
      expect(elapsed()).toBeLessThan(90000)
      await until(90000)
    }
    start = performance.now()
    if (long)
      sampling = sample().catch((reason: unknown) => {
        errors.push(String(reason))
      })
    for (let i = 1; i <= (long ? 10 : 1); i++) {
      if (long) await until((i - 1) * 60000 + 12000)
      const current = await cycle(i + (control ? 2 : 0))
      expect(current.workers).toBe(warm.workers)
      expect(current.canvases).toBe(warm.canvases)
      expect(current.gl?.live).toEqual(warm.gl?.live)
      if (long) expect(elapsed()).toBeLessThan(i * 60000)
    }
    if (long) {
      await sampling
      await until(600000)
    }
    const end = await record('end')
    expect(end.rate).toBe('1×')
    expect(end.gl?.live).toEqual(warm.gl?.live)
    expect(errors).toEqual([])
    if (long) {
      const summary = trend(samples)
      console.log(summary)
      expect(summary.withinLimits).toBe(true)
      expect(summary.variedMinima, 'Identical minute minima leave the trend unknown').toBe(true)
    }
  } finally {
    cancelled = true
    await sampling
    const data = {
      sha,
      renderer,
      browser: browser.version(),
      control,
      long,
      elapsedMs: elapsed(),
      errors,
      workers,
      checkpoints,
      samples,
    }
    await writeFile(info.outputPath('flight.json'), JSON.stringify(data, null, 2))
  }
})
