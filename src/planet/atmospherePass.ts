import {
  HalfFloatType,
  RGBAFormat,
  NoColorSpace,
  LinearSRGBColorSpace,
  type Scene,
  type RenderTarget,
  type WebGPURenderer,
} from 'three/webgpu'
import { createSunset, type SunsetOptions } from './sunset'
import { profile } from './scattering/tables'
import { transmitSky } from './scattering/skyThrough'
import type { TerrainSample } from './ground/view'

type Renderer = Pick<
  WebGPURenderer,
  | 'getRenderTarget'
  | 'setRenderTarget'
  | 'logarithmicDepthBuffer'
  | 'reversedDepthBuffer'
  | 'autoClear'
  | 'autoClearColor'
  | 'autoClearDepth'
  | 'render'
>
type Args = Parameters<typeof createSunset>

// The caller owns a dedicated, full-resolution, linear sky target and
// every input loan. Retire on resize, replacement or loss. W2 must stage
// C1702 with primary 'sun' and no local lights or overlays in farScene.
export function createAtmospherePass(
  body: Args[0],
  width: Args[1],
  input: Args[2],
  lifetime: AbortSignal,
  sky: RenderTarget,
  options?: SunsetOptions,
) {
  const { width: w, height: h, texture } = sky
  if (
    !(w > 0 && h > 0 && Number.isInteger(w) && Number.isInteger(h)) ||
    sky.depthBuffer ||
    sky.samples ||
    sky.textures.length !== 1 ||
    texture.type !== HalfFloatType ||
    texture.format !== RGBAFormat ||
    texture.generateMipmaps ||
    (texture.colorSpace !== NoColorSpace && texture.colorSpace !== LinearSRGBColorSpace)
  )
    throw RangeError('Expected a depthless linear RGBA16F sky')
  const adapter = createSunset(
    body,
    width,
    input,
    lifetime,
    (u, maps) => {
      if (u.composite) u.composite(texture)
      else transmitSky(profile(body), u, maps, texture)
    },
    options,
  )
  let draws = 0
  let owner: Renderer | undefined
  function dispose() {
    sky.removeEventListener('dispose', dispose)
    lifetime.removeEventListener('abort', dispose)
    owner = undefined
    adapter.dispose()
  }
  sky.addEventListener('dispose', dispose)
  lifetime.addEventListener('abort', dispose, { once: true })
  if (lifetime.aborted) dispose()
  const ready = adapter.ready.catch((err: unknown) => {
    dispose()
    throw err
  })

  // Draw before the shared opaque pass. The primary scene uses the same
  // camera, a cleared log depth buffer and only one exposure at presentation.
  function prepare(renderer: Renderer, farScene: Scene, frame: TerrainSample) {
    const view = adapter.current()
    if (!view) throw Error('Atmosphere unavailable')
    view.root.visible = false
    const camera = frame.camera
    if (
      renderer.getRenderTarget() !== null ||
      (owner && owner !== renderer) ||
      renderer.reversedDepthBuffer ||
      !renderer.autoClearDepth ||
      !renderer.logarithmicDepthBuffer ||
      !renderer.autoClear ||
      !renderer.autoClearColor ||
      frame.pixelHeight !== h ||
      Math.abs(camera.aspect - w / h) > 1e-8 ||
      sky.texture !== texture ||
      sky.scissorTest ||
      sky.viewport.x !== 0 ||
      sky.viewport.y !== 0 ||
      sky.viewport.z !== w ||
      sky.viewport.w !== h
    )
      throw RangeError('Invalid atmosphere viewport')
    owner = renderer
    view.update(frame)
    view.root.visible = false
    try {
      renderer.setRenderTarget(sky)
      renderer.render(farScene, camera)
    } finally {
      renderer.setRenderTarget(null)
    }
    if (view !== adapter.current()) throw Error('Retired during sky draw')
    view.root.visible = true
    draws++
  }
  return {
    ready,
    prepare,
    dispose,
    get root() {
      return adapter.current()?.root
    },
    clearAir(clear: boolean) {
      adapter.current()?.clearAir(clear)
    },
    stats: () => ({ draws, targetBytes: w * h * 8, view: adapter.current()?.stats() }),
  }
}
