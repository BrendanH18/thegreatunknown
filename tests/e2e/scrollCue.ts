import { expect, type Locator, type Page } from '@playwright/test'
import { contacts } from './touch'

/** Measure the "More ↓" cue as the pilot sees it. A clipped element still
 * has a CSS box, so compare the lettering with every clipping ancestor. */
export async function cueReading(panel: Locator, scroller: string) {
  return panel.getByText('More ↓', { exact: true }).evaluate((cue: HTMLElement, selector) => {
    const root = cue.closest<HTMLElement>('dialog, .landingDeck')!
    const list = root.matches(selector) ? root : root.querySelector<HTMLElement>(selector)!
    type Edges = { left: number; top: number; right: number; bottom: number }
    function exposed(element: Element, { left, top, right, bottom }: Edges) {
      for (let at = element.parentElement; at; at = at.parentElement) {
        if (getComputedStyle(at).overflowY === 'visible') continue
        const box = at.getBoundingClientRect()
        left = Math.max(left, box.left)
        top = Math.max(top, box.top)
        right = Math.min(right, box.right)
        bottom = Math.min(bottom, box.bottom, innerHeight)
      }
      return { left, top, right, bottom, width: right - left, height: bottom - top }
    }
    function lettering(node: Node) {
      const range = document.createRange()
      range.selectNodeContents(node)
      return range.getBoundingClientRect()
    }
    // Leave out the empty space above and below the glyphs.
    function glyphs(button: Element) {
      const { left, right, top, bottom } = lettering(button)
      const spare = Math.max(0, (bottom - top - parseFloat(getComputedStyle(button).fontSize)) / 2)
      return { left, right, top: top + spare, bottom: bottom - spare }
    }
    const shown = cue.checkVisibility()
    const text = lettering(cue)
    const seen = exposed(cue, text)
    const buttons = [...root.querySelectorAll('button')].filter((b) => b.checkVisibility())
    const faces = buttons.map((button) => {
      const box = button.getBoundingClientRect()
      const height = exposed(button, box).height
      return { button, whole: height > box.height - 1, height }
    })
    const covered = faces.filter(({ button, whole }) => {
      const label = glyphs(button)
      return (
        shown &&
        whole &&
        label.left < seen.right &&
        label.right > seen.left &&
        label.top < seen.bottom &&
        label.bottom > seen.top
      )
    })
    // A press aimed at a button in full view must still reach it.
    const tag = cue.getBoundingClientRect()
    const cramped = faces.filter(({ button, whole }) => {
      const box = button.getBoundingClientRect()
      const across = Math.min(box.right, tag.right) - Math.max(box.left, tag.left)
      const down = Math.min(box.bottom, tag.bottom) - Math.max(box.top, tag.top)
      if (!shown || !whole || across <= 0 || down <= 0) return false
      return box.width - across < 44 && box.height - down < 40
    })
    const hit = shown && document.elementFromPoint(text.x + text.width / 2, text.y + 6)
    const places = () =>
      [...root.querySelectorAll('*')]
        .filter((element) => !cue.contains(element))
        .map((element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return [x, y, width, height].map(Math.round).join() + ',' + element.scrollHeight
        })
        .join('\n')
    const before = places()
    cue.hidden = !cue.hidden
    const toggled = places()
    cue.hidden = !cue.hidden
    return {
      below: list.scrollTop + list.clientHeight < list.scrollHeight - 1,
      shown,
      readable: seen.width > text.width - 1 && seen.height > text.height - 1,
      covered: covered.map(({ button }) => button.textContent),
      cramped: cramped.map(({ button }) => button.textContent),
      modes: faces.filter(({ button }) => button.closest('.ldModes')).map((face) => face.height),
      catchesPress: !!hit && cue.contains(hit),
      moves: before !== toggled,
    }
  }, scroller)
}

