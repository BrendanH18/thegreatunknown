import type { Dispatch, Session } from './runtime'
import type { Stats } from './world'

/** Borrowed snapshot. Read scalar fields immediately, never retain the record. */
export interface FrameSample extends Stats {
  frame: number
  timestampMs: number
  simulationMs: number
  submissionMs: number
  synchronousMs: number
  width: number
  height: number
  backend: 'webgpu' | 'webgl2'
  terrainCrossing: boolean
  gpuFrame: number
  gpuMs: number
  gpuDisjoint: boolean
  heapBytes: number
  routeComplete: boolean
  valid: boolean
}

export type Scenario = 'high' | 'low' | 'terrain' | 'heap' | 'native'

/** Only bound to an opt-in, new, memory-only Sandbox flight. */
export interface DeviceAdapter {
  readonly sha: string
  readonly scenarioVersion: number
  /** Navigation start to first controllable frame, before loading diagnostics. */
  readonly startupMs: number
  readonly startupBytes: number
  readonly cold: boolean
  readonly dispatch: Dispatch
  read(): Session
  metrics(): FrameSample
  onFrame(callback: (stats: FrameSample) => void): () => void
  /** Reset the isolated flight for a reviewed, deterministic input replay. */
  begin(scenario: Scenario): Promise<void>
  end(): void
}

export interface DeviceTest {
  dispose(): void
}

export type MountDeviceTest = (root: HTMLElement, adapter: DeviceAdapter) => DeviceTest
