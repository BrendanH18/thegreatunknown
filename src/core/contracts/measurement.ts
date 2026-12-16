import type { Action, Session } from './runtime'
import type { Stats } from './world'

/** Borrowed snapshot. Read scalar fields immediately, never retain the record. */
export interface FrameSample extends Stats {
  readonly frame: number
  /** Completed fixed wall ticks in this pass, zero at the baseline callback. */
  readonly tickIndex: number
  /** Cumulative wall seconds discarded by the loop since this pass began. */
  readonly droppedSeconds: number
  readonly timestampMs: number
  readonly simulationMs: number
  readonly submissionMs: number
  readonly synchronousMs: number
  readonly width: number
  readonly height: number
  readonly backend: 'webgpu' | 'webgl2'
  readonly terrainCrossing: boolean
  readonly terrainLevel: number
  readonly terrainMaxLevel: number
  readonly terrainDirection: -1 | 0 | 1
  readonly phase: 'idle' | 'warmup' | 'measure' | 'drain'
  readonly loopIndex: number
  readonly gpuFrame: number
  readonly gpuMs: number
  readonly gpuDisjoint: boolean
  readonly heapBytes: number
  readonly routeComplete: boolean
  readonly valid: boolean
}

export type Scenario = 'high' | 'low' | 'terrain' | 'heap' | 'native'

/** Operations that require a real voyage, stored records or a destination. */
export type VoyageCommand =
  | 'new'
  | 'save'
  | 'load'
  | 'jump'
  | 'resumeVoyage'
  | 'backupVoyage'
  | 'prepareRecovery'
  | 'recoverVoyage'
  | 'listPreserved'
  | 'exportPreserved'

export type DeviceAction = Action & {
  type: Exclude<Action['type'], VoyageCommand>
}

/** Only bound to an opt-in, new, memory-only Sandbox flight. */
export interface DeviceAdapter {
  readonly sha: string
  readonly scenarioVersion: number
  /** Navigation start to first controllable frame, before loading diagnostics. */
  readonly startupMs: number
  readonly startupBytes: number
  readonly cold: boolean
  readonly dispatch: (action: DeviceAction) => void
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

export type MountDeviceTest<Root> = (root: Root, adapter: DeviceAdapter) => DeviceTest
