// Flight owns the 60 Hz clock and vacuum warp. This only requests work.
// Fractions survive smooth frames. Never repay blocked or hidden time.
export function pace(fast: boolean) {
  let last: number | undefined
  let remainder = 0
  function reset() {
    last = undefined
    remainder = 0
  }
  function grant(ms: number) {
    if (!Number.isFinite(ms)) throw new RangeError('Invalid frame time')
    const previous = last
    last = ms
    // Fast assist grants a single bounded slice per visible frame. The pilot
    // still stops at every decision and owns the actual number of ticks.
    if (fast) return 64
    if (previous === undefined || ms <= previous) return 0
    const total = remainder + ((ms - previous) * 60) / 1000
    const steps = Math.floor(total + 1e-9)
    remainder = Math.max(0, total - steps)
    return Math.min(8, steps)
  }
  return { grant, reset }
}

/** Pixel budgets include a slower tier for sustained missed orbit frames. */
export const returnPixels = {
  slow: 112000,
  low: 330000,
  medium: 480000,
  high: 921600,
  ultra: 921600,
}

export function resolution(
  w: number,
  h: number,
  quality: keyof typeof returnPixels,
  requested = 1,
) {
  if (!(Number.isFinite(w) && Number.isFinite(h) && w >= 1 && h >= 1))
    throw new RangeError('Invalid return viewport')
  if (!(Number.isFinite(requested) && requested > 0 && Object.hasOwn(returnPixels, quality)))
    throw new RangeError('Invalid return quality')
  const scale = Math.min(
    requested,
    1440 / Math.max(w, h),
    Math.sqrt(returnPixels[quality] / (w * h)),
  )
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)) }
}
