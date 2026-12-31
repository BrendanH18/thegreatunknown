import type { Burn } from './contracts'

export const burnKeys = ['time', 'prograde', 'normal', 'radial'] as const
export const missedBurn = 'Burn time passed · replan'

/** Seconds. No forecast looks further ahead, however long the orbit is. */
export const forecastRange = 730 * 86400

/** Kept out of a plan for correcting the aim, as the autopilot does. Without
 * it the engine cannot finish the burn. Small tanks keep a share instead. */
export const steeringReserve = (deltaV: number) => Math.min(25, deltaV / 4)
/** Earlier burns may have spent most of it by the time the next one starts. */
export const armingReserve = (deltaV: number) => Math.min(5, deltaV / 4)
export const keepsReserve = (reserve: number) =>
  ` · keeps ${Number(reserve.toFixed(1))} m/s for steering`

/** The pilot's plan after an edit of the burns on the chart. While the flight
 * computer flies a burn of its own, that one stands in for the pilot's next
 * one, which returns unless the pilot changed the one shown. */
export function pilotPlan(
  nodes: readonly Burn[],
  shown: readonly Burn[],
  /** The pilot's plan behind the computer's burn, or null when it flies none. */
  own: readonly Burn[] | null,
  now: number,
): readonly Burn[] {
  const [theirs] = shown
  if (!own || !theirs) return nodes
  const next = own.slice(0, 1).filter(({ time }) => time > now)
  return nodes.flatMap((node) => (burnKeys.every((key) => node[key] === theirs[key]) ? next : node))
}
