import {
  Data3DTexture,
  DataTexture,
  BufferAttribute,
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
  UnsignedInt101111Type,
  type WebGPURenderer,
} from 'three/webgpu'
import type { Settings } from '../core/contracts'
import { limits } from '../core/runtime/residency'
import type { EarthStream } from './uploads/earth'
import type { SurfaceVisit } from './surfacePass'
import type { GraphicsTicket } from './reservations'

type Preset = Settings['preset']
type Dimensions = { width: number; height: number; depth?: number }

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
  if (map.type === UnsignedInt101111Type) return 4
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

// Scene HDR + depth, canvas RGBA8, and the retained vehicle shadow
// (RGBA8 + depth), even on a downgrade that stops updating the shadow.
const shadowAllowance = 512 * 512 * 8
const canvasStride = 4
function sceneStride(packed: boolean) {
  return (packed ? 4 : 8) + 4
}

export function flightTargetBytes(w: number, h: number, samples: number, packed: boolean) {
  return w * h * (canvasStride + sceneStride(packed) * (samples + 1)) + shadowAllowance
}
// Until the first draw we only know the requested dimensions. Even that
// provisional canvas must fit the smallest budget. Never reserve scene
// attachments until the actual presentation preset is known.
export function backingSize(
  width: number,
  height: number,
  requestedScale: number,
  maxTargetSize: number,
  preset?: Preset,
  targetLimit = limits[preset ?? 'low'].target,
) {
  const longest = Math.max(width, height)
  const available = targetLimit - shadowAllowance
  // Always fit a full precision single-sample frame. Only trade colour
  // precision for extra coverage samples, never for more backing pixels.
  const stride = canvasStride + (preset ? sceneStride(false) : 0)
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
export function targetSamples(
  preset: Preset,
  w: number,
  h: number,
  msaa: number,
  targetLimit = limits[preset].target,
  packed = false,
) {
  if (flightTargetBytes(w, h, 0, packed) > targetLimit)
    throw new RangeError(`${preset} render target budget exceeded at ${w}×${h}`)
  if (msaa & 4 && flightTargetBytes(w, h, 4, packed) <= targetLimit) return 4
  if (msaa & 2 && flightTargetBytes(w, h, 2, packed) <= targetLimit) return 2
  return 0
}

// Inspect each immutable TSL graph once. A graph can reference the same
// node many times (particularly through cloud and dust samples).
export function sampled(material: Material) {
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

// Private in Three r187.
type Uploads = { _attributes: { update(buffer: BufferAttribute, kind: number): void } }

// The W5 sphere and limb share one indexed geometry. Preload whole
// attributes while hidden. Even the compact sphere exceeds 1 MiB in total.
export function earthBuffers(root: Object3D, gpu: WebGPURenderer) {
  const { _attributes: attributes } = gpu as unknown as Uploads
  const buffers = new Map<BufferAttribute, number>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const { index, attributes } = node.geometry
    // Three r187 AttributeType.VERTEX and INDEX.
    if (index) buffers.set(index, 2)
    for (const buffer of Object.values(attributes))
      if (buffer instanceof BufferAttribute) buffers.set(buffer, 1)
  })
  const remaining = new Map(buffers)
  return {
    get ready() {
      return !remaining.size
    },
    stage(available: number, uploaded: (buffer: BufferAttribute) => void) {
      for (const [buffer, kind] of remaining) {
        if (buffer.array.byteLength > available) continue
        attributes.update(buffer, kind)
        uploaded(buffer)
        available -= buffer.array.byteLength
        remaining.delete(buffer)
      }
    },
    dispose() {
      // A never-rendered geometry has no Three cleanup listener yet.
      for (const buffer of buffers.keys()) buffer.dispose()
    },
  }
}

