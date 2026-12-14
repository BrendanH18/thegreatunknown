// Near the pole a narrow streak may be brighter OR darker than the surrounding
// ground. Compare both flanks in the same channel, rejecting smooth slopes.
export function ground(image: ImageData, h: number, focal: number) {
  const { width, height, data } = image
  const pole = width / 2 - focal / 10
  const reach = Math.ceil(0.09 * focal)
  const strides = [4, 4 * width, 4 * (width + 1), 4 * (width - 1)]
  const sectors = new Set<number>()
  let arc = 0,
    unexpected = 0,
    peak = 0,
    background = 0,
    radiusSum = 0,
    sampled = 0
  for (let y = -reach; y <= reach; y++) {
    for (let x = Math.floor(pole) - reach; x < width / 2 + 32; x++) {
      const u = x + 0.5 - pole,
        v = y + 0.5
      if (Math.hypot(u, v) > reach && Math.max(Math.abs(x + 0.5 - width / 2), Math.abs(v)) > 32)
        continue
      sampled++
      const k = 4 * ((height / 2 + y) * width + x)
      let light = 0,
        dark = 0
      for (const stride of strides) {
        for (let i = k; i < k + 3; i++) {
          const a = data[i]! - data[i - 3 * stride]!,
            b = data[i]! - data[i + 3 * stride]!
          light = Math.max(light, Math.min(a, b))
          dark = Math.max(dark, Math.min(-a, -b))
        }
      }
      const score = Math.max(light, dark)
      peak = Math.max(peak, score)
      // Report all excursions. Separate the known pale arc from other faults
      // by its tangent-plane radius in metres and its measured colour range.
      const radius = (Math.hypot(u, v) * h) / focal
      const annulus = radius >= 0.43 && radius <= 0.74
      if (!annulus) background = Math.max(background, score)
      if (score < 8) continue
      const rgb = data.subarray(k, k + 3)
      if (
        annulus &&
        score <= 34 &&
        Math.min(...rgb) >= 154 &&
        Math.max(...rgb) <= 205 &&
        Math.max(...rgb) - Math.min(...rgb) <= 24
      ) {
        arc++
        radiusSum += radius
        sectors.add(Math.floor((Math.atan2(v, u) * 4) / Math.PI))
      } else unexpected++
    }
  }
  return {
    sampled,
    peak,
    background,
    arc,
    unexpected,
    sectors: sectors.size,
    meanRadius: arc ? radiusSum / arc : null,
  }
}

// Inject independently into copies of the readback. A defect must be caught
// in addition to the real polar feature. Never overwrite a measured frame.
export function groundControls(image: ImageData, focal: number) {
  const { width, height, data } = image
  const copy = new ImageData(width, height)
  const colors = [
    [220, 222, 225],
    [135, 206, 235],
    [127, 127, 127],
  ]
  const trials = []
  // Once on smooth ground and once across the expected 0.6 m radius.
  for (const offset of [10, -Math.round(0.04 * focal)])
    for (const rgb of colors)
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, -1],
      ] as const)
        for (const length of [3, 13, 31])
          for (const thickness of [1, 3]) {
            copy.data.set(data)
            for (let i = 0; i < length; i++)
              for (let j = 0; j < thickness; j++) {
                const across = j - (thickness - 1) / 2
                const x = width / 2 + offset + dx * (i - (length - 1) / 2) + (dx ? 0 : across)
                const y = height / 2 + dy * (i - (length - 1) / 2) + (dx ? across : 0)
                copy.data.set(rgb, 4 * (width * y + x))
              }
            const { unexpected, peak } = ground(copy, 10, focal)
            trials.push({ offset, rgb, dx, dy, length, thickness, unexpected, peak })
          }
  return trials
}
