import {
  ACESFilmicToneMapping,
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  type Node,
  type Object3D,
} from 'three/webgpu'
import type { Instrument, Legend, ObservationContext, View } from './contracts'

export function plate(color: Node<'vec3'>) {
  const material = new MeshBasicNodeMaterial()
  material.colorNode = color
  const root = new Mesh(new PlaneGeometry(5, 5), material)
  return {
    root,
    dispose() {
      root.geometry.dispose()
      material.dispose()
    },
  }
}

interface Model {
  root: Object3D
  update(view: Readonly<View>, diameter: number): void
  dispose(): void
}

// One unit is a radius in the model plane. Offset the optical centre
// towards the space above the deck without distorting the image.
export function instrument(
  { renderer, signal, check }: ObservationContext,
  legend: Legend,
  model: Model,
  fill: number,
): Instrument {
  const scene = new Scene()
  scene.background = new Color(0)
  scene.add(model.root)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 20)
  camera.position.z = 8
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    signal.removeEventListener('abort', dispose)
    scene.clear()
    model.dispose()
  }
  signal.addEventListener('abort', dispose, { once: true })
  return {
    ...legend,
    moving: true,
    draw(view) {
      if (disposed) throw Error('Retired instrument')
      check()
      const { width, height } = renderer.domElement
      const portrait = width < height
      const diameter = Math.min(width * 0.92, height * (portrait ? 0.52 : 0.68)) * fill * view.zoom
      // Keep a subject near the centre even at the corner of a 4× pan.
      const reach = 0.94 / Math.max(1, Math.hypot(view.x, view.y))
      const x = view.x * reach
      const y = view.y * reach - ((portrait ? 0.24 : 0.15) * height) / diameter
      camera.left = x - width / diameter
      camera.right = x + width / diameter
      camera.top = y + height / diameter
      camera.bottom = y - height / diameter
      camera.updateProjectionMatrix()
      model.update(view, diameter)
      const mapping = renderer.toneMapping
      const exposure = renderer.toneMappingExposure
      try {
        renderer.toneMapping = ACESFilmicToneMapping
        renderer.toneMappingExposure = 1
        renderer.render(scene, camera)
      } finally {
        renderer.toneMapping = mapping
        renderer.toneMappingExposure = exposure
      }
    },
    dispose,
  }
}
