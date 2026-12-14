import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type * as Sol from '../../tools/validation/sol'

test('Sol numerical references in the browser', async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 680, height: 780 })
  await page.route('**/__ephemeris', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<meta charset="utf-8"><style>pre{margin:24px;font:16px/1.35 monospace}</style><pre></pre>',
    }),
  )
  await page.goto('http://127.0.0.1:5173/__ephemeris')
  const version = `${info.project.name} ${browser.version()}`
  const result = await page.evaluate(async (version) => {
    const path = '/tools/validation/sol.ts'
    const { verifySol }: typeof Sol = await import(path)
    const start = performance.now()
    const report = verifySol()
    const elapsedMs = performance.now() - start
    const fixed = (value: number) => value.toFixed(4).padStart(11)
    document.querySelector('pre')!.textContent = [
      `Sol from J2000    ${version}    ${elapsedMs.toFixed(2)} ms`,
      `${report.bodies.length} bodies    ${report.locks.length} synchronous moons`,
      '',
      'Measured period (days) and Horizons position residuals (km)',
      'Body           Period       Epoch     +Month      +Year',
      ...report.trajectories.map(
        ({ id, measuredDays, offsetsKm }) =>
          id.padEnd(11) + fixed(measuredDays) + offsetsKm.map(fixed).join(''),
      ),
      '',
      'Mean sub-parent longitude (degrees)    |mean| < 5',
      'Moon            Orbit    Monthly     Annual',
      ...report.locks.map(
        ({ id, orbit, monthly, annual }) =>
          id.padEnd(11) + [orbit.mean, monthly.mean, annual.mean].map(fixed).join(''),
      ),
    ].join('\n')
    return { version, elapsedMs, ...report }
  }, version)
  expect(result.bodies).toHaveLength(33)
  expect(result.locks).toHaveLength(21)
  await writeFile(info.outputPath('sol.json'), JSON.stringify(result, null, 2))
  await page.screenshot({ path: info.outputPath('sol.png'), fullPage: true })
})
