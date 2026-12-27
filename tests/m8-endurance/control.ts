import type { Page } from '@playwright/test'

type Step =
  | 'survey'
  | 'cockpit'
  | 'flights'
  | 'observatory'
  | 'sun'
  | 'close'
  | 'returned'
  | 'debug'
  | 'hidden'

// Keep one set of read-only DOM checks in the page. Avoid repeatedly
// building accessibility trees and pulling debug output into the driver.
// The driver still sends trusted keyboard and mouse events to the game.
export async function controls(page: Page) {
  const reader = await page.evaluateHandle(() => {
    const ship = document.querySelector('#space')
    function button(selector: string, text: string) {
      for (const el of document.querySelectorAll(selector)) if (el.textContent === text) return el
      return false
    }
    function find(step: Step) {
      const deck = document.querySelector<HTMLElement>('dialog.observatory[open]')
      const camera = document.querySelector('.cycleView span')?.textContent
      const ready = (key: string) =>
        deck?.dataset.phase === 'ready' &&
        deck.dataset.target === key &&
        deck.querySelector('canvas')?.dataset.backend === 'webgl2' &&
        document.querySelector('.factor')?.textContent === 'Paused'
      switch (step) {
        case 'survey':
          return document.querySelector('.objective')?.textContent?.includes('already surveyed')
        case 'cockpit':
          return camera === 'cockpit'
        case 'flights':
          return camera === 'chase' && document.querySelector('.flights')
        case 'observatory':
          return button('dialog[open] button', 'Observatory')
        case 'sun':
          return ready('hole') && button('.observatory nav button', 'Sun')
        case 'close':
          return ready('sun') && deck?.querySelector('.exit')
        case 'returned':
          return (
            !deck &&
            document.activeElement === ship &&
            document.querySelector('.factor')?.textContent === '1×'
          )
        case 'debug': {
          const text = document.querySelector('pre.telemetry')?.textContent
          return [
            'resourcePreset high',
            // The compact globe retires buffers and textures once the full
            // map is ready. Compare like-for-like graphics at every return.
            'earthDetail full',
            'earthStatus ready',
            'observatory   phase closed',
            'graphics   devices 1    retiring 0',
            'discoveries 1',
            'storageOverBudget false',
          ].every((key) => text?.includes(key))
        }
        case 'hidden':
          return document.querySelector<HTMLElement>('pre.telemetry')?.hidden === true
      }
    }
    return async (step: Step) => {
      const start = performance.now()
      while (performance.now() - start < 20000) {
        const result = find(step)
        if (result === true) return null
        if (result) {
          const { x, y, width, height } = result.getBoundingClientRect()
          if (width && height) return { x: x + width / 2, y: y + height / 2 }
        }
        await new Promise((resolve) => setTimeout(resolve, 30))
      }
      throw Error('Unable to confirm ' + step)
    }
  })
  async function check(step: Step) {
    const target = await reader.evaluate((read, step) => read(step), step)
    if (target) await page.mouse.click(target.x, target.y)
  }
  return async () => {
    await page.keyboard.press('f')
    await check('survey')
    await page.keyboard.press('v')
    await check('cockpit')
    await page.keyboard.press('v')
    await check('flights')
    await check('observatory')
    await check('sun')
    await check('close')
    await check('returned')
    await page.keyboard.press('Backquote')
    await check('debug')
    const counters = await page.evaluate(() => {
      const text = document.querySelector('pre.telemetry')!.textContent
      return text.match(/\b(?:ticks|droppedSeconds|resourceBytes) [\d.]+/g)?.join(' ')
    })
    await page.keyboard.press('Backquote')
    await check('hidden')
    return counters
  }
}
