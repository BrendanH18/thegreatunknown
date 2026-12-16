import {
  ACESFilmicToneMapping,
  HalfFloatType,
  Mesh,
  RenderTarget,
  Scene,
  WebGPURenderer,
  type BufferGeometry,
  type InstancedMesh,
  type Group,
} from 'three/webgpu'
import type { Body, Voyage } from '../core/contracts'
import { limits as residency } from '../core/runtime/residency'
import { createAtmospherePass } from '../planet/atmospherePass'
import { maskBytes } from '../planet/ground/earth'
import { earthBuffers } from './admission'
import { createDeepSky } from './deepSky'
import { checkSystem, earthPose, type EarthFrame } from './earthCameraPose'
import { monitorGraphics } from './monitorGraphics'
import { atmosphericDaylight } from './sky'
import { limits } from './targets'
import { createEarthLoans } from './uploads/earthLoans'
import { earthLoanCost } from './uploads/earthLoansBudget'
import { createVehicle } from './vehicle'

export type { EarthFrame }
export interface EarthCameraOptions {
  earth: Body
  sun: Body
  /** Exclusive sample slot. Voyage, worker pool and lifetime belong to the caller. */
  voyage: Voyage
  signal: AbortSignal
  loadCoast: (signal: AbortSignal) => Promise<Response>
  uploadBytes: number
  /** Opt into the 1 MiB path for both opening and every submitted frame. */
  coastTransfer?: 'rows'
  failed: (error: Error) => void
}

type Device = { device?: GPUDevice; gl?: WebGL2RenderingContext }
type Pass = ReturnType<typeof createAtmospherePass>
const cost = earthLoanCost(4096)
// On r187, keep instance data, small quads, uniforms and renderer setup
// separate from the large geometry and sky payloads. Loans get their own
// interval and charge their own first-use mip utility.
const drawReserve = 64 * 1024

// One real skiff, accounting for shared geometry and instance data once.
function vehicleBytes(root: Group) {
  const buffers = new Set<ArrayBufferLike>()
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const g: BufferGeometry = node.geometry
    for (const a of Object.values(g.attributes)) buffers.add(a.array.buffer)
    if (g.index) buffers.add(g.index.array.buffer)
    if ('instanceMatrix' in node) buffers.add((node as InstancedMesh).instanceMatrix.array.buffer)
  })
  let bytes = 0
  for (const b of buffers) bytes += b.byteLength
  return bytes
}

/** Private owner. Only draw() publishes pixels. Give it one 2D canvas and
 * an exclusive sample slot. Suspend on hide and await disposal before reuse. */
