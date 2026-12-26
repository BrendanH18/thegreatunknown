import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { interruptions } from '../../src/diagnostics/report'
import { nativeReport, requireCompletion, size } from '../../tools/manual-evidence/checks'
import { isolate, observe } from '../../tools/manual-evidence/observe'
import { configureLab, fly } from '../../tools/perf/flight-route'

// Only this manual exercise uses Mesa and a running local sound sink.
// The stock control uses identical checks, including mandatory completion.
const stock = process.env.TGU_MANUAL_STOCK === '1'
test.use({
  viewport: size,
  serviceWorkers: 'block',
  actionTimeout: 10000,
  launchOptions: async ({ launchOptions, browserName }, use) => {
    if (stock || browserName !== 'chromium') return use(launchOptions)
    await use({
      ...launchOptions,
      args: [
        ...(launchOptions.args ?? []),
        '--enable-gpu',
        '--use-gl=angle',
        '--use-angle=gl',
        '--ignore-gpu-blocklist',
      ],
      env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' },
    })
  },
})

type Mark = (name: string) => Promise<void>

test('isolation catches an extra export and a caught storage read', async ({
  page,
  browser,
}, info) => {
  const guard = await isolate(page, info)
  const lab = await configureLab(page, info.project.name, browser.version())
  await lab.locator('form button').click()
  await lab.locator('.abort').click()
  await guard.download()
  await guard.verify()
  await Promise.all([page.waitForEvent('download'), lab.locator('.results a').click()])
  await expect(guard.verify()).rejects.toThrow('unexpected download')
  await page.evaluate(() => {
    try {
      void window.localStorage
    } catch {
      // A caller swallowing the exception must still fail isolation.
    }
  })
  await expect(guard.verify()).rejects.toThrow('storage access: localStorage')
})

async function complete(page: Page, lab: Locator, mark: Mark) {
  await mark('scan')
  await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
  await page.keyboard.press('f')
  const collect = page.locator('.scan span').filter({ hasText: /^Collect$/ })
  await expect(collect.or(lab.locator('.results article'))).toBeVisible({ timeout: 15000 })
  if (await lab.locator('.results article').isVisible()) return false
  await expect(collect).toBeVisible()
  await expect(page.locator('.choose')).toHaveAttribute('value', 'earth')
  await fly(page, mark)
  await mark('settings')
  await page.keyboard.press(',')
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings.locator('[value=low]')).toBeChecked()
  await settings.locator('label.subtitles').click()
  await expect(settings.locator('[name=subtitles]')).not.toBeChecked()
  await settings.getByText('Done').click()
  await expect(settings).toHaveCount(0)
  await mark('checklist')
  await lab.locator('.toggle').click()
  const items = lab.locator('.manual input')
  await expect(items).toHaveCount(4)
  for (const item of await items.all()) {
    await expect(lab.locator('.confirm')).toBeDisabled()
    await item.check()
  }
  await mark('confirm')
  await lab.locator('.confirm').click()
  return true
}

async function reload(lab: Locator, buffer: Buffer, sha: string) {
  await lab.locator('summary').click()
  const file = { name: 'manual.json', mimeType: 'application/json', buffer }
  const input = lab.locator('[type=file]')
  await input.setInputFiles(file)
  await expect(lab.locator('.checked p')).toHaveText(await lab.locator('.results p').innerText())
  const json = buffer.toString()
  const altered = json.includes('"descriptive":true')
    ? json.replace('"descriptive":true', '"descriptive":false')
    : json.replace('"workload":"unknown"', '"workload":"pass"')
  const foreign = json.replace(sha, (sha[0] === 'a' ? 'b' : 'a') + sha.slice(1))
  for (const invalid of [altered, foreign]) {
    expect(invalid).not.toBe(json)
    await input.setInputFiles({ ...file, buffer: Buffer.from(invalid) })
    await expect(lab.locator('.checked')).toContainText('Invalid report')
    await input.setInputFiles(file)
    await expect(lab.locator('.checked p')).toHaveText(await lab.locator('.results p').innerText())
  }
  await lab.locator('summary').click()
}

