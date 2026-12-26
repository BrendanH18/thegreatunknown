import { ACESFilmicToneMapping, type Camera, type Scene } from 'three/webgpu'
import type { ObservationContext } from './contracts'

export function drawFilmic(
  renderer: ObservationContext['renderer'],
  scene: Scene,
  camera: Camera,
  exposure = 1,
) {
  const { toneMapping, toneMappingExposure } = renderer
  try {
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = exposure
    renderer.render(scene, camera)
  } finally {
    renderer.toneMapping = toneMapping
    renderer.toneMappingExposure = toneMappingExposure
  }
}
