import {
  DepthTexture,
  HalfFloatType,
  Matrix4,
  NearestFilter,
  RenderPipeline,
  RenderTarget,
  WebGLCoordinateSystem,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import { texture, vec4 } from 'three/tsl'
import type { Settings } from '../core/contracts'
import { limits } from '../core/runtime/residency'
import { smoothEdges } from '../../shaders/render/edges'
import { motionUniforms, resolveMotion } from '../../shaders/render/temporal'

type Options = Pick<Settings, 'preset' | 'reducedMotion'>

export function temporalPlan(w: number, h: number, { preset, reducedMotion }: Options) {
  const pixels = w * h
  const limit = limits[preset].target
  const base = 16 * pixels + 512 * 512 * 8
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    Math.min(w, h) < 1 ||
    Math.max(w, h) > 4096 ||
    base > limit
  )
    throw new RangeError('Fit the viewport before allocating temporal storage')
  const temporal =
    !reducedMotion && (preset === 'high' || preset === 'ultra') && base + 16 * pixels <= limit
  return { temporal, bytes: base + (temporal ? 16 * pixels : 0), limit }
}

// Rotated, centred 8-rook sequence. Offsets are in physical pixels.
const phases = [
  [-7, 1],
  [1, -7],
  [7, -1],
  [-1, 7],
  [-5, -5],
  [5, 5],
  [-3, 3],
  [3, -3],
] as const

export function reproject(out: Matrix4, previousClip: Matrix4, modelView: Matrix4) {
  return out.copy(modelView).invert().premultiply(previousClip)
}

export function attachment(gpu: WebGPURenderer, w: number, h: number, withDepth: boolean) {
  const target = new RenderTarget(w, h, { type: HalfFloatType, depthBuffer: withDepth })
  if (withDepth) target.depthTexture = new DepthTexture(w, h)
  else target.texture.minFilter = target.texture.magFilter = NearestFilter
  if (gpu.coordinateSystem === WebGLCoordinateSystem) {
    // As in C802, release the GL framebuffer before r187 drops its cache.
    const backend = gpu.backend as typeof gpu.backend & {
      textureUtils: { deallocateRenderBuffers(t: RenderTarget): void }
    }
    target.addEventListener('dispose', () => backend.textureUtils.deallocateRenderBuffers(target))
  }
  return target
}

// Owns one size and quality level. Dispose BEFORE resizing, downgrading or
// replacing the device. The owner increments epoch on cuts, rebases, skipped
// time or a change of illumination/content. A centred perspective camera,
// logarithmic depth and a rigid foreground in camera-relative space only.
export function createTemporal(gpu: WebGPURenderer, w: number, h: number, options: Options) {
  const plan = temporalPlan(w, h, options)
  const scene = attachment(gpu, w, h, true)
  const edge = new RenderPipeline(gpu, smoothEdges(scene.texture))
  const motion = motionUniforms(w, h)
  const history = plan.temporal ? [attachment(gpu, w, h, false), attachment(gpu, w, h, false)] : []
  const passes = history.map((target, i) => {
    const resolve = new RenderPipeline(
      gpu,
      resolveMotion(scene.texture, scene.depthTexture!, history[1 - i]!.texture, motion),
    )
    resolve.outputColorTransform = false
    const present = new RenderPipeline(gpu, vec4(texture(target.texture).rgb, 1))
    return { target, resolve, present }
  })
  const last = new Matrix4(),
    view = new Matrix4(),
    projection = new Matrix4()
  let previousBody: Object3D | undefined,
    previousEpoch = 0
  const lastCamera = new Matrix4(),
    lastView = new Matrix4()
  let frames = 0,
    resets = 0,
    disposed = false,
    initialized = false,
    steady = 0
  return {
    stats: () => ({ ...plan, frames, resets, disposed, retained: disposed ? 0 : plan.bytes }),
    draw(
      sky: Scene,
      foreground: Scene,
      camera: PerspectiveCamera,
      body: Object3D,
      epoch: number,
      held = false,
    ) {
      if (disposed) throw new Error('Temporal targets retired')
      if (
        !Number.isSafeInteger(epoch) ||
        camera.view?.enabled ||
        camera.filmOffset !== 0 ||
        camera.near <= 0 ||
        !Number.isFinite(camera.far)
      )
        throw new RangeError('Expected centred perspective and a valid epoch')
      // Three also updates this on first render. Do it before saving
      // the projection so restoration uses the active backend's clip Z.
      if (camera.coordinateSystem !== gpu.coordinateSystem) {
        camera.coordinateSystem = gpu.coordinateSystem
        camera.updateProjectionMatrix()
      }
      camera.updateMatrixWorld()
      body.updateWorldMatrix(true, false)
      view.multiplyMatrices(camera.matrixWorldInverse, body.matrixWorld)
      if (
        previousBody !== body ||
        previousEpoch !== epoch ||
        !projection.equals(camera.projectionMatrix)
      ) {
        frames = 0
        resets++
      }
      previousBody = body
      previousEpoch = epoch
      projection.copy(camera.projectionMatrix)
      const auto = gpu.autoClear
      const pass = passes[frames % 2]
      const matrix = camera.projectionMatrix
      try {
        gpu.autoClear = true
        // Only an explicit presentation hold guarantees unchanged lights,
        // sky and instruments. Stop cycling phases after one stable set.
        if (
          pass &&
          held &&
          frames &&
          lastCamera.equals(camera.matrixWorld) &&
          lastView.equals(view)
        ) {
          if (steady >= phases.length) {
            passes[(frames - 1) % 2]!.present.render()
            return
          }
          steady++
        } else steady = 0
        lastCamera.copy(camera.matrixWorld)
        lastView.copy(view)
        if (pass && !initialized) {
          gpu.setRenderTarget(history[1]!)
          gpu.clear()
          initialized = true
        }
        gpu.setRenderTarget(scene)
        gpu.render(sky, camera)
        gpu.autoClear = false
        if (pass && frames) {
          const [dx, dy] = phases[(frames - 1) % phases.length]!
          matrix.elements[8] += dx / (8 * w)
          matrix.elements[9] -= dy / (8 * h)
          camera.projectionMatrixInverse.copy(matrix).invert()
        }
        gpu.render(foreground, camera)
        gpu.autoClear = true
        if (pass) {
          motion.ray.value.set(1 / projection.elements[0], -1 / projection.elements[5])
          motion.near.value = camera.near
          motion.logRange.value = Math.log2(camera.far / camera.near)
          motion.feedback.value = Math.min(0.84, frames / (frames + 1))
          reproject(motion.previous.value, last, view)
          last.multiplyMatrices(projection, view)
          gpu.setRenderTarget(pass.target)
          pass.resolve.render()
        }
        gpu.setRenderTarget(null)
        if (pass && frames) pass.present.render()
        else edge.render()
        frames++
      } catch (error) {
        previousBody = undefined
        throw error
      } finally {
        matrix.copy(projection)
        camera.projectionMatrixInverse.copy(matrix).invert()
        gpu.autoClear = auto
        gpu.setRenderTarget(null)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const pass of passes) {
        pass.resolve.dispose()
        pass.present.dispose()
        pass.target.dispose()
      }
      edge.dispose()
      scene.dispose()
    },
  }
}
