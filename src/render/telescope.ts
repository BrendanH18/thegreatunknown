import { Vector3, type WebGPURenderer } from 'three/webgpu'
import { createRandom } from '../core'
import type { Vec3, Voyage } from '../core/contracts'
import { createLens, type Telescope } from '../planet/lens'
import { lensSky } from '../planet/lensSky'
import { createExceptionalRoutes } from '../universe/exceptionalRoutes'

const digest = '2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6'
const labels = {
  dark: 'Predicted stellar light · unlit hole',
  deep: 'Predicted stellar light · 64× display gain · unlit hole',
  illustration: 'Illustration · synthetic emitting disc · 1× display gain',
}
export type TelescopeView = {
  span: number // vertical extent and tangent-plane aim in Schwarzschild radii
  x: number
  y: number
  grade?: keyof typeof labels
  seconds?: number // illustrative disc only
}

// Conservative rectangle inside C1303's b <= 32 cut. No clipped corner rays.
export function slewLimits(aspect: number, span: number, out = { maxSpan: 0, aimRadius: 0 }) {
  const maxSpan = 62 / Math.hypot(aspect, 1)
  if (!(aspect > 0 && span >= 0.1 && span <= maxSpan)) throw RangeError('Invalid telescope zoom')
  out.maxSpan = maxSpan
  out.aimRadius = 31.9 - span * 0.5 * Math.hypot(aspect, 1)
  return out
}

// One isolated, initialized renderer and Voyage per panel. Root aborts
// lifetime on loss, replacement or closure and retains both owners.
export function createTelescope(
  renderer: WebGPURenderer,
  voyage: Voyage,
  seed: number,
  v1: Float32Array,
  pole: Readonly<Vec3>,
  lifetime: AbortSignal,
  transfer?: Float32Array,
) {
  lifetime.throwIfAborted()
  const axis = new Vector3().copy(pole)
  if (!(Math.abs(axis.lengthSq() - 1) < 1e-10) || v1.length !== 2048 * 258)
    throw RangeError('Invalid disc normal or transfer size')
  const routes = createExceptionalRoutes(voyage, seed)
  const table = v1.slice()
  const verified = crypto.subtle
    .digest('SHA-256', table)
    .then(
      (hash) =>
        Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('') ===
        digest,
    )
  let pending: AbortController | undefined
  let active: ReturnType<typeof stage> | undefined
  let disposed = false
  let revision = 0
  let peak = 0

  function stage(
    route: NonNullable<Awaited<ReturnType<typeof routes.select>>>,
    field: Awaited<ReturnType<typeof lensSky>>,
    tier: 'detail' | 'compact',
    observer: Vec3,
    eye: Vec3,
    start: number,
    sampleMs: number,
    sourceMs: number,
  ) {
    const rs = route.profile.schwarzschildRadius
    const distance = route.observation!.primaryDistance / rs
    const camera: Telescope = {
      observer,
      pole: axis,
      up: { x: 0, y: 0, z: 1 },
      aimX: 0,
      aimY: 0,
      verticalFov: 0,
      exposure: 1,
      time: 0,
      mode: 'unlit',
    }
    const lens = createLens(renderer, rs, table, createRandom(seed), tier, field.texture, transfer)
    const proof = Object.freeze({
      revision,
      route,
      eye: Object.freeze(eye),
      digest,
      tier,
      source: field.proof,
      sampleMs,
      sourceMs,
      prepareMs: performance.now() - start,
    })
    return {
      proof,
      lens,
      camera,
      distance,
      release() {
        lens.dispose()
        field.texture.dispose()
      },
    }
  }
  async function prepare(
    id: string,
    epoch: number,
    tier: 'detail' | 'compact',
    signal?: AbortSignal,
  ) {
    if (disposed) throw new DOMException('Telescope closed', 'AbortError')
    signal?.throwIfAborted()
    if (tier !== 'detail' && tier !== 'compact') throw RangeError('Unknown lens resolution')
    pending?.abort()
    revision++
    const request = (pending = new AbortController())
    const current = signal ? AbortSignal.any([signal, request.signal]) : request.signal
    const start = performance.now()
    try {
      if (!(await verified)) throw RangeError('Incorrect C1303 transfer')
      current.throwIfAborted()
      const route = await routes.select(
        { mode: voyage.authority.mode, seed, generatorVersion: 1, id },
        epoch,
        current,
      )
      current.throwIfAborted()
      if (
        !route?.observation ||
        !route.arrival ||
        route.blocked ||
        route.system.star.spectralClass !== 'BH' ||
        route.observation.frameId !== id ||
        route.profile.thermalWatts !== 0 ||
        route.profile.windWatts !== 0
      )
        throw RangeError('No unlit black hole observation at this address')
      const observer = route.observation.state.position
      const eye = new Vector3().copy(route.system.star.position).add(observer)
      const before = performance.now()
      const stars = await voyage.sample(eye, id, current)
      current.throwIfAborted()
      const sampled = performance.now()
      const field = await lensSky(stars, eye, id, tier, current)
      try {
        current.throwIfAborted()
        const next = stage(
          route,
          field,
          tier,
          observer,
          eye,
          start,
          sampled - before,
          performance.now() - sampled,
        )
        active?.release()
        active = next
        return next.proof
      } catch (error) {
        field.texture.dispose()
        throw error
      }
    } finally {
      if (request === pending) pending = undefined
    }
  }
  const limits = { maxSpan: 0, aimRadius: 0 }
  function draw(proof: ReturnType<typeof stage>['proof'], view: TelescopeView) {
    if (!active || active.proof !== proof) throw Error('Stale telescope view')
    const { lens, camera, distance } = active
    const { width, height } = renderer.domElement
    // Low reserves 48 MiB for targets. Leave room for the renderer's
    // presentation surface alongside the mipmapped RGBA16F lens.
    if (proof.tier === 'compact' && width * height > 1600 * 900)
      throw RangeError('Reduce the compact canvas to 1,440,000 pixels or less')
    const { span, x, y, grade = 'dark', seconds = 0 } = view
    const { aimRadius } = slewLimits(width / height, span, limits)
    if (!(Math.hypot(x, y) <= aimRadius && Object.hasOwn(labels, grade)))
      throw RangeError('Invalid aim or grade')
    camera.aimX = Math.atan(x / distance)
    camera.aimY = Math.atan(y / distance)
    camera.verticalFov = (360 / Math.PI) * Math.atan((span * 0.5) / distance)
    camera.mode = grade === 'illustration' ? 'disc' : 'unlit'
    camera.time = grade === 'illustration' ? seconds : 0
    camera.exposure = grade === 'deep' ? 64 : 1
    lens.render(camera)
    peak = Math.max(peak, lens.stats().bytes + proof.source.bytes)
    return labels[grade]
  }
  function dispose() {
    disposed = true
    lifetime.removeEventListener('abort', dispose)
    pending?.abort()
    pending = undefined
    routes.dispose()
    active?.release()
    active = undefined
  }
  lifetime.addEventListener('abort', dispose, { once: true })
  return {
    prepare,
    draw,
    dispose,
    stats() {
      const lens = active?.lens.stats()
      return {
        revision,
        pending: !!pending,
        disposed,
        peak,
        lens,
        bytes: lens?.bytes ? lens.bytes + active!.proof.source.bytes : 0,
      }
    },
  }
}
