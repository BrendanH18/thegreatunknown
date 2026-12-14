import type {
  BurnTrial,
  CreateBurnGuidance,
  CreateForecast,
  FrameSample,
  PredictionRequest,
  SkyFeed,
  Trajectory,
} from '../../src/core/contracts'
import type { createForecast } from '../../src/physics'
import type { createBurnGuidance } from '../../src/ship'

type Assert<T extends true> = T
type Missing<T, K extends keyof T> = Omit<T, K> extends T ? false : true
type WritableArray<T> = T extends unknown[] ? true : false

export type PlanningChecks = [
  Assert<typeof createForecast extends CreateForecast ? true : false>,
  Assert<typeof createBurnGuidance extends CreateBurnGuidance ? true : false>,
  Assert<Missing<FrameSample, 'tickIndex'>>,
  Assert<Missing<FrameSample, 'droppedSeconds'>>,
  Assert<Missing<BurnTrial, 'seconds'>>,
  Assert<null extends ReturnType<PredictionRequest['step']> ? true : false>,
  Assert<Trajectory extends ReturnType<PredictionRequest['step']> ? true : false>,
  Assert<WritableArray<ReturnType<SkyFeed['sample']>> extends false ? true : false>,
]
