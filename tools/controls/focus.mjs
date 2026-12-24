// Run after pnpm run build, on Boat. Instrument only the input observer.
/* global window, document, MutationObserver, performance */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'

function instrument() {
  const costs = { callbacks: 0, records: 0, ms: 0, maxMs: 0, drained: 0 }
  window.costs = costs
  window.MutationObserver = class extends MutationObserver {
    constructor(callback) {
      super((records, observer) => {
        if (observer !== window.inputObserver) return callback(records, observer)
        const start = performance.now()
        callback(records, observer)
        const elapsed = performance.now() - start
        costs.records += records.length
        costs.callbacks++
        costs.ms += elapsed
        costs.maxMs = Math.max(elapsed, costs.maxMs)
      })
    }
    observe(target, options) {
      if (target === document && options?.attributeFilter?.includes('aria-modal')) {
        window.inputObserver = this
        window.resumeObserver = () => this.observe(target, options)
      }
      super.observe(target, options)
    }
    takeRecords() {
      const records = super.takeRecords()
      if (this === window.inputObserver) costs.drained += records.length
      return records
    }
  }
}

async function churn() {
  const root = document.createElement('div')
  root.hidden = true
  document.body.append(root)
  const rows = Array.from({ length: 200 }, () => root.appendChild(document.createElement('div')))
  await Promise.resolve()
  const runs = []
  // Stay in this task so frame scheduling and rendering don't enter the comparison.
  for (let round = 0; round < 6; round++) {
    for (const enabled of round % 2 ? [false, true] : [true, false]) {
      if (enabled) window.resumeObserver()
      else window.inputObserver.disconnect()
      const before = { ...window.costs }
      const start = performance.now()
      for (let batch = 0; batch < 20; batch++) {
        for (let i = 0; i < rows.length; i++) {
          if (i % 4) rows[i].textContent = String(batch)
          else rows[i].replaceChildren(document.createElement('span'))
        }
        await Promise.resolve()
      }
      runs.push({
        enabled,
        ms: performance.now() - start,
        callbackMs: window.costs.ms - before.ms,
        records: window.costs.records - before.records,
      })
    }
  }
  window.resumeObserver()
  root.remove()
  return runs
}

const directory = 'artifacts/w1/focus/'
const server = await preview({ preview: { host: '127.0.0.1' } })
try {
  for (const name of ['chromium', 'chrome', 'webkit']) {
    const browser =
      name === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: name })
    try {
      const page = await browser.newPage({ viewport: { width: 800, height: 560 } })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript(instrument)
      await page.goto('http://127.0.0.1:4173/play?mode=sol')
      await page.waitForSelector('body[data-flight="active"]')
      await page.keyboard.down('Space')
      await page.waitForFunction(() => document.querySelector('.thrust').textContent === '100%')
      const live = await page.evaluate(async () => {
        const c = window.costs
        for (const key of Object.keys(c)) c[key] = 0
        const start = performance.now()
        await new Promise((resolve) => window.setTimeout(resolve, 3000))
        return { ...c, elapsedMs: performance.now() - start }
      })
      assert.ok(live.callbacks > 0)
      const runs = await page.evaluate(churn)
      for (const run of runs) assert.equal(run.records, run.enabled ? 4000 : 0)
      await page.keyboard.up('Space')
      await page.waitForFunction(() => document.querySelector('.thrust').textContent === '0%')
      await page.screenshot({ path: directory + 'flight-' + name + '.png' })
      assert.deepEqual(errors, [])
      const report = { name, version: browser.version(), live, runs }
      await writeFile(directory + name + '.json', JSON.stringify(report, null, 2))
      const average = (enabled) =>
        runs.filter((run) => run.enabled === enabled).reduce((sum, run) => sum + run.ms, 0) / 120
      log(name, live, 'ms per 200 updates, observed / disconnected', average(true), average(false))
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
