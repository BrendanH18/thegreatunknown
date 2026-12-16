import { Mesh, PlaneGeometry, Quaternion, Vector3, type Texture } from 'three/webgpu'
import { relativeState } from '../core/frames'
import type { Body, EarthMaps } from '../core/contracts'
import { createTerrainPose, type TerrainSample } from './ground/view'
import { earthRadius } from './ground/earth'
import { validEarthMaps } from './earthMaps'
import type { CoastMaps } from './coast'
import { profile } from './scattering/tables'
import type { preparedScattering } from './scattering'
import { sunsetMaterial } from '../../shaders/planet/sunset'

export interface SunsetOptions {
  cloudDepth?: boolean
  strata?: Texture
}

export interface SunsetMaps {
  strata?: Texture
  earth: EarthMaps<Texture>
  coast: CoastMaps
  tables: Pick<ReturnType<typeof preparedScattering>, 'direct' | 'diffuse'>
}

// W2 supplies one generation of prewarmed, immutable loans. Invalidate on
// replacement or device loss. Drain any compile before releasing the loans.
export function createSunset(
  body: Body,
  width: 4096 | 8192,
  input: { [K in keyof Omit<SunsetMaps, 'strata'>]: Promise<SunsetMaps[K]> },
  lifetime: AbortSignal,
  // The default remains the self-contained C1905 black-space control.
  compose?: (shader: ReturnType<typeof sunsetMaterial>, maps: SunsetMaps) => void,
  options?: SunsetOptions,
) {
  const depth = options?.cloudDepth === true
  const strata = options?.strata
  const p = profile(body)
  if (body.id !== 'earth' || !(Math.abs(p.radius - earthRadius) < 1e-7))
    throw RangeError('Earth only')
  const pose = createTerrainPose(body)
  const cameraRotation = new Quaternion()
  const light = { position: new Vector3(), velocity: new Vector3() }
  const cancel = new AbortController()
  const { signal } = cancel
  let live: ReturnType<typeof build> | undefined
  function build(maps: SunsetMaps) {
    if (!validEarthMaps(maps.earth, width)) throw Error('Incompatible Earth maps')
    const u = sunsetMaterial(p, maps, depth)
    compose?.(u, maps)
    const root = Object.assign(new Mesh(new PlaneGeometry(2, 2), u.material), {
      solar: { preview: u.preview, angular: u.angular, right: u.right },
    })
    root.frustumCulled = false
    root.visible = false
    let time = 0
    function update(frame: TerrainSample) {
      signal.throwIfAborted()
      root.visible = false
      const { camera, source, primary } = frame
      pose.update(frame)
      const { position, direction, verticalFov, aspect } = pose.view
      const height = position.length() - p.radius
      relativeState(source, primary, light)
      const distance = light.position.length()
      if (
        source.id !== 'sun' ||
        !(
          distance > 1.4e11 &&
          distance < 1.6e11 &&
          height >= 0.1 &&
          height <= 4 * p.radius &&
          verticalFov > 0 &&
          verticalFov < 150 &&
          aspect > 0 &&
          Number.isFinite(aspect) &&
          Number.isFinite(direction.lengthSq())
        ) ||
        camera.view?.enabled ||
        camera.filmOffset !== 0
      )
        throw RangeError('Invalid sunset pose')
      const scale = Math.tan((verticalFov * Math.PI) / 360)
      time = frame.time
      if (depth) u.motion.update(time)
      u.rolling.value.set(
        (position.x / 64) % 4096,
        (position.y / 64) % 4096,
        (position.z / 64) % 4096,
      )
      u.origin.value.set(position.x % 4096, position.y % 4096, position.z % 4096)
      u.height.value = height
      u.axis.value.copy(position).normalize()
      u.forward.value.copy(direction)
      camera.getWorldQuaternion(cameraRotation).premultiply(pose.spin.invert())
      u.right.value.set(aspect * scale, 0, 0).applyQuaternion(cameraRotation)
      u.up.value.set(0, scale, 0).applyQuaternion(cameraRotation)
      u.sun.value.copy(pose.sun)
      u.angular.value = 695700000 / distance
      u.flux.value = (149597870700 / distance) ** 2
      root.visible = true
    }
    return {
      root,
      update,
      // Matched clear-air control. Toggle shadow and both path segments together.
      clearAir(clear: boolean) {
        signal.throwIfAborted()
        u.clouds.value = clear ? 0 : 1
      },
      stats: () => ({
        time,
        height: u.height.value,
        flux: u.flux.value,
        elevation: Math.asin(Math.min(1, Math.max(-1, u.axis.value.dot(u.sun.value)))),
        visible: root.visible,
        borrowed: signal.aborted ? 0 : strata ? 8 : 7,
        geometryBytes: signal.aborted ? 0 : 140,
      }),
    }
  }
  function dispose() {
    if (signal.aborted) return
    lifetime.removeEventListener('abort', dispose)
    cancel.abort()
    if (live) {
      live.root.visible = false
      live.root.removeFromParent()
      live.root.geometry.dispose()
      live.root.material.dispose()
      live = undefined
    }
  }
  lifetime.addEventListener('abort', dispose, { once: true })
  if (lifetime.aborted) dispose()
  const aborted = new Promise<never>((_, reject) => {
    const stop = () => reject(signal.reason)
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
  })
  const ready = Promise.race([aborted, Promise.all([input.earth, input.coast, input.tables])])
    .then(([earth, coast, tables]) => {
      signal.throwIfAborted()
      live = build({ earth, coast, tables, ...(strata && { strata }) })
    })
    .catch((error: unknown) => {
      dispose()
      throw error
    })
  return { ready, current: () => live, dispose }
}
