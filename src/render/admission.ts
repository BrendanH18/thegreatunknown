import {
  Data3DTexture,
  DirectionalLight,
  FloatType,
  HalfFloatType,
  InstancedMesh,
  InterleavedBufferAttribute,
  type Material,
  Mesh,
  Node,
  type Object3D,
  type PerspectiveCamera,
  RedFormat,
  RenderTarget,
  RGFormat,
  type Scene,
  Texture,
} from 'three/webgpu'
import type { Settings } from '../core/contracts'

type Preset = Settings['preset']
const MiB = 1024 ** 2
// tasks/ops/GPU.md. Keep W1's prototype out of the application bundle.
const budgets = {
  low: [80, 32, 48, 1],
  medium: [128, 48, 80, 2],
  high: [320, 80, 176, 4],
  ultra: [448, 128, 256, 6],
} as const

function levels(w: number, h: number, d = 1) {
  let pixels = 0
  for (;;) {
    pixels += w * h * d
    if (w <= 1 && h <= 1 && d <= 1) return pixels
    w = Math.max(1, w >> 1)
    h = Math.max(1, h >> 1)
    d = Math.max(1, d >> 1)
  }
}

// W5 starts all three requests in its factory. Reserve their complete mip
// chains until the plain material is replaced by the sampled material.
export function earthMaps(compact: boolean) {
  const width = compact ? 4096 : 8192
  return levels(width, width / 2) * 5 + levels(2048, 1024) * 4
}

function texel(map: Texture) {
  const channels = map.format === RedFormat ? 1 : map.format === RGFormat ? 2 : 4
  return channels * (map.type === HalfFloatType ? 2 : map.type === FloatType ? 4 : 1)
}

// One base level per sample, plus a single resolved mip chain. Reserve
// depth resolve even on backends using only a multisampled attachment.
export function targetBytes(target: RenderTarget) {
  const { width, height, depth, samples } = target
  const base = width * height
  const multi = samples > 1 ? samples * base : 0
  let bytes = target.depthBuffer ? (base + multi) * 4 : 0
  for (const color of target.textures)
    bytes += ((color.generateMipmaps ? levels(width, height) : base) + multi) * texel(color)
  return bytes * depth
}

// Scene RGBA16F + depth, canvas RGBA8, and the retained vehicle shadow
// (RGBA8 + depth), even on a downgrade that stops updating the shadow.
const shadowAllowance = 512 * 512 * 8
const canvasStride = 4
const sceneStride = 8 + 4
// Until the first draw we only know the requested dimensions. Even that
// provisional canvas must fit the smallest budget. Never reserve scene
// attachments until the actual presentation preset is known.
export function backingSize(
  width: number,
  height: number,
  requestedScale: number,
  maxTargetSize: number,
  preset?: Preset,
) {
  const longest = Math.max(width, height)
  const available = budgets[preset ?? 'low'][2] * MiB - shadowAllowance
  const stride = canvasStride + (preset ? sceneStride : 0)
  let effectiveScale = requestedScale
  let sizeFallback = 'none'
  function cap(limit: number, reason: string) {
    if (limit >= effectiveScale) return
    effectiveScale = limit
    sizeFallback = reason
  }
  cap(2, 'dpr')
  if (maxTargetSize) cap(maxTargetSize / longest, 'device')
  cap(4096 / longest, 'output')
  cap(Math.sqrt(available / stride / width / height), 'budget')
  return {
    width: Math.max(1, Math.floor(width * effectiveScale)),
    height: Math.max(1, Math.floor(height * effectiveScale)),
    effectiveScale,
    sizeFallback,
  }
}

// Supported counts form a mask. A request for two samples can round up
// to four in GL, so only request exact counts shared by both formats.
export function targetSamples(preset: Preset, w: number, h: number, msaa: number) {
  const available = budgets[preset][2] * MiB - shadowAllowance
  const single = w * h * (canvasStride + sceneStride)
  if (single > available)
    throw new RangeError(`${preset} render target budget exceeded at ${w}×${h}`)
  const allowance = available - single
  if (msaa & 4 && w * h * sceneStride * 4 <= allowance) return 4
  if (msaa & 2 && w * h * sceneStride * 2 <= allowance) return 2
  return 0
}

