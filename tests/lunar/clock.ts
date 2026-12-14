import type { Page } from '@playwright/test'

// Keep native browser scheduling, real drawing and actual DOM inputs.
// Only change rAF timestamps. A stationary timestamp lets the tester read
// the display and enter a command without the next simulation tick racing it.
// Each moving callback owes at most eight unmodified 1/60 s wall ticks.
export function installClock() {
  const request = window.requestAnimationFrame.bind(window)
  let frames = 0
  let previous = -1
  let ticks = 0
  let remaining = 0
  let until = ''
  let expected = ''
  function snapshot() {
    return { frames, ticks, remaining }
  }
  function schedule(count: number, selector: string, match: string) {
    if (remaining) throw new Error('Concurrent clock requests')
    remaining = count
    until = selector
    expected = match
  }
  window.requestAnimationFrame = (callback) =>
    request((timestamp) => {
      if (timestamp !== previous) {
        previous = timestamp
        if (remaining && until && document.querySelector(until)?.textContent?.includes(expected))
          remaining = 0
        const due = Math.min(remaining, 8)
        if (due) frames++
        remaining -= due
        ticks += due
      }
      callback((1000 * ticks) / 60)
    })
  Object.assign(window, { lunarClock: { schedule, snapshot } })
}

declare global {
  interface Window {
    lunarClock: {
      schedule(count: number, selector: string, match: string): void
      snapshot(): { frames: number; ticks: number; remaining: number }
    }
  }
}

export async function advance(page: Page, ticks: number, selector = '', match = '') {
  await page.evaluate((args) => window.lunarClock.schedule(args.ticks, args.selector, args.match), {
    ticks,
    selector,
    match,
  })
  await page.waitForFunction(
    () => !window.lunarClock.snapshot().remaining || document.body.dataset.flight !== 'active',
    undefined,
    { timeout: 650_000 },
  )
  if ((await page.locator('body').getAttribute('data-flight')) !== 'active')
    throw new Error('Flight ended during the scheduled interval')
}
