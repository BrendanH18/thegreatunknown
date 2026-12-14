// Unclassified contrast around an arbitrary projected pole. Count narrow
// light and dark excursions, including a spike right at the singularity.
export function inspect(
  image: Pick<ImageData, 'data' | 'width' | 'height'>,
  cx: number,
  cy: number,
  metresPerPixel: number,
) {
  const { width, height, data } = image
  let peak = 0,
    hits = 0,
    sum = 0,
    count = 0,
    core = 0
  for (let y = 3; y < height - 3; y++)
    for (let x = 3; x < width - 3; x++) {
      const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * metresPerPixel
      if (r > 1.7) continue
      count++
      let contrast = 0
      for (const d of [1, width, width - 1, width + 1]) {
        for (let c = 0; c < 3; c++) {
          const p = 4 * (y * width + x) + c
          const a = data[p]! - data[p - 12 * d]!
          const b = data[p]! - data[p + 12 * d]!
          if (a * b > 0) contrast = Math.max(contrast, Math.min(Math.abs(a), Math.abs(b)))
        }
      }
      if (r < 0.15) core = Math.max(core, contrast)
      peak = Math.max(peak, contrast)
      if (contrast >= 8) {
        sum += r
        hits++
      }
    }
  return { count, hits, peak, core, meanRadius: hits ? sum / hits : null }
}
