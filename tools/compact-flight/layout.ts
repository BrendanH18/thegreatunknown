// Runs in the page. Bound the brightest possible backing by compositing
// the local plate over white, without credit for the HUD gradient or shadow.
export function layout() {
  const find = (s: string) => document.querySelector<HTMLElement>(s)!
  const plate = find('.flight .fuel')
  const digits = find('.mass')
  const rgb = (s: string) => s.match(/[\d.]+/g)!.map(Number)
  const light = (color: number[]) => {
    const alpha = color[3] ?? 1
    return [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
      const v = 1 - alpha + (alpha * color[i]!) / 255
      return sum + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  }
  const background = light(rgb(getComputedStyle(plate).backgroundColor))
  const ratio = (el: Element) =>
    (light(rgb(getComputedStyle(el).color)) + 0.05) / (background + 0.05)
  const contrast = Math.min(ratio(plate), ratio(digits))
  const issues: string[] = []
  const bounds = find('.tgu').getBoundingClientRect()
  const size = parseFloat(getComputedStyle(digits).fontSize)
  if (
    contrast < 4.5 ||
    size < 14 ||
    !digits.offsetWidth ||
    plate.scrollWidth > plate.clientWidth + 1
  )
    issues.push('fuel')
  // When the warp group moves into guidance, compare both of its buttons
  // and its reading with their neighbours, not with their own container.
  const items = [
    ...document.querySelectorAll(
      '.tgu button,.flight-sound button,.bore,.phase,.guidance div:not(.warp),.flight,.objective,.range,.detail,.brief,.warp div',
    ),
  ].filter((el) => el.getClientRects().length)
  const label = (el: Element) => el.getAttribute('class') || el.textContent?.trim().slice(0, 12)
  let minTouch = Infinity
  for (const [i, item] of items.entries()) {
    const a = item.getBoundingClientRect()
    if (
      a.left < bounds.left - 1 ||
      a.right > bounds.right + 1 ||
      a.bottom > bounds.bottom + 1 ||
      a.top < bounds.top - 1
    )
      issues.push(label(item) + ' outside')
    if (item.matches('button')) {
      minTouch = Math.min(minTouch, a.width, a.height)
      if (a.width < 44 || a.height < 44) issues.push(label(item) + ' small')
      for (const x of [a.left + 4, a.right - 4])
        for (const y of [a.top + 4, a.bottom - 4])
          if (!item.contains(document.elementFromPoint(x, y))) issues.push(label(item) + ' blocked')
    }
    for (const other of items.slice(i + 1)) {
      const b = other.getBoundingClientRect()
      if (
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5
      )
        issues.push(label(item) + ' / ' + label(other))
    }
  }
  return {
    width: innerWidth,
    height: innerHeight,
    bounds: bounds.toJSON(),
    contrast,
    minTouch,
    mode: find('.state small:last-child').textContent,
    reticle: find('.bore').getBoundingClientRect().toJSON(),
    entry: document.querySelector('.entry')?.getBoundingClientRect().toJSON(),
    abort: find('.abort').getBoundingClientRect().toJSON(),
    size,
    mass: digits.getBoundingClientRect().toJSON(),
    fuel: plate.textContent,
    issues,
  }
}
