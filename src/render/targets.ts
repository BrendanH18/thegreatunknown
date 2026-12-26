import {
  HalfFloatType,
  type PerspectiveCamera,
  RenderPipeline,
  RenderTarget,
  type Scene,
  UnsignedInt101111Type,
  WebGPUCoordinateSystem,
  type WebGPURenderer,
} from 'three/webgpu'
import { texture } from 'three/tsl'
import { smoothEdges } from '../../shaders/render/edges'

export function limits(gpu: WebGPURenderer) {
  if (gpu.coordinateSystem === WebGPUCoordinateSystem) {
    const backend = gpu.backend as typeof gpu.backend & {
      device?: GPUDevice
      compatibilityMode?: boolean
    }
    const maxTextureSize = backend.device?.limits?.maxTextureDimension2D ?? 0
    return {
      maxTextureSize,
      maxTargetSize: maxTextureSize,
      halfFloat: true,
      // Three r187 WebGPUUtils maps sample counts below four to one.
      msaa: backend.compatibilityMode ? 0 : 4,
      packedMSAA:
        !backend.compatibilityMode && backend.device?.features?.has('rg11b10ufloat-renderable')
          ? 4
          : 0,
    }
  }
  const gl = gpu.getContext() as WebGL2RenderingContext
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0
  const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null
  const bounds = [
    maxTextureSize,
    Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || maxTextureSize,
    viewport?.[0] ?? maxTextureSize,
    viewport?.[1] ?? maxTextureSize,
  ].filter((value) => value > 0)
  const maxTargetSize = bounds.length ? Math.min(...bounds) : 0
  const colourFloat = !!gl.getExtension('EXT_color_buffer_float')
  const halfFloat = colourFloat || !!gl.getExtension('EXT_color_buffer_half_float')
  function mask(format: number) {
    const counts = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      format,
      gl.SAMPLES,
    ) as Int32Array | null
    return (counts?.includes(4) ? 4 : 0) | (counts?.includes(2) ? 2 : 0)
  }
  const depth = halfFloat ? mask(gl.DEPTH_COMPONENT24) : 0
  return {
    maxTextureSize,
    maxTargetSize,
    halfFloat,
    msaa: depth && mask(gl.RGBA16F) & depth,
    packedMSAA: colourFloat && depth ? mask(gl.R11F_G11F_B10F) & depth : 0,
  }
}

// Explicit linear HDR scene and depth. RenderPipeline fuses ACES and sRGB
// into the single-sample, depthless canvas, with no scratch target. Edge
// smoothing joins that pass only when the scene isn't multisampled.
export function createTargets(gpu: WebGPURenderer) {
  // One complete pass per scene. Presentation reads the resolved colour
  // only. Allow the device to discard the per-sample attachments after
  // resolve instead of writing them back for a later pass.
  const sceneTarget = new RenderTarget(1, 1, {
    type: HalfFloatType,
    resolveDepthBuffer: false,
    storeMultisampledColorBuffer: false,
    storeMultisampledDepthBuffer: false,
  })
  const output = new RenderPipeline(gpu, smoothEdges(sceneTarget.texture))
  const resolved = new RenderPipeline(gpu, texture(sceneTarget.texture))
  return {
    configure(samples: number, packed = false) {
      const type = packed ? UnsignedInt101111Type : HalfFloatType
      const colour = sceneTarget.texture
      if (sceneTarget.samples === samples && colour.type === type) return
      sceneTarget.dispose()
      sceneTarget.samples = samples
      // Keep the shader output RGBA. Blending needs source alpha even
      // though the resolved scene is opaque. The storage type also keys
      // Three's attachment cache. r187 accepts the native WebGPU name
      // for internalFormat but the TS declaration lists GL names only.
      colour.type = type
      const format =
        gpu.coordinateSystem === WebGPUCoordinateSystem ? 'rg11b10ufloat' : 'R11F_G11F_B10F'
      colour.internalFormat = packed ? (format as typeof colour.internalFormat) : null
    },
    resize(w: number, h: number) {
      // setSize dispatches dispose synchronously. Retire the old attachments
      // before resizing the canvas or submitting a replacement.
      sceneTarget.setSize(w, h)
    },
    render(scene: Scene, camera: PerspectiveCamera, warmCockpit = false) {
      // The hidden cockpit must exercise the real programs, geometry,
      // upload allowance and target before chase takes over. Only the
      // chase can be presented, so rasterize a small tile for this pass.
      if (warmCockpit) {
        const { width, height } = sceneTarget
        sceneTarget.scissor.set(0, 0, Math.min(8, width), Math.min(8, height))
        sceneTarget.scissorTest = true
      }
      try {
        gpu.setRenderTarget(sceneTarget)
        gpu.render(scene, camera)
      } finally {
        if (warmCockpit) {
          sceneTarget.scissorTest = false
          sceneTarget.scissor.set(0, 0, sceneTarget.width, sceneTarget.height)
        }
        gpu.setRenderTarget(null)
      }
      if (sceneTarget.samples) resolved.render()
      else output.render()
    },
    dispose() {
      output.dispose()
      resolved.dispose()
      sceneTarget.dispose()
    },
  }
}
