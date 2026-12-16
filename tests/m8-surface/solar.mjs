// Isolate the transmitted beam with black diffuse and emission tables.
// Keep the Earth extinction profile and slow-tier solid angle per pixel.
import {
  DataTexture,
  DataUtils,
  DepthTexture,
  HalfFloatType,
  Mesh,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  RenderPipeline,
  RenderTarget,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { sunsetMaterial } from '../../shaders/planet/sunset'
import { profile } from '../../src/planet/scattering/tables'
import { solarSystem } from '../../src/universe/sol'
import { previewOutput } from '../../tools/worlds/surface-sunset/shoulder.mjs'

export async function measure(forceWebGL) {
  const size = 64
  const step = (2 * Math.tan(Math.PI / 18)) / 250
  const p = profile(solarSystem().bodies.find((b) => b.id === 'earth'))
  const renderer = new WebGPURenderer({ forceWebGL, logarithmicDepthBuffer: true, alpha: false })
  await renderer.init()
  renderer.setSize(size, size)
  renderer.toneMappingExposure = 6
  const camera = new PerspectiveCamera(20, 1, 0.02, 1e10)
  const black = new DataTexture(new Uint8Array(16), 2, 2)
  black.needsUpdate = true
  const u = sunsetMaterial(
    p,
    {
      earth: { day: black, lights: black, cloud: black },
      coast: { area: black, bits: black },
      tables: { direct: black, diffuse: black },
    },
    true,
  )
  u.height.value = 36
  u.axis.value.set(0, 0, 1)
  u.forward.value.set(1, 0, 0)
  u.right.value.set(0, (-size * step) / 2, 0)
  u.up.value.set(0, 0, (size * step) / 2)
  u.angular.value = 695700000 / 149597870700
  const mesh = new Mesh(new PlaneGeometry(2, 2), u.material)
  mesh.frustumCulled = false
  const scene = new Scene().add(mesh)
  const hdr = new RenderTarget(size, size, {
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthTexture: new DepthTexture(size, size),
  })
  const display = new RenderPipeline(
    renderer,
    previewOutput(hdr, camera, { map: black, origin: 0.54 }, u),
  )
  display.outputColorTransform = false
  async function draw(preview, elevation) {
    u.sun.value.set(Math.cos(elevation), 0, Math.sin(elevation))
    u.preview.value = preview
    renderer.setRenderTarget(hdr)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    display.render()
    return renderer.readRenderTargetPixelsAsync(hdr, 0, 0, size, size)
  }
  try {
    const original = await draw(0, 0.02)
    const visible = await draw(1, 0.02)
    const hidden = await draw(1, -0.02)
    let area = 0,
      behind = 0,
      rim = 0,
      changed = 0
    for (let i = 0; i < visible.length; i += 4) {
      const cover = 1 - DataUtils.fromHalfFloat(visible[i + 3])
      area += cover
      behind += 1 - DataUtils.fromHalfFloat(hidden[i + 3])
      if (cover > 0 && cover < 1) rim++
      for (let c = 0; c < 3; c++) if (original[i + c] !== visible[i + c]) changed++
      if (DataUtils.fromHalfFloat(original[i + 3]) !== 1) throw Error('Flight alpha changed')
    }
    const expected = Math.PI * (u.angular.value / step) ** 2
    return { gpu: !!renderer.backend.isWebGPUBackend, area, expected, behind, rim, changed }
  } finally {
    display.dispose()
    hdr.dispose()
    mesh.geometry.dispose()
    u.material.dispose()
    black.dispose()
    await renderer.dispose()
  }
}