async function launch(page: Page, lab: Locator, mark: Mark) {
  const article = lab.locator('.results article')
  const launch = lab.locator('.launch')
  await expect(launch.or(article)).toBeVisible({ timeout: 15000 })
  if (await article.isVisible()) return null
  await mark('launch')
  await launch.click()
  await expect(lab.locator('.toggle').or(article)).toBeVisible({ timeout: 30000 })
  if (await article.isVisible()) return null
  const backend = await page.locator('#space').getAttribute('data-backend')
  await page.locator('#space').focus()
  await mark('opening frames')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let remaining = 12
        requestAnimationFrame(function paint() {
          if (--remaining) requestAnimationFrame(paint)
          else resolve()
        })
      }),
  )
  return backend
}

test('isolated manual flight, interruption, local round trip and teardown', async ({
  page,
  browser,
  browserName,
}, info) => {
  test.setTimeout(120000)
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const version = browser.version()
  const guard = await isolate(page, info)
  const lab = await configureLab(page, info.project.name, version)
  await expect(page.locator('html')).toHaveAttribute('data-build', sha)
  const article = lab.locator('.results article')

  async function exercise(name: 'gap' | 'flight' | 'owner') {
    const trace = await observe(page, info, sha, name)
    let backend: string | null = null
    let confirmed = false
    let stalled = false
    let inputError: unknown
    try {
      await lab.locator('form button').click()
      if (name === 'owner') {
        await trace.mark('owner')
        await lab.locator('.abort').click()
      } else {
        backend = await launch(page, lab, trace.mark)
        if (!(await article.isVisible())) {
          if (name === 'gap') {
            // A real main-thread stall in the interruption control only.
            await trace.mark('deliberate stall')
            stalled = await page.evaluate(() => {
              if (document.querySelector('.flight-test .results article')) return false
              const until = performance.now() + 1150
              while (performance.now() < until) {
                /* occupy this task */
              }
              return true
            })
          } else confirmed = await complete(page, lab, trace.mark)
        }
      }
      await expect(article).toBeVisible()
    } catch (error) {
      // A late interruption can retire any control. Keep its report too.
      if (!(await article.isVisible())) throw error
      inputError = error
    } finally {
      await trace.save()
    }
    const buffer = await guard.download()
    await page.screenshot({ path: info.outputPath(name + '.png') })
    const data = nativeReport(buffer.toString(), {
      sha,
      browser: info.project.name,
      version,
      backend,
    })
    console.log(name, stock ? 'stock' : 'prepared', data.interruption ?? data.result)
    if (data.interruption) {
      await expect(article).toContainText(interruptions[data.interruption])
      await expect(article).toContainText('workload · unknown')
    } else {
      await expect(article).toContainText('GPU unknown')
      await expect(article).toContainText('Descriptive only · checklist confirmed')
    }
    await expect(page.locator('.tgu')).toHaveCount(0)
    await expect(page.locator('#space')).toBeHidden()
    await reload(lab, buffer, sha)
    if (name === 'flight') {
      requireCompletion(data)
      expect(confirmed).toBe(true)
    } else {
      expect(data.result).toBe('interrupted')
      expect(name === 'owner' ? ['owner'] : ['frame', 'timeout']).toContain(data.interruption)
      // An earlier interruption leaves this control unproven.
      expect(stalled).toBe(name === 'gap')
    }
    if (inputError) throw inputError
    await lab.locator('.reset').click()
    await expect(lab.locator('.results a')).toHaveCount(0)
  }

  try {
    // Fixed sequence. The interrupted report never satisfies the flight.
    await exercise('gap')
    await exercise('owner')
    // Avoid WebKit's long first wake of Boat's idle PulseAudio null sink.
    // Web Audio remains live and the flight itself still owns the first gesture.
    const sink =
      !stock && browserName === 'webkit'
        ? spawn(
            'pacat',
            ['--playback', '--raw', '--latency-msec=20', '--process-time-msec=10', '/dev/zero'],
            { timeout: 120000 },
          )
        : undefined
    try {
      if (sink) await once(sink, 'spawn')
      await exercise('flight')
      if (sink) expect(sink.exitCode).toBeNull()
    } finally {
      sink?.kill()
    }
  } finally {
    await guard.verify()
  }
})
