// One Earth-fixed chart for the whole approach corridor. The ordinary
// powered return reaches about (+36, -26) km in the original ENU frame.
// Subtract once in doubles, before the camera-relative fragment offset.
export function locate(p) {
  p.set(p.x - 36000, p.y + 26000)
  const t = Math.max(0, Math.min(1, (p.length() - 90000) / 45000))
  return 1 - t * t * (3 - 2 * t)
}