export function createAdmission(
  scene: Scene,
  camera: PerspectiveCamera,
  stream?: EarthStream,
  visitSurface?: SurfaceVisit,
  ticket?: GraphicsTicket,
  device?: WebGPURenderer,
) {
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
  let mapUpload = 0,
    meshUpload = 0,
    dataUpload = 0
  // Draws and accepted transfer-only wakes share one upload ledger.
  let transfer = 0
  // Leave room for uniforms, alignment and pass setup outside the graph.
  let headroom = stream || visitSurface ? 64 * 1024 : 0
  let externalTarget = 0
  let externalUpload = 0
  let trial: { map: Texture; image: Dimensions; version: number } | undefined

  let preload: Map<BufferAttribute | DataTexture, number> | undefined
  function charge(resource: { version: number }, bytes: number, visible: boolean, kind = 1) {
    let stamp = stamps.get(resource)
    if (!stamp) {
      stamp = { scan: -1, submitted: -1, uploaded: -1 }
      stamps.set(resource, stamp)
    }
    if (visible && stamp.submitted !== scan && stamp.uploaded !== resource.version) {
      stamp.submitted = scan
      upload += bytes
      if (preload) {
        if (startup && resource instanceof BufferAttribute) preload.set(resource, kind)
        if (resource instanceof DataTexture) preload.set(resource, bytes)
      }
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
    for (let i = 0; i < maps.length; i++) {
      const map = maps[i]!
      if (stream?.managed.has(map)) continue
      const candidate = trial?.map === map ? trial : undefined
      const image = candidate?.image ?? (map.image as Dimensions | undefined)
      if (!image?.width || !image.height) continue
      const { width: w, height: h, depth: d = 1 } = image
      const base = w * h * d * texel(map)
      if (!charge(candidate ?? map, base, visible)) continue
      decoded += base
      const volume = map instanceof Data3DTexture
      texture += map.generateMipmaps
        ? levels(w, h, volume ? d : 1) * (volume ? 1 : d) * texel(map)
        : base
    }
  }

  function visit(node: Object3D, visible: boolean) {
    // C1305 owns all dynamic slots (including hidden and free ones). Its
    // reservation replaces that subtree only. Charge the globe normally.
    if (visitSurface && node === visitSurface.root) {
      visit(visitSurface.globe!, visible)
      return
    }
    reserved += pending.get(node) ?? 0
    visible &&= node.visible
    if (node instanceof Mesh) {
      const { index, attributes } = node.geometry
      if (index && charge(index, index.array.byteLength, visible, 2))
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
        for (let i = 0; i < node.material.length; i++) inspect(node.material[i]!, visible)
      } else inspect(node.material, visible)
    }
    for (let i = 0; i < node.children.length; i++) visit(node.children[i]!, visible)
  }

  function measure(submit: boolean) {
    scan++
    commit = submit
    reserved = geometry = texture = decoded = upload = allocations = 0
    if (stream) {
      reserved = stream.reserved
      texture = stream.resident
      allocations = stream.count
    }
    if (visitSurface) {
      const prior = visitSurface.incumbent
      externalUpload = prior?.frameUploadBytes ?? 0
      externalTarget = prior?.targetBytes ?? 0
      geometry += visitSurface.geometry + (prior?.geometryBytes ?? 0)
      texture += visitSurface.texture + (prior?.textureBytes ?? 0)
      upload += externalUpload
    }
    visit(scene, true)
  }

  function staged(buffer: BufferAttribute) {
    stamps.get(buffer)!.uploaded = buffer.version
    meshUpload += buffer.array.byteLength
    upload += buffer.array.byteLength
  }

  // A cold full viewport can exceed Low before terrain contributes even
  // one byte. A new catalogue arriving with a cockpit can also exceed the
  // surface allowance mid-visit. Stage the data tables independently of
  // their draw. Leave the canvas untouched until the rest fits together.
  function prewarm(gpu: WebGPURenderer, available: number) {
    const { _attributes: attributes } = gpu as unknown as Uploads
    preload = new Map()
    measure(false)
    upload = externalUpload
    try {
      for (const [resource, value] of preload) {
        if (resource instanceof DataTexture) {
          if (upload + value > available) continue
          gpu.initTexture(resource)
          stamps.get(resource)!.uploaded = resource.version
          dataUpload += value
          upload += value
        } else if (upload + resource.array.byteLength <= available) {
          attributes.update(resource, value)
          staged(resource)
        }
      }
    } finally {
      preload = undefined
    }
    if (startup) startupUpload += meshUpload + dataUpload
    peakUpload = Math.max(peakUpload, upload)
    record()
  }

  function record() {
    const targets = hdr + output + shadow + externalTarget
    const total = geometry + texture + reserved + targets
    peakGeometry = Math.max(peakGeometry, geometry)
    peakTexture = Math.max(peakTexture, texture + reserved)
    peakTarget = Math.max(peakTarget, targets)
    lifetimeTarget = Math.max(lifetimeTarget, targets)
    peak = Math.max(peak, total)
    lifetime = Math.max(lifetime, total)
    peakOverlap = Math.max(peakOverlap, overlap)
  }

  function begin(next: Preset, w: number, h: number, samples = 0, packed = false) {
    const bytes = w * h * sceneStride(packed) * (samples + 1)
    if (next === preset && width === w && height === h && hdr === bytes) return
    preset = next
    width = w
    height = h
    hdr = bytes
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
      begin(
        preset,
        target.width,
        target.height,
        target.samples,
        target.texture.type === UnsignedInt101111Type,
      )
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
    get deferredDraw() {
      return dataUpload > 0
    },
    setSurface(next?: SurfaceVisit) {
      visitSurface = next
      headroom = stream || next ? 64 * 1024 : 0
      externalTarget = externalUpload = 0
    },
    resetWrites() {
      upload = mapUpload = meshUpload = dataUpload = externalUpload = 0
    },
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
    admit(budget: Preset, bulk: boolean, relieve?: () => boolean) {
      measure(false)
      const limit = ticket ?? limits[budget]
      while ((texture + reserved > limit.texture || geometry > limit.geometry) && relieve?.())
        measure(false)
      let reason = ''
      if (texture + reserved > limit.texture) reason = 'texture'
      else if (geometry > limit.geometry) reason = 'geometry'
      else if (externalTarget && hdr + output + shadowAllowance + externalTarget > limit.target)
        reason = 'target'
      else if (!bulk && !startup && upload + headroom > (ticket?.upload ?? limits[preset].upload))
        reason = 'upload'
      if (reason) {
        denied++
        lastDenialReason = reason
        return false
      }
      record()
      return true
    },
    // Sample the prospective image everywhere this texture is referenced.
    // Give it a separate scan identity so the live map, source and upload
    // stamp are untouched, even when a trial is refused or throws.
    admitTexture(budget: Preset, map: Texture, image: Dimensions): 'admit' | 'defer' | 'reject' {
      trial = { map, image, version: map.version + 1 }
      try {
        if (this.admit(budget, false)) return 'admit'
        return lastDenialReason === 'upload' ? 'defer' : 'reject'
      } finally {
        trial = undefined
      }
    },
    // Both the opening canvas and a replacement hidden behind a
    // paused frame use the same capped map ledger. A live replacement
    // needs its own adopted ticket. A preview never qualifies.
    pumpHiddenEarth(destination: 'opening' | 'replacement' = 'opening') {
      if (
        !stream ||
        !ticket ||
        visitSurface ||
        startup ||
        ticket.preset !== preset ||
        ticket.preview ||
        ticket.adopted !== (destination === 'replacement') ||
        !ticket.writable()
      )
        return false
      const bytes = stream.pump(transfer + 1, preset, ticket.upload - headroom, true)
      if (!bytes) return false
      transfer++
      // Do not mark scene buffers as submitted on a transfer-only wake.
      meshUpload = dataUpload = 0
      upload = mapUpload = bytes
      peakUpload = Math.max(peakUpload, bytes)
      return true
    },
    finish(
      switching: number,
      frame = 0,
      buffers?: ReturnType<typeof earthBuffers>,
      stage?: (remaining: number) => number,
    ) {
      const available = (ticket?.upload ?? limits[preset].upload) - headroom
      meshUpload = mapUpload = dataUpload = 0
      if (ticket) {
        measure(false)
        ticket.measure(
          texture + reserved,
          geometry,
          hdr + output + shadowAllowance + externalTarget,
        )
        // Keep a prepared cockpit and late catalogue in one submission
        // when they fit the ticket. Map streaming can yield its slice.
        // Only defer a flight draw that would exceed the actual cap.
        if (!visitSurface && device && !startup && upload > ticket.upload) {
          prewarm(device, available)
          if (dataUpload) return false
        }
      }
      if (visitSurface) {
        // Check again after late additions (seat, discs, sky) and before
        // committing version stamps, queuing writes or clearing the canvas.
        if (!ticket) measure(false)
        const limit = limits[preset]
        if (
          geometry > limit.geometry ||
          texture + reserved > limit.texture ||
          hdr + output + shadowAllowance + externalTarget > limit.target
        ) {
          upload = externalUpload
          visitSurface.refused()
          return false
        }
        if (upload > available) {
          prewarm(visitSurface.gpu, available)
          if (meshUpload || dataUpload) visitSurface.prewarm()
          else visitSurface.refused()
          return false
        }
      }
      measure(true)
      if (buffers && !buffers.ready) buffers.stage(available - upload, staged)
      transfer = Math.max(frame, transfer + 1)
      mapUpload = stream?.pump(transfer, preset, available - upload) ?? 0
      upload += mapUpload
      if (stage) upload += stage(available - upload)
      overlap = switching
      record()
      if (startup) {
        startupUpload += upload
        startup = !stream && reserved > 0
      } else {
        peakUpload = Math.max(peakUpload, upload)
        if (upload > (ticket?.upload ?? limits[preset].upload)) misses++
      }
      return true
    },
    stats() {
      const limit = ticket ?? limits[preset]
      return {
        resourcePreset: preset,
        resourceWidth: width,
        resourceHeight: height,
        geometryBytes: geometry,
        textureBytes: texture,
        decodedImageBytes: decoded,
        targetBytes: hdr + output + shadow + externalTarget,
        sceneTargetBytes: hdr,
        outputBytes: output,
        shadowBytes: shadow,
        reservedBytes: reserved,
        resourceBytes: geometry + texture + reserved + hdr + output + shadow + externalTarget,
        ...(visitSurface && {
          incumbentTargetBytes: externalTarget,
          incumbentUploadBytes: externalUpload,
        }),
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
        stagedMeshBytes: meshUpload,
        stagedDataBytes: dataUpload,
        ...(stream && { mapTransferId: transfer, mapUploadBytes: mapUpload, ...stream.stats() }),
        peakUploadBytes: peakUpload,
        startupUploadBytes: startupUpload,
        uploadMisses: misses,
        admissionDenials: denied,
        lastDenialReason,
        targetOverBudget: hdr + output + shadow + externalTarget > limit.target,
        targetLimitBytes: limit.target,
        geometryLimitBytes: limit.geometry,
        textureLimitBytes: limit.texture,
        storageOverBudget:
          texture + reserved > limit.texture ||
          geometry > limit.geometry ||
          hdr + output + shadow + externalTarget > limit.target,
        uploadLimitBytes: limit.upload,
      }
    },
    dispose() {
      scene.onAfterRender = after
      geometry = texture = decoded = upload = allocations = reserved = overlap = 0
      hdr = output = shadow = 0
      externalTarget = externalUpload = 0
      stream?.dispose()
    },
  }
}
