import type { Vector2 } from 'three/webgpu'

export const windSpeed = 12 // equator, m/s relative to the ground

export function wind(seconds: number, radius: number, out: Vector2) {
  // Pull back the sampling frame. Positive time moves features east.
  const a = ((seconds * windSpeed) / radius) % (2 * Math.PI)
  return out.set(Math.cos(a), -Math.sin(a))
}
