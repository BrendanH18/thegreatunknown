export interface Reading {
  elapsedMs: number
  usedSize: number
}

// One independent main-isolate observation per elapsed second. An
// interrupted series cannot be repaired by duplicating or interpolating.
export function trend(samples: Reading[]) {
  if (
    samples.length !== 600 ||
    samples.some(
      ({ elapsedMs, usedSize }, i) =>
        Math.floor(elapsedMs / 1000) !== i || !Number.isSafeInteger(usedSize) || usedSize <= 0,
    )
  )
    throw Error('Incomplete ten-minute JS heap series')
  const minima = Array.from({ length: 10 }, (_, i) =>
    Math.min(...samples.slice(i * 60, (i + 1) * 60).map((s) => s.usedSize)),
  )
  const baseline = (minima[0]! + minima[1]!) / 2
  const end = (minima[8]! + minima[9]!) / 2
  const slope = minima.reduce((sum, y, i) => sum + (i - 4.5) * y, 0) / 82.5
  return {
    minima,
    baseline,
    end,
    slope,
    variedMinima: minima.some((bytes) => bytes !== minima[0]),
    withinLimits: end <= 1.02 * baseline && slope <= 0.002 * baseline,
  }
}
