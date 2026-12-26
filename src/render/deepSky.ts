import { type PerspectiveCamera, type Scene, Vector3 } from 'three/webgpu'
import type { Star, Vec3, Voyage } from '../core/contracts'
import { createGalacticLight } from '../universe/galacticLight'
import { createNebulaWindow } from '../universe/nebulaWindow'
import { prepareBoundary } from '../universe/skyBoundary'
import { sideMetres } from '../universe/starSchema'
import {
  mountLight,
  prepareLight,
  type PreparedLight,
  setBytes,
  stripBytes,
  maxPoints,
} from './deepSkySet'

// C1703's conservative 0.0038 ly travel threshold dominates C1803's
// parsec, and is at most 1% of the minimum knot radius. Refresh early,
// retaining at most one still-valid incumbent.
const tolerance = sideMetres * 0.00038
type Report = Readonly<Awaited<ReturnType<typeof prepareBoundary>>['boundary']>
type Light = ReturnType<typeof mountLight> & { boundary?: Report }
type Candidate = PreparedLight & { boundary?: Report }
function radius(set: Pick<PreparedLight, 'nearest'>) {
  return Math.min(tolerance, set.nearest / 32)
}

/** Borrow the Voyage and its exclusive sample slot. Abort lifetime on
 * renderer loss, before retiring the Voyage. */
