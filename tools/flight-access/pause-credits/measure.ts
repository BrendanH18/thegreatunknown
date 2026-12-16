// Executed only by Playwright. Include the full credits surface, since
// the padding outside the summary also masks pixels and intercepts input.
export function measure() {
  const panel = document.querySelector<HTMLDetailsElement>('#credits')!
  const rect = panel.getBoundingClientRect()
  const open = panel.open
  const errors: string[] = []
  const overlaps: Record<string, number[]> = {}
  const hud = document.querySelector<HTMLElement>('#hud')!
  const safe = hud.getBoundingClientRect()
  if (document.querySelector('.tgu.paused') && !rect.width) errors.push('missing credits')
  const within = (r: DOMRect) =>
    r.top >= safe.top - 1 &&
    r.bottom <= safe.bottom + 1 &&
    r.left >= safe.left - 1 &&
    r.right <= safe.right + 1
  if (rect.width && !within(rect)) errors.push('clipped panel')
  const scrolled: string[] = []
  const initial = hud.scrollTop
  const items = document.querySelectorAll<HTMLElement>(
    '.tgu:not([hidden]) :is(button,.bore,.lesson,.objective,.brief,.flight,.phase,.range,.warp div,.guidance div,.detail)',
  )
  const marker = document.querySelector('.bore')!.getBoundingClientRect()
  for (const el of items) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const label = el.getAttribute('class') || el.textContent!.trim().slice(0, 15)
    function overlap(a: DOMRect, key: string) {
      const x = Math.min(a.right, r.right) - Math.max(a.left, r.left)
      const y = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)
      if (x > 0.5 && y > 0.5) {
        overlaps[key] = [x, y]
        errors.push(key)
      }
    }
    overlap(rect, 'credits / ' + label)
    if (el.matches('.lesson,.objective,.brief,button')) overlap(marker, 'sight / ' + label)
    if (el.matches('button')) {
      if (!within(r)) {
        el.scrollIntoView({ block: 'nearest' })
        scrolled.push(label)
      }
      const pos = el.getBoundingClientRect()
      if (!within(pos)) errors.push('clipped ' + label)
      for (const x of [pos.x + 5, pos.right - 5])
        for (const y of [pos.y + 5, pos.bottom - 5])
          if (!el.contains(document.elementFromPoint(x, y))) errors.push('blocked ' + label)
      hud.scrollTop = initial
    }
  }
  const targets = []
  function luminance(color: string) {
    const channels = color
      .match(/\d+/g)!
      .map((v) => Number(v) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  }
  if (rect.width)
    for (const el of panel.querySelectorAll<HTMLElement>(open ? 'summary,a' : 'summary')) {
      const r = el.getBoundingClientRect()
      const name = el.textContent!.trim()
      const style = getComputedStyle(el)
      const background =
        style.backgroundColor === 'rgba(0, 0, 0, 0)'
          ? getComputedStyle(panel).backgroundColor
          : style.backgroundColor
      const contrast = (luminance(style.color) + 0.05) / (luminance(background) + 0.05)
      if (contrast < 4.5 || !within(r)) errors.push('unreadable ' + name)
      targets.push({ name, rect: r.toJSON(), contrast })
      if (r.width < 44 || r.height < 44 || el.scrollWidth > el.clientWidth + 1)
        errors.push('size ' + name)
      for (const x of [r.x + 4, r.x + r.width / 2, r.right - 4])
        for (const y of [r.y + 4, r.y + r.height / 2, r.bottom - 4])
          if (!el.contains(document.elementFromPoint(x, y))) errors.push('blocked ' + name)
    }
  return {
    width: innerWidth,
    height: innerHeight,
    safe: safe.toJSON(),
    open,
    credits: rect.toJSON(),
    marker: marker.toJSON(),
    targets,
    overlaps,
    scrolled,
    errors: [...new Set(errors)],
  }
}
