import {
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  Vector3,
} from 'three/webgpu'
import { materialColor, materialOpacity, uniform, uv, vec3 } from 'three/tsl'
import { bodyRotation, relativeState } from '../core'
import { createAdmission, earthMaps } from './admission'
import { createBelt } from './belt'
import { createCockpit } from './cockpit'
import { createSky, daylight } from './sky'
import { createVehicle } from './vehicle'
import type {
  Belt,
  Body,
  CameraPose,
  Frame,
  Random,
  Session,
  SkyFeed,
  Star,
  Stats,
  WorldFactory,
  WorldVisual,
} from '../core/contracts'

function smooth(low: number, high: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

// Fade a shaded disc over the detailed visual. Its plane is perpendicular
// to the sightline, so even off axis the tangent cone projects correctly.
// Let the opaque interior cover the sphere before dropping the detail draw.
function disc({ color, radius, parentId }: Body) {
  const light = uniform(new Vector3())
  const phase = uniform(0)
  const material = new MeshBasicNodeMaterial({
    color,
    transparent: true,
    depthWrite: false,
  })
  const p = uv().sub(0.5).mul(3)
  const r = p.length()
  const normal = vec3(p, p.dot(p).oneMinus().max(0).sqrt())
  const shade = normal.dot(light).max(0).oneMinus().mul(phase).oneMinus()
  material.colorNode = materialColor.mul(shade)
  material.opacityNode = materialOpacity.mul(
    r.smoothstep(1, r.fwidth().mul(0.65).max(0.001).add(1)).oneMinus(),
  )
  const mesh = new Mesh(new PlaneGeometry(3, 3), material)
  const inverse = new Quaternion()
  return {
    mesh,
    place(offset: Vector3, sun: Vector3, pixels: number, fade: number, focal: number) {
      const distance = offset.length()
      const depth = distance - radius
      mesh.position.copy(offset).multiplyScalar(depth / distance)
      mesh.lookAt(0, 0, 0)
      light.value.copy(sun).applyQuaternion(inverse.copy(mesh.quaternion).invert())
      const resolved = smooth(0, 2.5, pixels)
      phase.value = parentId === null ? 0 : 0.96 * resolved
      material.opacity = fade * (0.22 + 0.78 * resolved)
      // A visibility aid below ~2 px. Only the unresolved point is enlarged.
      const size = pixels + 1.1 * Math.max(0, 1 - pixels / 2.2) ** 2
      mesh.scale.setScalar((depth * size) / focal)
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

interface Detail {
  visual: WorldVisual<Object3D>
  compact: boolean
  loading: boolean
}

interface Entry {
  id: string
  hiddenSince: number
  retryAt: number
  delay: number
  detail?: Detail
  next?: Detail
  point?: ReturnType<typeof disc>
}

const retentionMs = 5000

function retire(detail: Detail) {
  detail.visual.root.removeFromParent()
  detail.visual.dispose()
}

function release(entry: Entry) {
  entry.point?.dispose()
  if (entry.detail) retire(entry.detail)
  if (entry.next) retire(entry.next)
}

export function createViewport(
  scene: Scene,
  camera: PerspectiveCamera,
  factory: WorldFactory<Object3D>,
  debris?: { belt: Belt; random: Random },
  feed?: SkyFeed,
) {
  const entries: Entry[] = []
  const budget = createAdmission(scene, camera)
  // Reserve one 140-byte quad in all trials. At or inside the sphere
  // there is no tangent cone for disc(). Approximate the local horizon
  // with a flat patch two metres below the eye, independent of radius.
  const surface = new Mesh(new PlaneGeometry(2, 2), new MeshBasicNodeMaterial())
  surface.name = 'Temporary surface'
  surface.visible = false
  surface.scale.setScalar(10000)
  scene.add(surface)
  const forward = new Vector3()
  const vehicle = createVehicle(scene)
  let cockpit: ReturnType<typeof createCockpit> | undefined
  const belt = debris && createBelt(scene, camera, debris.belt, debris.random)
  let sky = feed && createSky(scene, feed.random)
  let batch: readonly Star[] | undefined
  let releasedSky: Stats | undefined
  const zero = new Vector3()
  const origin = {
    id: 'origin',
    parent: null as Frame | null,
    position: new Vector3(),
    velocity: zero,
  }
  const eye = { id: 'eye', parent: origin, position: new Vector3(), velocity: zero }
  const offset = new Vector3()
  const sun = new Vector3()
  const relative = { position: offset, velocity: new Vector3() }
  const lighting = { position: sun, velocity: new Vector3() }
  const local = new Vector3()
  const spin = { x: 0, y: 0, z: 0, w: 1 }
  const inverse = new Quaternion()
  let frameId: string | undefined
  let rebases = 0
  let details = 0
  let points = 0
  let tick = 0
  let evictions = 0
  let earthDetail = 'none'
  let lastDeniedBody = ''
  let surfaceFallback = ''
  let surfaceFallbackFrames = 0
  let now = 0

  function prepare(entry: Entry, body: Body, settings: Session['settings'], pixels: number) {
    const preset = settings.preset
    const earth = body.id === 'earth'
    const small = preset === 'low' || preset === 'medium'
    // The 4096 map resolves roughly 652 px/radian at the equator.
    // Keep existing full detail through the fade. Don't promote a
    // returning compact globe until more texels would be visible.
    const threshold = entry.next?.compact === false ? 576 : 652
    const coldReturn = tick > 1 && !entry.detail
    const compact =
      small || (earth && entry.detail?.compact !== false && (coldReturn || pixels < threshold))
    if (entry.next && entry.next.compact !== compact) {
      retire(entry.next)
      delete entry.next
    }
    if (entry.detail?.compact === compact || entry.detail?.loading || now < entry.retryAt) return
    if (!entry.next) {
      const visual = factory(body, compact && !small ? { ...settings, preset: 'medium' } : settings)
      const loading = visual.stats().status === 'loading'
      if (loading && earth) budget.reserve(visual.root, earthMaps(compact))
      scene.add(visual.root)
      // W5 map sets are indivisible. Account for their transfer separately
      // from deferrable orbital meshes, including any missed upload limit.
      const limit = small && entry.detail && !entry.detail.compact ? 'high' : preset
      if (!budget.admit(limit, earth && loading)) {
        retire({ visual, compact, loading })
        lastDeniedBody = body.id
        entry.delay = Math.min(4000, entry.delay ? entry.delay * 2 : 125)
        entry.retryAt = now + entry.delay
        return
      }
      entry.next = { visual, compact, loading }
    }
    if (entry.detail && entry.next.loading) {
      entry.next.visual.root.visible = false
      const status = entry.next.visual.stats().status
      if (status === 'loading') return
      if (status !== 'ready') {
        retire(entry.next)
        delete entry.next
        entry.retryAt = now + 2000
        return
      }
      entry.next.loading = false
      budget.loaded(entry.next.visual.root)
    }
    if (entry.detail) retire(entry.detail)
    entry.detail = entry.next
    entry.delay = entry.retryAt = 0
    delete entry.next
  }

  function update(
    session: Session,
    pose: CameraPose,
    height: number,
    cssHeight = height,
    samples = 0,
    wallMs = performance.now(),
  ) {
    const { sources, time } = session.flight
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
    }
    camera.quaternion.copy(pose.attitude)
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
    tick++
    now = wallMs
    surface.visible = false
    surfaceFallback = ''
    budget.begin(session.settings.preset, Math.round(height * camera.aspect), height, samples)
    const focal = (height / 2) * camera.projectionMatrix.elements[5]
    if (frameId !== pose.frame.id || origin.position.distanceToSquared(pose.position) >= 1e6) {
      frameId = pose.frame.id
      origin.position.copy(pose.position)
      rebases++
    }
    // Represent the residual as its own edge so W1 compensates even
    // across a change of common ancestor. Never retain a borrowed tree.
    eye.position.subVectors(pose.position, origin.position)
    origin.parent = pose.frame
    details = points = 0
    belt?.hide()
    try {
      vehicle.update(session, eye, focal)
      if (sky && feed) {
        const star = sources[0]
        const galaxy = star?.frame.parent
        if (!star || galaxy?.id !== 'galaxy') sky.hide()
        else {
          const next = feed.sample()
          if (next !== batch) {
            sky.setStars(next)
            batch = next
          }
          const primary = session.flight.primary
          relativeState(star.frame, eye, lighting)
          relativeState(primary.frame, eye, relative)
          const sunlight = daylight(star.body, sun, primary.body, offset)
          // Only the sky needs a Sol-relative position. Reuse scratch state
          // before the local body loop, including the residual since rebase.
          relativeState(eye, galaxy, relative)
          sky.update(offset, camera, height, sunlight)
        }
      }
      if (session.view === 'cockpit' && sources.length) {
        if (!cockpit) {
          cockpit = createCockpit(vehicle.material)
          scene.add(cockpit.root)
        }
        cockpit.root.visible = true
        cockpit.update(session, camera, vehicle.down, cssHeight)
      } else if (cockpit) cockpit.root.visible = false
      while (entries.length > sources.length) release(entries.pop()!)
      // A promise may have swapped a material since the last submission.
      // Remove its reservation before trialling any other new roots.
      for (const { detail, next } of entries) {
        if (detail?.loading && detail.visual.stats().status !== 'loading') {
          detail.loading = false
          budget.loaded(detail.visual.root)
        }
        if (next?.loading && next.visual.stats().status !== 'loading')
          budget.loaded(next.visual.root)
      }
      for (let i = 0; i < sources.length; i++) {
        const { body, frame } = sources[i]!
        let entry = entries[i]
        if (entry?.id !== body.id) {
          if (entry) release(entry)
          entry = entries[i] = { id: body.id, hiddenSince: -1, retryAt: 0, delay: 0 }
        }
        relativeState(frame, eye, relative)
        if (belt && body.id === belt.parentId) {
          relativeState(sources[0]!.frame, frame, lighting)
          belt.place(offset, sun, body.mu, time, session.settings.preset, height)
        }
        const distance = offset.length()
        const pixels =
          distance <= body.radius
            ? Infinity
            : (focal * body.radius) / Math.sqrt(distance ** 2 - body.radius ** 2)
        // Test the whole visual against the eye plane. A centre behind
        // the camera can still project a large illuminated limb.
        const extent = Math.max(
          body.rings?.[1] ?? 0,
          body.radius * (body.kind === 'star' ? 2 : 1) + (body.atmosphere?.top ?? 0),
        )
        const behind = forward.dot(offset) < -extent
        // I105 waits for this factory call before issuing another draw,
        // even with a tiny initial drawing buffer.
        const opening =
          tick === 1 &&
          body.id === 'earth' &&
          session.flight.primary.body.id === body.id &&
          distance < 2 * body.radius
        let blend = 1 - smooth(3, 10, pixels)
        if (!entry.detail && pixels <= 4) blend = 1
        if ((!behind && blend < 1) || opening) {
          entry.hiddenSince = -1
          prepare(entry, body, session.settings, pixels)
          if (!entry.detail) {
            if (distance - body.radius <= camera.near) {
              if (entry.point) entry.point.mesh.visible = false
              // Prefer the primary if more than one sphere contains the eye.
              if (!surface.visible || body.id === session.flight.primary.body.id) {
                surface.visible = true
                surfaceFallback = body.id
                if (distance > 0) surface.position.copy(offset).setLength(2)
                else surface.position.set(0, -2, 0).applyQuaternion(camera.quaternion)
                surface.lookAt(0, 0, 0)
                surface.material.color.setHex(body.color)
              }
              continue
            }
            blend = 1
          }
        } else {
          if (entry.hiddenSince < 0) entry.hiddenSince = now
          const downgrade =
            session.settings.preset === 'low' || session.settings.preset === 'medium'
          const expired = now - entry.hiddenSince >= retentionMs
          if (entry.next && (expired || downgrade)) {
            retire(entry.next)
            delete entry.next
          }
          if (entry.detail && (expired || (downgrade && !entry.detail.compact))) {
            retire(entry.detail)
            delete entry.detail
            evictions++
          }
        }
        if (entry.detail) entry.detail.visual.root.visible = !behind && blend < 1
        if (behind) {
          if (entry.point) entry.point.mesh.visible = false
          continue
        }
        if (body.parentId === null) sun.set(0, 0, 1)
        else {
          relativeState(sources[0]!.frame, frame, lighting)
          sun.normalize()
        }
        if (blend > 0) {
          if (!entry.point) {
            entry.point = disc(body)
            scene.add(entry.point.mesh)
          }
          entry.point.place(offset, sun, pixels, blend, focal)
          points++
        }
        if (entry.point) entry.point.mesh.visible = blend > 0
        if (blend < 1 && entry.detail) {
          const { root } = entry.detail.visual
          root.position.copy(offset)
          bodyRotation(body, time, spin)
          root.quaternion.copy(spin)
          inverse.copy(root.quaternion).invert()
          local.copy(offset).negate().applyQuaternion(inverse)
          entry.detail.visual.update(local, sun.applyQuaternion(inverse), time)
          details++
        }
      }
      if (surface.visible) surfaceFallbackFrames++
      let overlap = 0
      earthDetail = 'none'
      for (const entry of entries) {
        if (entry.id !== 'earth' || !entry.detail) continue
        earthDetail = entry.detail.compact ? 'compact' : 'full'
        if (entry.next) overlap = earthMaps(true) + earthMaps(false)
      }
      budget.finish(overlap)
    } finally {
      origin.parent = null
    }
  }
  return {
    update,
    resize(height: number) {
      budget.resize(Math.round(height * camera.aspect), height)
      sky?.resize(camera, height)
    },
    stats: () => ({
      rebases,
      details,
      points,
      evictions,
      retentionMs,
      lastDeniedBody,
      surfaceFallback,
      surfaceFallbackFrames,
      retryingDetails: entries.filter((entry) => entry.retryAt > now).length,
      earthDetail,
      retainedDetails: entries.filter((entry) => entry.detail).length,
      ...budget.stats(),
      ...vehicle.stats(),
      cockpit: false,
      cockpitGeometryBytes: 0,
      cockpitTextureBytes: 0,
      ...cockpit?.stats(),
      ...belt?.stats(),
      ...(sky?.stats() ?? releasedSky),
    }),
    dispose() {
      if (sky) {
        sky.dispose()
        releasedSky = sky.stats()
        sky = batch = feed = undefined
      }
      belt?.dispose()
      cockpit?.dispose()
      cockpit = undefined
      vehicle.dispose()
      surface.removeFromParent()
      surface.geometry.dispose()
      surface.material.dispose()
      surfaceFallback = ''
      points = details = 0
      earthDetail = 'none'
      while (entries.length) release(entries.pop()!)
      budget.dispose()
    },
  }
}
