import type { World } from '@dimforge/rapier3d-compat'
import type { Object3D, WebGPURenderer } from 'three/webgpu'
import type { WorldFactory } from '../../src/core/contracts'

// Verify the installed declarations against browser libs before W2/W4 import them.
// Node types would otherwise mask missing browser declarations such as Symbol.dispose.
export type BrowserDependencies = [WebGPURenderer, WorldFactory<Object3D>, World]
