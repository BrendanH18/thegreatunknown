import type { Burn } from './contracts'

export const burnKeys = ['time', 'prograde', 'normal', 'radial'] as const
export const missedBurn = 'Burn time passed · replan'

/** The first burn of Moon course. Its later burns need this exact time. */
export const lunarDeparture: Burn = { time: 21_079_830, prograde: 3128, normal: 0, radial: 0 }

/** Seconds. No forecast looks further ahead, however long the orbit is. */
export const forecastRange = 730 * 86400

/** Turning the ship for a burn takes up to 4 kg, about 3 m/s with a nearly
 * empty tank, and comes first. Without this much left the engine never lights. */
export const armingReserve = 5
/** Kept out of a plan for turning and correcting the aim, as the autopilot
 * does. Small tanks keep a share instead, but always enough for one turn. */
export const steeringReserve = (deltaV: number) => Math.max(armingReserve, Math.min(25, deltaV / 4))
export const keepsReserve = (reserve: number) =>
  ` · keeps ${Number(reserve.toFixed(1))} m/s for steering`

export const planCost = (nodes: readonly Burn[]) =>
  nodes.reduce((sum, n) => sum + Math.hypot(n.prograde, n.normal, n.radial), 0)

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
