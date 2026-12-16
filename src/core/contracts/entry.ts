import type { AirReading, Subsystem } from './world'

export interface ShieldState {
  readonly temperatureK: number
  readonly shieldKg: number
  readonly integrity: number
}

export interface ShieldReading extends ShieldState {
  readonly heat: number
  readonly convectiveWm2: number
  readonly radiativeWm2: number
  readonly shieldKgS: number
  readonly damage: number
  readonly proxy: boolean
  readonly shieldWarning: '' | 'ablating' | 'low' | 'depleted'
  readonly hullWarning: '' | 'hot' | 'damaging' | 'destroyed'
}

export interface Shield extends Subsystem {
  /** Borrowed until commit. Held separately from pilot fuel and delta-v. */
  read(): ShieldReading
  /** Replaces any pending result. Never mutates the committed state. */
  trial(air: Readonly<AirReading>, seconds: number, level: number): ShieldReading
  commit(): void
  cancel(): void
}

export type CreateShield = (initial?: ShieldState) => Shield
