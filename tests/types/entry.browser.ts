import type {
  AirReading,
  CreateShield,
  FlightRecord,
  OrbitStepper,
  Propulsion,
  ShieldState,
} from '../../src/core/contracts'

type Assert<T extends true> = T
type Midpoint = NonNullable<Parameters<OrbitStepper['advance']>[7]>
type Heating = Parameters<ReturnType<CreateShield>['trial']>[0]
type Thermal = Pick<FlightRecord, 'temperatureK' | 'shieldKg'>
export type EntryChecks = [
  Assert<AirReading extends Midpoint ? true : false>,
  Assert<Midpoint extends Heating ? true : false>,
  Assert<ShieldState extends Thermal ? true : false>,
  Assert<NonNullable<Propulsion['massAt']> extends (t: number) => number ? true : false>,
]
