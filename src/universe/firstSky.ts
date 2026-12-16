import { type Scene, type PerspectiveCamera, Vector3 } from 'three/webgpu'
import type { Star, Vec3, Voyage } from '../core/contracts'
import {
  mountLight,
  prepareLight,
  setBytes,
  stripBytes,
  maxPoints,
  type PreparedLight,
} from '../render/deepSkySet'
import { createGalacticLight } from './galacticLight'
import { createNebulaWindow } from './nebulaWindow'
import { prepareBoundary } from './skyBoundary'
import { sideMetres } from './starSchema'

type Eye = Readonly<Vec3>
type Candidate = {
  eye: Vector3
  primary: string
  review: boolean
  key: symbol
  controller: AbortController
  data?: PreparedLight
}
const radius = (field: Pick<PreparedLight, 'nearest'>) =>
  Math.min(sideMetres * 0.00038, field.nearest / 32)
const valid = (p: Eye) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
// Same conservative array reservation as C2203. One CPU pack at a time.
const scratch = 3 * 512 * 256 * 16 + setBytes + maxPoints * 64 + 64

/** Private alternative to C2203 for the same exclusive Voyage sample slot.
 * review() is a hint only. update() takes the already committed flight pose.
 * Keep an opaque cover up until update returns true. */
export function createFirstSky(scene: Scene, voyage: Voyage, lifetime: AbortSignal) {
  lifetime.throwIfAborted()
  const local = createNebulaWindow(voyage)
  const distant = createGalacticLight()
  const latest = new Vector3()
  let catalogue: readonly Star[] | undefined
  let primary = '',
    disposed = false,
    retry = 0,
    failed = 0,
    discarded = 0,
    publications = 0,
    adopted = 0
  let error = '',
    uploadBytes = 0
  let active: ReturnType<typeof mountLight> | undefined, staging: typeof active
  let candidate: Candidate | undefined
  let running = false
  let expiry: ReturnType<typeof setTimeout> | undefined
  let expires = 0
  let debounce: ReturnType<typeof setTimeout> | undefined
  function clearTimers() {
    clearTimeout(expiry)
    clearTimeout(debounce)
    debounce = undefined
  }
  function discard() {
    clearTimers()
    if (candidate || staging) discarded++
    candidate?.controller.abort()
    candidate = undefined
    staging?.dispose()
    staging = undefined
  }
  function hide() {
    discard()
    active?.dispose()
    active = undefined
    primary = error = ''
    retry = uploadBytes = 0
  }
  // Drain an interrupted pack before starting the newest request. The
  // nebula owner itself drains up to four non-cancellable Voyage.cell reads.
  async function pump() {
    const job = candidate
    if (!job || running || job.data || debounce !== undefined) return
    running = true
    const { eye, controller, primary: id } = job
    const { signal } = controller
    try {
      const [[gas, sample], galaxy] = await Promise.all([
        local.request(eye, signal).then(async (packet) => {
          signal.throwIfAborted()
          return [packet, await voyage.sample(eye, id, signal)] as const
        }),
        distant.request(eye, 512, signal),
      ])
      signal.throwIfAborted()
      const rows = catalogue ?? (await voyage.catalogue(signal))
      signal.throwIfAborted()
      const { strips, rays, tints, count, outside, nearest } = await prepareBoundary(
        {
          seed: voyage.authority.seed,
          eye,
          primary: id,
          local: gas,
          distant: galaxy,
          sample,
          catalogue: rows,
        },
        prepareLight,
        signal,
      )
      signal.throwIfAborted()
      catalogue = rows
      job.data = { strips, rays, tints, count, outside, nearest, eye: gas.eye, primary: id }
    } catch (reason) {
      if (signal.aborted) return
      failed++
      error = String(reason)
      if (!job.review) retry = performance.now() + 500
      discard()
    } finally {
      running = false
      if (job !== candidate) void pump()
    }
  }
  function begin(p: Eye, id: string, review: boolean) {
    discard()
    error = ''
    const job: Candidate = {
      eye: new Vector3().copy(p),
      primary: id,
      review,
      key: Symbol(),
      controller: new AbortController(),
    }
    candidate = job
    if (review) {
      // A brief selection in the chart can otherwise enqueue hundreds of
      // real star jobs. Do not delay the committed request.
      expires = performance.now() + 12000
      debounce = setTimeout(() => {
        debounce = undefined
        void pump()
      }, 150)
      expiry = setTimeout(() => {
        if (candidate === job && job.review) discard()
      }, 12000)
    } else void pump()
    return job
  }
  // Only offer a single alternative while the committed field is settled.
  // An old dialog's close must never cancel a later choice or a real arrival.
  function review(p: Eye, id: string) {
    if (candidate?.review) discard()
    if (disposed || !active || candidate || staging || !valid(p) || !id || id === primary) return
    const { key } = begin(p, id, true)
    return () => {
      if (candidate?.key === key && candidate.review) discard()
    }
  }
  function update(
    p: Eye,
    id: string,
    camera: PerspectiveCamera,
    height: number,
    sunlight: number,
    dark = false,
  ) {
    if (disposed) return false
    uploadBytes = 0
    if (!id || !valid(p)) {
      hide()
      return false
    }
    if (candidate?.review && performance.now() >= expires) discard()
    latest.copy(p)
    if (primary !== id) {
      if (candidate?.review && candidate.primary === id && candidate.eye.equals(latest)) {
        clearTimers()
        candidate.review = false
        void pump()
        adopted++
        active?.dispose()
        active = undefined
      } else hide()
      primary = id
    }
    const distance = active ? latest.distanceTo(active.eye) : Infinity
    if (active && distance >= radius(active)) {
      active.dispose()
      active = undefined
    }
    const refresh = !active || distance >= radius(active) / 2
    if (candidate?.review) {
      if (refresh) discard()
    } else if (candidate || staging) {
      const field = staging ?? candidate?.data
      if (
        (active && distance < radius(active) / 4) ||
        (field
          ? latest.distanceTo(field.eye) >= radius(field)
          : latest.distanceTo(candidate!.eye) >= sideMetres / 10)
      )
        discard()
    }
    if (candidate?.data && !candidate.review) {
      staging = mountLight(scene, candidate.data)
      candidate = undefined
    }
    if (staging) {
      if (staging.stage()) {
        active?.dispose()
        active = staging
        staging = undefined
        publications++
        uploadBytes = active.geometryBytes - 140
      } else uploadBytes = stripBytes + (staging.submitted ? 0 : 140)
    }
    active?.draw(latest, camera, height, sunlight, dark)
    if (
      !candidate &&
      !staging &&
      (!active || latest.distanceTo(active.eye) >= radius(active) / 2) &&
      performance.now() >= retry
    )
      begin(latest, id, false)
    return !!active
  }
  function dispose() {
    if (disposed) return
    disposed = true
    lifetime.removeEventListener('abort', dispose)
    hide()
    catalogue = undefined
    local.dispose()
    distant.dispose()
  }
  lifetime.addEventListener('abort', dispose, { once: true })
  return {
    review,
    update,
    dispose,
    hide,
    stats() {
      const textureBytes = (Number(!!active) + Number(!!staging)) * setBytes
      const geometryBytes = (active?.geometryBytes ?? 0) + (staging?.geometryBytes ?? 0)
      const prepared = candidate?.data
      return {
        primary,
        ready: !!active,
        eye: active?.eye,
        stars: active?.count ?? 0,
        review: candidate?.review ? candidate.primary : null,
        adopted,
        publications,
        discarded,
        failed,
        error,
        disposed,
        pending: !!candidate && !prepared,
        prepared: !!prepared,
        stage: staging?.submitted ?? -1,
        textureBytes,
        geometryBytes,
        uploadBytes,
        refreshRadius: active ? radius(active) : 0,
        cpuArrayBudgetBytes:
          textureBytes +
          geometryBytes +
          (running ? scratch : 0) +
          (prepared ? setBytes + prepared.rays.byteLength + prepared.tints.byteLength : 0),
        gas: local.stats(),
        galaxy: distant.stats(),
      }
    },
  }
}
