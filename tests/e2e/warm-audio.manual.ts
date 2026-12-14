import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { viewport } from '../../tools/perf/flight-route'
import { install } from '../../tools/perf/flight-samples'

// Same native self-test and actual keyboard gesture as the flight profile.
// Change only AudioContext availability or the first trusted key. Capture
// all periods including the cost of the separate, unbound Y gesture.
for (const order of [
  ['stock', 'unavailable', 'separate'],
  ['separate', 'unavailable', 'stock'],
]) {
  test('WebKit first gesture ' + order.join(' → '), async ({ playwright, baseURL }, info) => {
    for (const arm of order) {
      const browser = await playwright.webkit.launch()
      const page = await browser.newPage({ baseURL: baseURL!, viewport })
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      try {
        await page.addInitScript(install)
        if (arm === 'unavailable') {
          await page.addInitScript(() => {
            Object.defineProperty(window, 'AudioContext', { value: undefined })
          })
        } else {
          await page.addInitScript(() => {
            const resume = AudioContext.prototype.resume
            AudioContext.prototype.resume = function () {
              performance.mark('resume-' + window.trace?.stage)
              return resume.call(this)
            }
          })
        }
        await page.route('**/diagnostics-*.js', (route) =>
          route.fulfill({
            contentType: 'text/javascript',
            body: 'export function mountDeviceTest(root, adapter) { window.observeFlight(adapter); return {dispose(){}} }',
          }),
        )
        await page.goto('/?selftest')
        await page.waitForFunction(() => window.trace?.frames.length >= 12)
        await page.locator('#space').focus()
        expect(await page.evaluate(() => typeof AudioContext)).toBe(
          arm === 'unavailable' ? 'undefined' : 'function',
        )
        const mark = (name: string) => page.evaluate((s) => (window.trace.stage = s), name)
        const wait = (name: string) =>
          page.waitForFunction((s) => window.trace.frames.at(-15)?.stage === s, name)
        if (arm === 'separate') {
          await mark('gesture')
          await page.keyboard.press('y')
          await wait('gesture')
        }
        for (const lap of ['first', 'repeat']) {
          await mark(lap)
          await page.keyboard.down('w')
          await page.keyboard.down('Space')
          await expect(page.locator('.thrust')).toHaveText('100%')
          await page.keyboard.up('w')
          await wait(lap)
          await page.keyboard.up('Space')
          await expect(page.locator('.thrust')).toHaveText('0%')
        }
        const trace = await page.evaluate(() => {
          const { frames, prewarm, stop } = window.trace
          stop()
          const marks = performance.getEntriesByType('mark').map((e) => e.name)
          const resumes = marks.filter((name) => name.startsWith('resume-'))
          return { frames, prewarm, resumes, sha: document.documentElement.dataset.build }
        })
        writeFileSync(info.outputPath(arm + '.json'), JSON.stringify(trace))
        if (arm === 'unavailable') expect(trace.resumes).toHaveLength(0)
        else expect(trace.resumes[0]).toBe(arm === 'stock' ? 'resume-first' : 'resume-gesture')
        expect(errors).toEqual([])
        expect(trace.frames.every((f) => f.valid && f.draws > 0)).toBe(true)
        const stages = new Set(trace.frames.map((f) => f.stage))
        for (const stage of stages) {
          const rows = trace.frames.filter((f) => f.stage === stage)
          const gaps = rows
            .filter((f) => f.frame > 0)
            .map((f) => f.timestampMs - trace.frames[f.frame - 1]!.timestampMs)
          const pipelines = rows.reduce((n, f) => n + f.pipelines, 0)
          console.log(JSON.stringify({ arm, stage, pipelines, worst: Math.max(...gaps) }))
          expect(pipelines).toBe(0)
          if (stage === 'first' || stage === 'repeat')
            expect(rows.at(-1)!.fuel).toBeLessThan(rows[0]!.fuel)
          else expect(rows.every((f) => f.fuel === 18000)).toBe(true)
        }
      } finally {
        await browser.close()
      }
    }
  })
}
