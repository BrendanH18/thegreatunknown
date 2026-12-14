import { altitudes, au, radius } from '../../src/render/precision/route'

export function excursion(focal: number) {
  const stops = new Set([...altitudes, 384_400_000])
  for (let h = 10; h < au; h *= 1.11) stops.add(h)
  // Resolve both sides of first km, parent changes and angular thresholds.
  for (const h of [1005, 5000, 3e8])
    for (const delta of [-2, -1, -0.01, 0, 0.01, 1, 2]) stops.add(h + delta)
  for (let i = 16; i <= 84; i++) stops.add(radius * (Math.hypot(1, (8 * focal) / i) - 1))
  const out = [...stops].sort((a, b) => a - b)
  return out.concat(out.slice(0, -1).reverse())
}

export function inspect(image: ImageData, fov: number, x: number, y: number, h?: number) {
  const { width, height, data } = image
  const f = height / (2 * Math.tan((fov * Math.PI) / 360))
  // Pixel centres, camera looks down -Z. No scene matrices, frame helpers or GPU reads of transforms.
  function box(u: number, v: number, depth: number, size: number, green = false) {
    const cx = width / 2 + (f * u) / depth
    const cy = height / 2 - (f * v) / depth
    const span = (f * size) / depth
    const reach = span / 2 + 5
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    let holes = 0,
      blue = 0
    for (let j = Math.floor(cy - reach); j <= cy + reach; j++) {
      for (let i = Math.floor(cx - reach); i <= cx + reach; i++) {
        const k = 4 * (j * width + i)
        const r = data[k]!,
          g = data[k + 1]!,
          b = data[k + 2]!
        const face = green ? g > 190 && g > 1.5 * r && g > 1.5 * b : r > 210 && g < 190 && b < 95
        if (face) {
          left = Math.min(left, i)
          right = Math.max(right, i)
          top = Math.min(top, j)
          bottom = Math.max(bottom, j)
        } else if (Math.max(Math.abs(i + 0.5 - cx), Math.abs(j + 0.5 - cy)) < span / 2 - 2) {
          holes++
          if (b > 180 && r < 100) blue++
        }
      }
    }
    const dx = (left + right + 1) / 2 - cx,
      dy = (top + bottom + 1) / 2 - cy
    return {
      dx,
      dy,
      error: Math.hypot(dx, dy),
      sizeError: Math.max(Math.abs(right - left + 1 - span), Math.abs(bottom - top + 1 - span)),
      holes,
      blue,
    }
  }
  const plate = box(x, y, 4, 0.5)
  if (h === undefined) return { plate }
  const distance = radius + h
  const z = Math.sqrt(distance * distance - (h / 10) ** 2)
  const px = (f * radius) / Math.sqrt(h * (h + 2 * radius))
  const cx = width / 2 - (f * h) / (10 * z)
  const cy = height / 2
  // Lit surface around the projected centre. Below 2 px include the unresolved aid.
  let gaps = 0,
    pixels = 0,
    left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  let red = 0,
    green = 0,
    blue = 0
  const reach = Math.min(32, Math.ceil(px) + 5)
  for (let j = cy - reach; j < cy + reach; j++) {
    for (let i = Math.floor(cx) - reach; i <= cx + reach; i++) {
      const k = 4 * (j * width + i)
      const r = data[k]!,
        g = data[k + 1]!,
        b = data[k + 2]!
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy)
      if (d < 1.2) {
        red += r
        green += g
        blue += b
        pixels++
      }
      if (b > 20) {
        left = Math.min(left, i)
        right = Math.max(right, i)
        top = Math.min(top, j)
        bottom = Math.max(bottom, j)
      } else if (d < Math.min(30, px * 0.7)) gaps++
    }
  }
  const globe =
    px <= 24
      ? {
          dx: (left + right + 1) / 2 - cx,
          dy: (top + bottom + 1) / 2 - cy,
          error: Math.hypot((left + right + 1) / 2 - cx, (top + bottom + 1) / 2 - cy),
          span: right - left + 1,
        }
      : null
  const a = [10, 1000, 5000, 400000].find((range) => Math.abs(h - range) < range * 0.15)
  const marker = a ? box(0.22 * a - h / 10, 0.15 * a, z - radius - 0.01 * a, 0.04 * a, true) : null
  return { plate, marker, px, cx, gaps, globe, rgb: [red / pixels, green / pixels, blue / pixels] }
}
