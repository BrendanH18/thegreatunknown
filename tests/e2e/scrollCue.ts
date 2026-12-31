import { expect, type Locator } from '@playwright/test'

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
    const hit = shown && document.elementFromPoint(text.x + text.width / 2, text.y + 6)
    const places = () =>
      [...root.querySelectorAll('*')]
        .filter((element) => element !== cue)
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
      modes: faces.filter(({ button }) => button.closest('.ldModes')).map((face) => face.height),
      catchesPress: !!hit && cue.contains(hit),
      moves: before !== toggled,
    }
  }, scroller)
}

/** The cue shows exactly when content is hidden below, and changes nothing else. */
export async function expectCue(panel: Locator, scroller: string, name: string) {
  let reading!: Awaited<ReturnType<typeof cueReading>>
  await expect(async () => {
    reading = await cueReading(panel, scroller)
    expect(reading.shown, name).toBe(reading.below)
  }).toPass({ timeout: 5000 })
  if (reading.shown) expect.soft(reading.readable, name + ' lettering').toBe(true)
  expect.soft(reading, name).toMatchObject({ catchesPress: false, moves: false })
  return reading
}