export function createDeepSky(
  scene: Scene,
  voyage: Voyage,
  lifetime: AbortSignal,
  options?: { readonly catalogueBoundary: true },
) {
  lifetime.throwIfAborted()
  const extend = options?.catalogueBoundary === true
  let catalogue: readonly Star[] | undefined
  const local = createNebulaWindow(voyage)
  const distant = createGalacticLight()
  const latest = new Vector3()
  let active: Light | undefined, staging: Light | undefined, prepared: Candidate | undefined
  let pending: AbortController | undefined
  const requested = new Vector3()
  let primary = '',
    disposed = false,
    retryAt = 0,
    failed = 0,
    discarded = 0,
    publications = 0
  let error = '',
    bytes = 0,
    adapted = false
  let peakTexture = 0,
    peakGeometry = 0
  function obsolete() {
    if (pending || prepared || staging) discarded++
    pending?.abort()
    pending = prepared = undefined
    staging?.dispose()
    staging = undefined
    retryAt = 0
  }
  function reset() {
    obsolete()
    active?.dispose()
    active = undefined
    bytes = 0
    error = ''
  }
  async function load(id: string) {
    const controller = (pending = new AbortController())
    const signal = controller.signal
    const eye = requested.copy(latest).clone()
    try {
      // Serialize the two users of the cell FIFO. The continuum worker is independent.
      const [[gas, batch], galaxy] = await Promise.all([
        local.request(eye, signal).then(async (p) => {
          signal.throwIfAborted()
          return [p, await voyage.sample(eye, id, signal)] as const
        }),
        distant.request(eye, 512, signal),
      ])
      signal.throwIfAborted()
      if (latest.distanceTo(eye) >= tolerance) {
        discarded++
        return
      }
      let next: Candidate
      if (extend) {
        // Keep the projection only after validation. A failed or retired
        // lookup must not poison retries or supply an empty fallback sky.
        const rows = catalogue ?? (await voyage.catalogue(signal))
        signal.throwIfAborted()
        const result = await prepareBoundary(
          {
            seed: voyage.authority.seed,
            eye,
            primary: id,
            local: gas,
            distant: galaxy,
            sample: batch,
            catalogue: rows,
          },
          prepareLight,
          signal,
        )
        signal.throwIfAborted()
        catalogue = rows
        // The suffix ID list is for offline diagnostics, not the live mesh.
        const { strips, rays, tints, count, outside, nearest, boundary } = result
        next = {
          strips,
          rays,
          tints,
          count,
          outside,
          nearest,
          eye: gas.eye,
          primary: id,
          boundary: Object.freeze(boundary),
        }
      } else next = await prepareLight(gas, galaxy, batch, id, signal)
      signal.throwIfAborted()
      if (latest.distanceTo(eye) >= radius(next)) {
        discarded++
        return
      }
      prepared = next
      error = ''
    } catch (reason) {
      if (signal.aborted) return
      controller.abort()
      failed++
      error = String(reason)
      retryAt = performance.now() + 500
    } finally {
      if (pending === controller) pending = undefined
    }
  }
  function update(
    eye: Readonly<Vec3>,
    starId: string,
    camera: PerspectiveCamera,
    height: number,
    sunlight: number,
    darkAdapted = false,
    daylightWeight = 0,
  ) {
    if (disposed) return
    if (extend && !(Number.isFinite(eye.x) && Number.isFinite(eye.y) && Number.isFinite(eye.z))) {
      reset()
      error = 'Invalid sky observer'
      return
    }
    bytes = 0
    adapted = darkAdapted
    latest.copy(eye)
    if (primary !== starId) {
      reset()
      primary = starId
    }
    if (active && latest.distanceTo(active.eye) >= radius(active)) {
      active.dispose()
      active = undefined
    }
    const candidate = staging ?? prepared
    // Coalesce travel during a request. A jump invalidates it immediately.
    if (
      (pending && latest.distanceTo(requested) >= sideMetres / 10) ||
      (active && (candidate || pending) && latest.distanceTo(active.eye) < radius(active) / 4) ||
      (candidate && latest.distanceTo(candidate.eye) >= radius(candidate))
    )
      obsolete()
    if (prepared) {
      staging = mountLight(scene, prepared)
      if (prepared.boundary) staging.boundary = prepared.boundary
      prepared = undefined
      peakTexture = Math.max(peakTexture, (active ? 2 : 1) * setBytes)
      peakGeometry = Math.max(peakGeometry, (active?.geometryBytes ?? 0) + staging.geometryBytes)
    }
    if (staging) {
      if (staging.stage()) {
        active?.dispose()
        active = staging
        staging = undefined
        publications++
        bytes = active.geometryBytes - 140
      } else bytes = stripBytes + (staging.submitted === 0 ? 140 : 0)
    }
    active?.draw(latest, camera, height, sunlight, adapted, daylightWeight)
    if (
      !pending &&
      !staging &&
      (!active || latest.distanceTo(active.eye) >= radius(active) / 2) &&
      performance.now() >= retryAt
    )
      void load(starId)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    lifetime.removeEventListener('abort', dispose)
    reset()
    catalogue = undefined
    local.dispose()
    distant.dispose()
  }
  lifetime.addEventListener('abort', dispose, { once: true })
  return {
    update,
    hide: reset,
    dispose,
    stats: () => ({
      label: adapted ? 'Dark-adapted · diffuse ×8' : 'Unenhanced',
      ready: !!active,
      primary,
      eye: active?.eye,
      stars: active?.count ?? 0,
      ...(extend && {
        catalogueRows: catalogue?.length ?? 0,
        boundary: active?.boundary ?? null,
        refreshRadius: active ? radius(active) : 0,
      }),
      outside: active?.outside ?? 0,
      pending: !!pending,
      prepared: !!prepared,
      stage: staging?.submitted ?? -1,
      publications,
      discarded,
      failed,
      error,
      disposed,
      textureBytes: (Number(!!active) + Number(!!staging)) * setBytes,
      geometryBytes: (active?.geometryBytes ?? 0) + (staging?.geometryBytes ?? 0),
      // Backing arrays, including retained CPU copies. During preparation
      // reserve two RGBA32F packets, all strips and a full stellar batch.
      cpuArrayBudgetBytes:
        (active ? setBytes + active.geometryBytes : 0) +
        (staging ? setBytes + staging.geometryBytes : 0) +
        (pending ? 2 * 512 * 256 * 16 + setBytes + maxPoints * 32 : 0) +
        // Substitution field, base point arrays and two f64 quadrature vectors.
        (pending && extend ? 512 * 256 * 16 + maxPoints * 32 + 64 : 0) +
        (prepared ? setBytes + prepared.rays.byteLength + prepared.tints.byteLength : 0),
      peakTexture,
      peakGeometry,
      uploadBytes: bytes,
      gas: local.stats(),
      galaxy: distant.stats(),
    }),
  }
}