export async function openEarthCamera(canvas: HTMLCanvasElement, options: EarthCameraOptions) {
  const { earth, sun, voyage, signal, loadCoast, failed, uploadBytes } = options
  signal.throwIfAborted()
  checkSystem(earth, sun, voyage)
  const rows = options.coastTransfer === 'rows'
  if (options.coastTransfer !== undefined && !rows) throw RangeError('Invalid coast transfer')
  const grant = rows ? residency.low.upload : maskBytes
  const refusal = rows
    ? 'Earth requires a 1 MiB upload frame'
    : 'Earth requires a 4 MiB upload frame'
  if (!Number.isSafeInteger(uploadBytes) || uploadBytes < grant) throw RangeError(refusal)
  const output = canvas.getContext('2d', { alpha: false })
  if (!output) throw Error('Earth requires a presentation canvas')
  const display = output
  const stage = document.createElement('canvas')
  stage.width = stage.height = 1
  const gpu = new WebGPURenderer({
    canvas: stage,
    logarithmicDepthBuffer: true,
    alpha: false,
    forceWebGL: !navigator.gpu,
  })
  const monitor = monitorGraphics(gpu)
  try {
    await gpu.init()
  } catch (error) {
    monitor.retire()
    await (gpu.backend as unknown as { dispose(): Promise<void> }).dispose()
    throw error
  }
  const { device, gl } = gpu.backend as unknown as Device
  const backend: 'webgpu' | 'webgl2' = device ? 'webgpu' : 'webgl2'
  const caps = limits(gpu)
  gpu.setClearColor(0)
  gpu.toneMapping = ACESFilmicToneMapping
  const pose = earthPose()
  const { camera, eye } = pose
  let hidden = false,
    closed = false,
    gate = 0,
    frames = 0,
    presented = 0,
    held = 0,
    generations = 0,
    resizes = 0
  let reason = 'Opening Earth',
    opening = 0,
    peakBytes = 0,
    writes = 0,
    uploadPeak = 0
  let live: ReturnType<typeof create> | undefined
  let retiring: ReturnType<ReturnType<typeof create>['stats']> | undefined
  let closing: Promise<void> | undefined, draining: Promise<void> | undefined
  let last:
    | {
        time: number
        width: number
        height: number
        view: string
        exposure: number
        clearAir: boolean
        eye: number[]
        rotation: number[]
      }
    | undefined

  function fail(error: unknown) {
    if (closed) return
    void dispose()
    failed(error instanceof Error ? error : new Error(String(error)))
  }
  function lost(event: Event) {
    event.preventDefault()
    fail(Error('Earth context lost'))
  }
  function cancel() {
    void dispose()
  }
  function stopLoop() {
    // Three r187 starts a perpetual bookkeeping RAF on render.
    ;(gpu as WebGPURenderer & { _animation: { stop(): void } })._animation.stop()
  }
  async function finish() {
    if (device) await Promise.race([device.queue.onSubmittedWorkDone(), device.lost])
    if (gl && !gl.isContextLost()) gl.finish()
  }
  function create() {
    const generation = ++generations
    const scene = new Scene(),
      far = new Scene()
    const lifetime = new AbortController()

    const loans = createEarthLoans(gpu, {
      cpuBytes: cost.cpuBytes,
      textureBytes: cost.textureBytes,
      uploadBytes: grant,
      ...(rows ? { coastTransfer: 'rows' } : {}),
      loadCoast,
    })
    let loan: ReturnType<typeof loans.prepare>
    try {
      loan = loans.prepare(earth, 4096)
    } catch (error) {
      void loans.dispose()
      throw error
    }
    const stars = createDeepSky(far, voyage, lifetime.signal, { catalogueBoundary: true })
    const sky = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
    let craft!: Group
    const vehicle = createVehicle(scene, (root) => {
      craft = root
      return () => {}
    })
    const geometry = vehicleBytes(craft)
    const buffers = rows ? earthBuffers(craft, gpu) : undefined
    let pass: Pass | undefined,
      prepared = false,
      committed = false,
      rendered = false,
      shown = false
    let fence: WebGLSync | null = null,
      busy: Promise<void> | undefined
    let retired = false
    function verify(error: unknown) {
      if (!retired) fail(error)
    }
    function resize(w: number, h: number) {
      if (pass) resizes++
      pass?.dispose()
      sky.setSize(w, h)
      if (stage.height > h) stage.height = h
      gpu.setSize(w, h, false)
      if (gl && (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h))
        throw Error('Earth drawing buffer unavailable')
      prepared = rendered = shown = false
      const candidate = (pass = createAtmospherePass(earth, 4096, loan.input, loan.lifetime, sky, {
        cloudDepth: true,
      }))
      void candidate.ready
        .then(() => {
          if (retired || candidate !== pass) return
          if (!candidate.root) throw Error('Missing atmosphere')
          scene.add(candidate.root)
          prepared = true
        })
        .catch((error) => {
          if (candidate === pass) verify(error)
        })
    }
    function pending() {
      if (fence && gl) {
        const result = gl.clientWaitSync(fence, 0, 0)
        if (result === gl.TIMEOUT_EXPIRED) return true
        gl.deleteSync(fence)
        fence = null
        if (result === gl.WAIT_FAILED) throw Error('Earth fence failed')
      }
      return !!busy
    }
    function wait(until: Promise<void>) {
      busy = until.catch(verify).finally(() => {
        busy = undefined
      })
    }
    function render(input: EarthFrame, sunlight: number) {
      const { sample, width, height, session, exposure = 1, clearAir = false } = input
      if (pending()) return 'Waiting for graphics'
      if (!pass || sky.width !== width || sky.height !== height) resize(width, height)
      if (shown && pose.unchanged()) return ''
      // A strip, a row batch or a full indivisible coast upload gets an
      // exclusive display interval. Never combine these with the warm draw.
      stars.update(
        eye,
        'sun',
        camera,
        height,
        sunlight,
        false,
        atmosphericDaylight(earth, sample.primary.position, sample.observer.position),
      )
      const field = stars.stats()
      const resident = geometry + 140 + cost.textureBytes + field.textureBytes + field.geometryBytes
      peakBytes = Math.max(peakBytes, resident + targets(), resident + 32 * width * height)
      if (field.error) throw Error(field.error)
      if (field.uploadBytes) {
        if (rows && field.uploadBytes > grant - drawReserve)
          throw Error('Starlight exceeds Earth upload budget')
        writes = field.uploadBytes
        gpu.setRenderTarget(sky)
        try {
          gpu.render(far, camera)
        } finally {
          gpu.setRenderTarget(null)
        }
        return 'Staging starlight'
      }
      if (!prepared) {
        writes = loans.pump(frames, grant)
        return 'Preparing Earth'
      }
      if (!field.ready || !field.boundary) return 'Waiting for starlight'
      // A cold skiff with both detail levels exceeds Low on its own.
      // Preload immutable attributes before the first exterior view, even
      // when it follows a committed station or cockpit. Never publish here.
      if (session && session.view !== 'cockpit' && buffers && !buffers.ready) {
        buffers.stage(grant - drawReserve, (buffer) => {
          writes += buffer.array.byteLength
        })
        if (!writes || gl?.getError()) throw Error('Cannot stage Earth vehicle')
        wait(finish())
        return 'Staging vehicle'
      }
      const atmosphere = pass!
      if (session)
        vehicle.update(session, sample.observer, height * 0.5 * camera.projectionMatrix.elements[5])
      else craft.visible = false
      gpu.toneMappingExposure = exposure
      atmosphere.clearAir(clearAir)
      atmosphere.prepare(gpu, far, { ...sample, camera })
      gpu.render(scene, camera)
      const state = atmosphere.stats().view
      if (
        retired ||
        closed ||
        monitor.failure ||
        gl?.isContextLost() ||
        !state?.visible ||
        state.borrowed !== 7 ||
        state.time !== sample.time ||
        gl?.getError()
      )
        throw Error('Invalid Earth submission')
      if (!committed) {
        // All borrowed inputs have already been consumed synchronously.
        // Drain this private draw before committing, then draw the latest pose.
        wait(
          loan
            .warm(async (_, signal) => {
              await finish()
              signal.throwIfAborted()
            })
            .then(async () => {
              if (retired) return
              await loan.commit()
              rendered = committed = true
            }),
        )
        return 'Validating Earth'
      }
      if (!rendered) {
        rendered = true
        // A replacement target also needs one successful, completed private draw.
        wait(finish())
        return 'Validating viewport'
      }
      if (device) wait(device.queue.onSubmittedWorkDone())
      if (gl) {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) throw Error('Missing Earth fence')
        gl.flush()
      }
      if (display.isContextLost()) throw Error('Earth display lost')
      if (canvas.height > height) canvas.height = height
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      display.drawImage(stage, 0, 0)
      shown = true
      pose.accept()
      last = {
        time: sample.time,
        width,
        height,
        view: session?.view ?? 'station',
        exposure,
        clearAir,
        eye: eye.toArray(),
        rotation: camera.quaternion.toArray(),
      }
      presented++
      return ''
    }
    // Reserve the full physical stage, including possible canvas depth.
    function targets() {
      return 28 * stage.width * stage.height + 4 * canvas.width * canvas.height
    }
    function stats() {
      const field = stars.stats(),
        maps = loans.stats()
      // Linear sky, Three HDR+depth, opaque output, and retained 2D image.
      const targetBytes = targets()
      const geometryBytes =
        geometry + field.geometryBytes + (pass?.stats().view?.geometryBytes ?? 0)
      const textureBytes = maps.textureBytes + field.textureBytes
      const cpuArrayBytes =
        maps.cpuBytes + field.cpuArrayBudgetBytes + geometryBytes - field.geometryBytes
      return {
        generation,
        committed,
        field,
        maps,
        atmosphere: pass?.stats(),
        vehicle: {
          ...vehicle.stats(),
          vehicleShadows: gpu.shadowMap.enabled && vehicle.stats().vehicleShadows,
        },
        cpuArrayBytes,
        targetBytes,
        geometryBytes,
        textureBytes,
        resourceBytes: targetBytes + geometryBytes + textureBytes,
      }
    }
    async function retire() {
      retired = true
      lifetime.abort()
      const pending = loans.suspend(true)
      await Promise.allSettled([pending, busy, finish()])
      if (fence) gl?.deleteSync(fence)
      pass?.dispose()
      sky.dispose()
      buffers?.dispose()
      vehicle.dispose()
      scene.clear()
      await loans.dispose()
      if (!closed) {
        // Trim the r187 internal HDR/depth pair as well as the opaque stage.
        gpu.setSize(1, 1, false)
        const renderer = gpu as WebGPURenderer & { _getFrameBufferTarget(): RenderTarget | null }
        renderer._getFrameBufferTarget()
      }
    }
    return {
      render,
      stats,
      retire,
      get committed() {
        return committed
      },
    }
  }
  function release() {
    if (live) {
      const old = live
      retiring = old.stats()
      live = undefined
      draining = old.retire().finally(() => {
        draining = retiring = undefined
      })
    }
    return draining ?? Promise.resolve()
  }
  function dispose() {
    if (closing) return closing
    closed = true
    reason = 'Closed'
    monitor.retire()
    signal.removeEventListener('abort', cancel)
    canvas.removeEventListener('contextlost', lost)
    stage.removeEventListener('webglcontextlost', lost)
    if (gate) cancelAnimationFrame(gate)
    closing = release().finally(async () => {
      if (device) (gpu.getContext() as GPUCanvasContext).unconfigure()
      await gpu.dispose()
      if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
      stage.width = stage.height = 0
    })
    return closing
  }
  if (signal.aborted || monitor.failure || !caps.halfFloat || caps.maxTextureSize < 4096) {
    await dispose()
    signal.throwIfAborted()
    throw Error(monitor.failure ?? 'Earth requires half-float targets and 4096 textures')
  }
  signal.addEventListener('abort', cancel, { once: true })
  canvas.addEventListener('contextlost', lost)
  stage.addEventListener('webglcontextlost', lost)
  if (device) monitor.watchDevice()
  void monitor.lost.then((message) => fail(Error(message)))
  /** Inspect labels and overlays only when ready. A hold preserves the incumbent. */
  function status() {
    return { ready: !reason && !closed && !hidden, reason, backend }
  }
  function hold(message: string) {
    held++
    reason = message
    return status()
  }
  function draw(input: EarthFrame) {
    if (closed) return hold('Closed')
    if (hidden) return hold('Suspended')
    if (draining) return hold('Retiring Earth')
    if (gate) return hold('Next animation frame')
    const { width, height, sample } = input
    if (!Number.isSafeInteger(sample.allowance) || sample.allowance < grant) return hold(refusal)
    if (Math.max(width, height) > caps.maxTargetSize)
      throw RangeError('Earth exceeds device dimensions')
    const sunlight = pose.update(input)
    gate = requestAnimationFrame(() => {
      gate = 0
    })
    frames++
    writes = 0
    try {
      if (!live) {
        opening = performance.now()
        live = create()
      }
      if (!live.committed && performance.now() - opening > 90000)
        throw Error('Earth preparation timed out')
      reason = live.render(input, sunlight)
      if (reason) held++
      uploadPeak = Math.max(uploadPeak, writes)
      return status()
    } catch (error) {
      fail(error)
      return hold(String(error))
    } finally {
      stopLoop()
    }
  }
  return {
    draw,
    dispose,
    suspend(value: boolean) {
      hidden = value
      if (hidden) {
        reason = 'Suspended'
        return release()
      }
      return draining ?? Promise.resolve()
    },
    stats: () => ({
      resourceBytes: 0,
      ...(retiring ?? live?.stats()),
      ...status(),
      idleStageBytes: !live && !retiring && stage.width === 1 ? 20 : 0,
      frames,
      held,
      presented,
      generations,
      resizes,
      peakBytes,
      writes,
      uploadPeak,
      hidden,
      closed,
      draining: !!draining,
      last,
      memory: { textures: gpu.info.memory.textures, geometries: gpu.info.memory.geometries },
    }),
  }
}
export type EarthCamera = Awaited<ReturnType<typeof openEarthCamera>>