/** The cue shows exactly when content is hidden below, and changes nothing else. */
export async function expectCue(panel: Locator, scroller: string, name: string) {
  // A single layout read can take over five seconds on software graphics.
  // Give pending scroll and resize events time to catch up only on a mismatch.
  let reading = await cueReading(panel, scroller)
  if (reading.shown !== reading.below) {
    await expect(async () => {
      reading = await cueReading(panel, scroller)
      expect(reading.shown, name).toBe(reading.below)
    }).toPass({ timeout: 5000 })
  }
  if (reading.shown) expect.soft(reading.readable, name + ' lettering').toBe(true)
  expect.soft(reading, name).toMatchObject({ catchesPress: reading.shown, moves: false })
  return reading
}

/** Record anything other than the cue that hears a press or changes value. */
export async function watchPresses(page: Page) {
  await page.evaluate(() => {
    document.body.dataset.strays = ''
    for (const type of ['pointerdown', 'mousedown', 'click', 'input', 'change'])
      window.addEventListener(
        type,
        ({ target }) => {
          if (target instanceof Element && !target.closest('.scrollCue'))
            document.body.dataset.strays += `${type} ${target.className || target.tagName}; `
        },
        true,
      )
  })
  return () => expect(page.locator('body')).toHaveAttribute('data-strays', '')
}

/** Tap, click, swipe and slide off the cue with real input. Each turns or
 * leaves the panel, and nothing else hears it or takes the focus. */
export async function pressCue(page: Page, list: Locator, cue: Locator, chromium: boolean) {
  const quiet = await watchPresses(page)
  const focus = await page.evaluateHandle(() => document.activeElement)
  const top = () => list.evaluate((el) => el.scrollTop)
  const pages = await list.evaluate((el) => {
    el.scrollTop = 0
    return { height: el.clientHeight, room: el.scrollHeight - el.clientHeight }
  })
  const turned = Math.min(pages.height * 0.8, pages.room) - 2
  async function rest() {
    await list.evaluate((el) => el.scrollTo(0, 0))
    // A pressed cue keeps its place for a double tap before it settles.
    await page.waitForTimeout(550)
    await expect(cue).toBeVisible()
    const { x, y, width, height } = (await cue.boundingBox())!
    return { x: x + width / 2, y: y + height / 2 }
  }
  const spot = await rest()
  await page.touchscreen.tap(spot.x, spot.y)
  await expect.poll(top, 'tap').toBeGreaterThanOrEqual(turned)
  await rest()
  await page.mouse.click(spot.x, spot.y)
  await expect.poll(top, 'click').toBeGreaterThanOrEqual(turned)
  await rest()
  const swipe = Math.min(60, pages.room)
  await page.mouse.move(spot.x, spot.y)
  await page.mouse.down()
  await page.mouse.move(spot.x, spot.y - 60, { steps: 4 })
  await page.mouse.up()
  expect(await top(), 'drag').toBeCloseTo(swipe, -1)
  await rest()
  // Along the row under the cue, where a slider would follow the pointer.
  await page.mouse.move(spot.x, spot.y)
  await page.mouse.down()
  await page.mouse.move(spot.x - 120, spot.y, { steps: 4 })
  await page.mouse.up()
  expect(await top(), 'slide off').toBe(0)
  if (chromium) {
    const touch = await contacts(page)
    await rest()
    await touch('touchStart', { id: 1, ...spot })
    await touch('touchMove', { id: 1, x: spot.x + 2, y: spot.y + 6 })
    await touch('touchEnd')
    await expect.poll(top, 'wobble').toBeGreaterThanOrEqual(turned)
    await rest()
    await touch('touchStart', { id: 1, ...spot })
    for (const y of [20, 40, 60]) await touch('touchMove', { id: 1, x: spot.x, y: spot.y - y })
    await touch('touchEnd')
    expect(await top(), 'swipe').toBeCloseTo(swipe, -1)
    await rest()
    await touch('touchStart', { id: 1, ...spot })
    for (const x of [40, 80, 120]) await touch('touchMove', { id: 1, x: spot.x - x, y: spot.y })
    await touch('touchEnd')
    expect(await top(), 'finger slides off').toBe(0)
  }
  await quiet()
  expect(await focus.evaluate((el) => el === document.activeElement)).toBe(true)
  await rest()
}
