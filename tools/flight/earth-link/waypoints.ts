import type { prepareHeld, ReturnSample } from '../return-guidance'

export type AirborneGate = ReturnType<Awaited<ReturnType<typeof prepareHeld>>>
export type Crossing = 'brake' | 'approach'

/** An optional pilot aid. It can hold a decision, never authorize power. */
export interface Waypoints {
  /** No progress at a held crossing. Advance the original session only. */
  step(limit: number, milliseconds: number): number
  /** Identity is stable until movement, interruption or a phase change. */
  sample(): ReturnSample
  /** At a crossing only the matching decision or abort can be requested. */
  waiting(): Crossing | null
  send(action: string, shown: ReturnSample): boolean
  /** Hide cancels presses. Becoming visible never starts a burn. */
  setHidden(hidden: boolean): void
  /** The root still owns the original gate and disposes it separately. */
  dispose(): void
}

export type GuideReturn = (source: AirborneGate) => Waypoints
