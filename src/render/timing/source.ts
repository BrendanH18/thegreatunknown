import type { Renderer } from '../../core/contracts'
import type { FrameTimer } from '../frameTimer'

// Keep the backend private to the renderer. No timer resources or work in
// draw() unless the lab explicitly binds one to this particular view.
export interface TimingSource {
  backend: { device?: GPUDevice; gl?: WebGL2RenderingContext; trackTimestamp?: boolean }
  draws(): number
  live(): boolean
  timer?: FrameTimer
}

export const sources = new WeakMap<Renderer, TimingSource>()

export interface Queries {
  readonly capacity: number
  begin(slot: number): boolean
  end(slot: number): void
  /** Nanoseconds, undefined while pending, negative for an unusable result. */
  poll(slot: number): number | undefined
  disjoint?(): boolean
  dispose(): void
}
