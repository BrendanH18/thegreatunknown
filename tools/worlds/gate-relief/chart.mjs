// Fixed east/north offsets in the C2505 chart, rounded to 100 m.
// Never subtract the moving ship or the first observed gate. Each chart
// has a distinct octave phase. Their 3.5 km eye supports do not intersect.
const sites = [
  [0, 0, 1],
  [12600, -9000, 2.71],
  [18900, -13600, 4.13],
]
export function locate(p, phase) {
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i]
    const x = p.x - site[0],
      y = p.y - site[1]
    const r = Math.hypot(x, y)
    if (r >= 3500) continue
    p.set(x, y)
    phase.value = site[2]
    const t = Math.max(0, (r - 2000) / 1500)
    return 1 - t * t * (3 - 2 * t)
  }
  return 0
}
