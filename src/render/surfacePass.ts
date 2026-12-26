import {
  Vector3,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import type {
  Body,
  CameraPose,
  Frame,
  JobPool,
  Random,
  Session,
  Surface,
  WorldVisual,
} from '../core/contracts'
import type { TerrainQueue } from '../core/terrainQueue'
import type { createVehicle } from './vehicle'
import type { createTerrainView, terrainBudget, TerrainSample } from '../planet/ground/view'
import type { landingLight } from '../../shaders/render/landingLight'
import type { createLandingView } from './landingView'

// A fixed visit can own its own vehicle. Game views instead select a pass
// for the current primary and reuse the flight's queue across approaches.
export type SurfaceSource =
  | SurfacePass
  | (((body: Body) => SurfacePass | undefined) & {
      landing?: (
        scene: Scene,
        craft: ReturnType<typeof createVehicle>,
      ) => ReturnType<typeof createLandingView> | undefined
    })

// The root binds one presentation generation and lends two exclusive
// transfer lanes. A frozen incumbent still owns storage, but writes zero.
export interface SurfacePass {
  readonly lighting?: ReturnType<typeof landingLight>
  readonly vehicle?: Parameters<typeof createVehicle>[1]
  readonly body: Body
  readonly seed: number
  readonly generation: number
  readonly random: Random
  readonly pool: JobPool
  readonly queue: TerrainQueue
  readonly createTerrainView: typeof createTerrainView
  readonly terrainBudget: typeof terrainBudget
  readonly detailBytes: number
  readonly ground: Surface
  readonly measureCover?: boolean
  readonly incumbent?: () =>
    | {
        geometryBytes: number
        textureBytes: number // include reservations
        targetBytes: number
        frameUploadBytes: number // only writes in this presentation interval
      }
    | undefined
}

export function createSurfacePass(
  input: SurfacePass,
  scene: Scene,
  camera: PerspectiveCamera,
  gpu: WebGPURenderer,
) {
  const { body, seed, generation, pool, queue, random, terrainBudget: cost, detailBytes } = input
  const arm = new Vector3()
  const previous = new Vector3()
  const velocity = new Vector3()
  let lastFrame = '',
    lastTime = NaN
  let wasLinked = false
  let lastView: Session['view'] | undefined
  let view: ReturnType<typeof createTerrainView> | undefined
  let globe: Object3D | undefined
  let sample: TerrainSample | undefined
  let reserved = false,
    submitted = false,
    disposed = false
  let reason = 'cold',
    distance = Infinity,
    allowance = 0
  let incumbent: ReturnType<NonNullable<SurfacePass['incumbent']>>
  let visits = 0,
    refusals = 0
  let clearance = 0
  let retryAt = 0
  function release() {
    view?.dispose()
    view = globe = sample = undefined
    reserved = submitted = false
    retryAt = 0
    lastTime = NaN
  }

  function begin(session: Session, pose: CameraPose) {
    submitted = false
    allowance = 0
    incumbent = input.incumbent?.()
    const { primary, time, ship } = session.flight
    reason = primary.body === body ? 'missing' : 'primary'
    if (queue.stats().suspended) return false
    // Ship translation is instantaneous. Only the camera arm is differenced
    // in presentation seconds. At a cut or paused epoch there is no arm rate.
    const linked = pose.frame.id === ship.frameId
    arm.copy(pose.position)
    if (linked) arm.sub(ship.position)
    if (
      time > lastTime &&
      lastFrame === pose.frame.id &&
      linked === wasLinked &&
      lastView === session.view
    )
      velocity.subVectors(arm, previous).divideScalar(time - lastTime)
    else velocity.set(0, 0, 0)
    if (linked) velocity.add(ship.velocity)
    previous.copy(arm)
    wasLinked = linked
    lastView = session.view
    lastTime = time
    lastFrame = pose.frame.id
    return true
  }

  function match(session: Session, candidate: Body, frame: Frame, range: number) {
    const { primary, sources } = session.flight
    if (
      candidate !== body ||
      primary.body !== body ||
      primary.frame !== frame ||
      body.id === 'earth' ||
      sources[0]?.body.kind !== 'star' ||
      !(range > 0)
    )
      return false
    distance = range
    reason = range > 2 * body.radius ? 'orbit' : 'detail'
    return reason === 'detail'
  }

  function attach(visual: WorldVisual<Object3D>, admit: () => boolean) {
    if (view) return true
    reserved = true
    try {
      if (!admit()) {
        reason = 'capacity'
        retryAt = performance.now() + 1000
        refusals++
        return false
      }
      input.lighting?.bind(visual.root)
      view = input.createTerrainView(
        body,
        seed,
        pool,
        random.fork(body.id),
        visual,
        gpu,
        queue,
        input.measureCover,
      )
      scene.add(view.root)
      globe = visual.root
      visits++
      return true
    } finally {
      reserved = !!view
    }
  }

  function prepare(
    observer: Frame,
    primary: Frame,
    source: Frame,
    time: number,
    pixelHeight: number,
  ) {
    sample ??= { observer, primary, source, time, pixelHeight, allowance, camera }
    sample.primary = primary
    sample.source = source
    sample.time = time
    sample.pixelHeight = pixelHeight
  }
  function update(bytes: number) {
    if (!view || !sample) return 0
    sample.allowance = allowance = Math.min(cost.upload, Math.max(0, bytes))
    const failures = view.stats().failed
    view.update(sample)
    if (view.stats().failed > failures) retryAt = performance.now() + 1000
    reason = 'visit'
    return view.stats().upload
  }

  function stats() {
    const s = view?.stats(),
      q = queue.stats()
    const provisional =
      !!s && (!s.current || !!s.pending || !!s.transition || !!s.fallback || s.limited)
    const ready =
      submitted &&
      !disposed &&
      !q.suspended &&
      (reason === 'orbit' ||
        (reason === 'visit' && !s?.hold && (s?.terrain ? s.current : distance > 1.4 * body.radius)))
    return {
      surfaceBody: body.id,
      surfaceSeed: seed,
      surfaceGeneration: generation,
      surfaceReady: !!ready,
      surfaceHold: !ready,
      surfaceReason: disposed ? 'disposed' : q.suspended ? 'suspended' : reason,
      surfaceReliefHold: s?.hold ?? false,
      surfaceEyeClearance: clearance,
      surfaceProvisional: provisional,
      surfaceSubmitted: submitted,
      surfaceDisposed: disposed,
      surfaceTerrain: s?.terrain ?? false,
      surfaceCurrent: s?.current ?? false,
      surfaceActive: s?.active ?? 0,
      surfaceDrawn: s?.drawn ?? 0,
      surfacePainted: submitted ? (s?.painted ?? 0) : 0,
      surfaceLevel: submitted ? (s?.level ?? -1) : -1,
      surfaceStaged: s?.staged ?? 0,
      surfacePending: s?.pending ?? 0,
      surfaceLimited: s?.limited ?? false,
      surfaceParents: s?.fallback ?? 0,
      surfaceTransition: s?.transition ?? 0,
      surfaceHandoffs: s?.handoffs ?? 0,
      surfaceSwaps: s?.swaps ?? 0,
      surfaceFailed: s?.failed ?? 0,
      surfaceMissedDraws: s?.missedDraws ?? 0,
      surfaceMissedFrames: s?.missedFrames ?? 0,
      surfaceVisits: visits,
      surfaceRefusals: refusals,
      surfaceAllowance: allowance,
      surfaceUploadBytes: reason === 'visit' ? (s?.upload ?? 0) : 0,
      surfaceGpuBytes: s?.bytes ?? 0,
      surfaceReservedBytes: reserved ? cost.gpu : 0,
      surfaceCpuReserveBytes: reserved
        ? cost.mirror + cost.decoded + 160
        : q.outstandingBytes + q.parameterBytes,
      surfaceDecodedBytes: q.residentBytes,
      surfaceOutstandingBytes: q.outstandingBytes + q.parameterBytes,
      surfaceWorkers: q.running,
      surfaceDetached: q.detached,
      surfaceDiscarded: q.discarded,
      surfaceJobs: q.submitted,
      collisionEligible: false,
    }
  }
  return {
    begin,
    match,
    attach,
    prepare,
    update,
    release,
    stats,
    velocity,
    gpu,
    checkEye(direction: Vector3, range: number) {
      clearance = range - body.radius - input.ground.height(body, direction)
      if (clearance > camera.near) return true
      reason = 'eye'
      return false
    },
    get eyeLift() {
      return camera.near + 1 - clearance
    },
    prewarm() {
      reason = 'prewarm'
    },
    end() {
      // The ephemeris is borrowed for this draw only.
      if (sample) sample.primary = sample.source = sample.observer
    },
    get root() {
      return view?.root
    },
    get globe() {
      return globe
    },
    get terrain() {
      return view?.stats().terrain ?? false
    },
    get geometry() {
      return reserved ? cost.gpu - detailBytes : 0
    },
    get texture() {
      return reserved ? detailBytes : 0
    },
    get incumbent() {
      return incumbent
    },
    needsDraw() {
      if (disposed || performance.now() < retryAt) return false
      const q = queue.stats()
      if (q.suspended || q.running) return false
      const s = view?.stats()
      return reason === 'capacity' || reason === 'pressure' || (!!s && !s.current)
    },
    refused() {
      reason = 'pressure'
      retryAt = performance.now() + 1000
      refusals++
    },
    submitted() {
      view?.submitted()
      submitted = true
    },
    dispose() {
      release()
      incumbent = undefined
      disposed = true
    },
  }
}

export type SurfaceVisit = ReturnType<typeof createSurfacePass>
