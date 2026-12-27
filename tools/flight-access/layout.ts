// Playwright serializes these functions into the fixture page.
export function layout() {
  const issues: string[] = []
  // Some engines add the width to a rounded left edge to get the right
  // edge. Compare both sides at the same single precision as the inputs.
  const before = (a: number, b: number) => Math.fround(a) < Math.fround(b)
  const selector = 'header button, .warp div, .brand, .abort, .phase, .guidance div, .bore'
  const items = [...document.querySelectorAll(selector)].filter(
    (el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden',
  )
  for (const [i, el] of items.entries()) {
    const r = el.getBoundingClientRect()
    const label = el.getAttribute('class') || el.textContent
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
      issues.push(label + ' outside viewport')
    if (el.matches('button')) {
      if (r.height < 44 || r.width < 44) issues.push(label + ' too small')
      if (el.scrollWidth > el.clientWidth + 1) issues.push(label + ' clipped')
      for (const x of [r.left + 4, r.right - 4])
        for (const y of [r.top + 4, r.bottom - 4])
          if (!el.contains(document.elementFromPoint(x, y))) issues.push(label + ' blocked')
    }
    for (const other of items.slice(0, i)) {
      const q = other.getBoundingClientRect()
      if (
        before(r.left, q.right) &&
        before(q.left, r.right) &&
        before(q.top, r.bottom) &&
        before(r.top, q.bottom)
      )
        issues.push(label + ' overlaps ' + (other.className || other.textContent))
    }
  }
  const instruments = [
    ...document.querySelectorAll('.flight, .target, .controls, .bore, .axes'),
  ].map((el) => el.getBoundingClientRect().toJSON())
  return { issues, instruments }
}

export function contrast(el: Element) {
  const style = getComputedStyle(el)
  const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number)
  const plate = channels(style.backgroundColor).slice(0, 3)
  function luminance(color: number[]) {
    const alpha = color[3] ?? 1
    const [r, g, b] = plate.map((n, i) => {
      const c = (alpha * color[i]! + (1 - alpha) * n) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const background = luminance(plate)
  const ratio = (color: string) => (luminance(channels(color)) + 0.05) / (background + 0.05)
  return {
    text: ratio(style.color),
    focus: ratio(style.outlineColor),
    outline: parseFloat(style.outlineWidth),
  }
}
