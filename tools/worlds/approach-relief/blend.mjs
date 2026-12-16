// C2205 remains authoritative for every vertex and the actual depth.
// Only linear radiance has a transition, driven by eye altitude in metres.
export function weight(h) {
  const x = Math.max(0, Math.min(1, (5000 - h) / 2000))
  return x * x * (3 - 2 * x)
}