// Inspect each immutable TSL graph once. A graph can reference the same
// node many times (particularly through cloud and dust samples).
function sampled(material: Material) {
  const seen = new Set<Node>()
  const maps = new Set<Texture>()
  function visit(value: unknown) {
    if (value instanceof Texture) maps.add(value)
    if (!(value instanceof Node) || seen.has(value)) return
    seen.add(value)
    if ('value' in value && value.value instanceof Texture) maps.add(value.value)
    for (const child of value.getChildren()) visit(child)
  }
  for (const value of Object.values(material)) visit(value)
  return [...maps]
}

export function createAdmission(scene: Scene, camera: PerspectiveCamera) {
  const pending = new WeakMap<Object3D, number>()
  const materials = new WeakMap<Material, Texture[]>()
  const stamps = new WeakMap<object, { scan: number; submitted: number; uploaded: number }>()
  let scan = 0
  let commit = false
  let geometry = 0,
    texture = 0,
    decoded = 0,
    upload = 0
  let allocations = 0
  let hdr = 0,
    output = 0,
    lifetimeTarget = 0,
    shadow = 0
  let preset: Preset = 'high'
  let width = 0,
    height = 0
  let peakGeometry = 0,
    peakTexture = 0,
    peakTarget = 0,
    peak = 0,
    lifetime = 0
  let startup = true,
    startupUpload = 0,
    peakUpload = 0,
    misses = 0,
    denied = 0
  let reserved = 0,
    overlap = 0,
    peakOverlap = 0
  let lastDenialReason = 'none'

  function charge(resource: { version: number }, bytes: number, visible: boolean) {
    let stamp = stamps.get(resource)
    if (!stamp) {
      stamp = { scan: -1, submitted: -1, uploaded: -1 }
      stamps.set(resource, stamp)
    }
    if (visible && stamp.submitted !== scan && stamp.uploaded !== resource.version) {
      stamp.submitted = scan
      upload += bytes
      if (commit) stamp.uploaded = resource.version
    }
    if (stamp.scan === scan) return false
    stamp.scan = scan
    allocations++
    return true
  }

  function inspect(material: Material, visible: boolean) {
    let maps = materials.get(material)
    if (!maps) {
      maps = sampled(material)
      materials.set(material, maps)
    }
    for (const map of maps) {
      const image = map.image as { width: number; height: number; depth?: number } | undefined
      if (!image?.width || !image.height) continue
      const { width: w, height: h, depth: d = 1 } = image
      const base = w * h * d * texel(map)
      if (!charge(map, base, visible)) continue
      decoded += base
      const volume = map instanceof Data3DTexture
      texture += map.generateMipmaps
        ? levels(w, h, volume ? d : 1) * (volume ? 1 : d) * texel(map)
        : base
    }
  }

  function visit(node: Object3D, visible: boolean) {
    reserved += pending.get(node) ?? 0
    visible &&= node.visible
    if (node instanceof Mesh) {
      const { index, attributes } = node.geometry
      if (index && charge(index, index.array.byteLength, visible))
        geometry += index.array.byteLength
      for (const key in attributes) {
        const attr = attributes[key]!
        const buffer = attr instanceof InterleavedBufferAttribute ? attr.data : attr
        if (charge(buffer, buffer.array.byteLength, visible)) geometry += buffer.array.byteLength
      }
      if (node instanceof InstancedMesh) {
        const matrix = node.instanceMatrix,
          color = node.instanceColor
        if (charge(matrix, matrix.array.byteLength, visible)) geometry += matrix.array.byteLength
        if (color && charge(color, color.array.byteLength, visible))
          geometry += color.array.byteLength
      }
      if (Array.isArray(node.material)) {
        for (const material of node.material) inspect(material, visible)
      } else inspect(node.material, visible)
    }
    for (const child of node.children) visit(child, visible)
  }

  function measure(submit: boolean) {
    scan++
    commit = submit
    reserved = geometry = texture = decoded = upload = allocations = 0
    visit(scene, true)
  }

  function record() {
    const targets = hdr + output + shadow
    const total = geometry + texture + reserved + targets
    peakGeometry = Math.max(peakGeometry, geometry)
    peakTexture = Math.max(peakTexture, texture + reserved)
    peakTarget = Math.max(peakTarget, targets)
    lifetimeTarget = Math.max(lifetimeTarget, targets)
    peak = Math.max(peak, total)
    lifetime = Math.max(lifetime, total)
    peakOverlap = Math.max(peakOverlap, overlap)
  }

  function begin(next: Preset, w: number, h: number, samples = 0) {
    if (next === preset && width === w && height === h && hdr) return
    preset = next
    width = w
    height = h
    hdr = w * h * sceneStride * (samples + 1)
    output = w * h * canvasStride
    peakGeometry = peakTexture = peakTarget = peak = peakUpload = peakOverlap = 0
  }

  // Three passes the actual target as argument four on Scene, unlike Mesh.
  const after = scene.onAfterRender
  scene.onAfterRender = function (gpu, root, eye, fourth, material, group) {
    after.call(this, gpu, root, eye, fourth, material, group)
    const target: unknown = fourth
    if (!(target instanceof RenderTarget)) return
    if (eye === camera) {
      begin(preset, target.width, target.height)
      hdr = targetBytes(target)
      shadow = 0
      for (const light of scene.children) {
        if (light instanceof DirectionalLight && light.shadow.map)
          shadow += targetBytes(light.shadow.map)
      }
      record()
    }
  }

  return {
    begin,
    resize(w: number, h: number) {
      // Only the canvas and any retained shadow survive between resize
      // and draw. The latter supplies the new preset and reserves HDR.
      hdr = 0
      output = w * h * canvasStride
      peakGeometry = peakTexture = peakTarget = peak = peakUpload = peakOverlap = 0
      width = w
      height = h
      record()
    },
    // Trial roots are in the scene but have never reached gpu.render().
    // A downgrade must keep its previous budget until the handover.
    reserve(root: Object3D, bytes: number) {
      pending.set(root, bytes)
    },
    loaded(root: Object3D) {
      pending.delete(root)
    },
    admit(budget: Preset, bulk: boolean) {
      measure(false)
      const [maps, buffers, , transfer] = budgets[budget]
      let reason = ''
      if (texture + reserved > maps * MiB) reason = 'texture'
      else if (geometry > buffers * MiB) reason = 'geometry'
      else if (!bulk && !startup && upload > transfer * MiB) reason = 'upload'
      if (reason) {
        denied++
        lastDenialReason = reason
        return false
      }
      record()
      return true
    },
    finish(switching: number) {
      measure(true)
      overlap = switching
      record()
      if (startup) {
        startupUpload += upload
        startup = reserved > 0
      } else {
        peakUpload = Math.max(peakUpload, upload)
        if (upload > budgets[preset][3] * MiB) misses++
      }
    },
    stats() {
      const [maps, buffers, targets, transfer] = budgets[preset]
      return {
        resourcePreset: preset,
        resourceWidth: width,
        resourceHeight: height,
        geometryBytes: geometry,
        textureBytes: texture,
        decodedImageBytes: decoded,
        targetBytes: hdr + output + shadow,
        sceneTargetBytes: hdr,
        outputBytes: output,
        shadowBytes: shadow,
        reservedBytes: reserved,
        resourceBytes: geometry + texture + reserved + hdr + output + shadow,
        allocations,
        peakGeometryBytes: peakGeometry,
        peakTextureBytes: peakTexture,
        peakTargetBytes: peakTarget,
        lifetimePeakTargetBytes: lifetimeTarget,
        peakResourceBytes: peak,
        lifetimePeakBytes: lifetime,
        overlapBytes: overlap,
        peakOverlapBytes: peakOverlap,
        frameUploadBytes: upload,
        peakUploadBytes: peakUpload,
        startupUploadBytes: startupUpload,
        uploadMisses: misses,
        admissionDenials: denied,
        lastDenialReason,
        targetOverBudget: hdr + output + shadow > targets * MiB,
        targetLimitBytes: targets * MiB,
        geometryLimitBytes: buffers * MiB,
        textureLimitBytes: maps * MiB,
        storageOverBudget:
          texture + reserved > maps * MiB ||
          geometry > buffers * MiB ||
          hdr + output + shadow > targets * MiB,
        uploadLimitBytes: transfer * MiB,
      }
    },
    dispose() {
      scene.onAfterRender = after
      geometry = texture = decoded = upload = allocations = reserved = overlap = 0
      hdr = output = shadow = 0
    },
  }
}
