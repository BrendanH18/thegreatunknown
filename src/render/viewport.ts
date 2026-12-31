import {
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  type Texture,
  type WebGPURenderer,
  Vector3,
} from 'three/webgpu'
import { materialColor, materialOpacity, uniform, uv, vec3 } from 'three/tsl'
import { bodyRotation, relativeState } from '../core'
import { createAdmission, earthBuffers, earthMaps } from './admission'
import type { EarthStream } from './uploads/earth'
import type { GraphicsTicket } from './reservations'
import { createBelt } from './belt'
import { createCockpit } from './cockpit'
import { createSky } from './sky'
import { bodyTint } from './skyColour'
import { createLightMeter, createStarlight } from './starlight'
import { createStation } from './station'
import { createVehicle } from './vehicle'
import type { createLandingView } from './landingView'
import { hasFlightGround } from '../planet/flightGround'
import { OrbitalSurface } from '../planet/orbitalDetail'
import { createSurfacePass, type SurfaceSource, type SurfaceVisit } from './surfacePass'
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
  MappedWorldFactory,
  WorldVisual,
} from '../core/contracts'

function smooth(low: number, high: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

// Fade a shaded disc over the detailed visual. Its plane is perpendicular
// to the sightline, so even off axis the tangent cone projects correctly.
// Let the opaque interior cover the sphere before dropping the detail draw.
function disc(body: Body, camera: PerspectiveCamera, forward: Vector3) {
  const { radius, parentId } = body
  const star = body.kind === 'star'
  const light = uniform(new Vector3())
  const phase = uniform(0)
  const material = new MeshBasicNodeMaterial({
    color: bodyTint(body),
    transparent: true,
    depthWrite: false,
  })
  const p = uv().sub(0.5).mul(3)
  const r = p.length()
  const normal = vec3(p, p.dot(p).oneMinus().max(0).sqrt())
  const shade = normal.dot(light).max(0).oneMinus().mul(phase).oneMinus()
  material.colorNode = star ? materialColor.mul(normal.z.mul(9).add(7)) : materialColor.mul(shade)
  material.opacityNode = materialOpacity.mul(
    r.smoothstep(1, r.fwidth().mul(0.65).max(0.001).add(1)).oneMinus(),
  )
  const mesh = new Mesh(new PlaneGeometry(3, 3), material)
  mesh.name = 'Disc ' + body.id
  const inverse = new Quaternion()
  return {
    mesh,
    place(offset: Vector3, sun: Vector3, pixels: number, fade: number, focal: number) {
      const distance = offset.length()
      // A wide companion can lie beyond the far plane. Only compress
      // display depth, retaining the measured bearing and angular size.
      const depth = star ? Math.min(distance - radius, camera.far * 0.98) : distance - radius
      mesh.position.copy(offset).multiplyScalar(depth / distance)
      // Angular radii stretch by sec²(theta) toward a wide frame's
      // edge. The visibility aid for an unresolved speck belongs in
      // screen pixels. Blend back to the physical tangent plane once
      // the projected disc is large enough to see on its own.
      const cosine = Math.min(1, Math.max(0, forward.dot(offset) / distance))
      const projected = pixels / Math.max(1e-12, cosine * cosine)
      const physical = smooth(0.5, 2.2, projected)
      if (physical === 0) mesh.quaternion.copy(camera.quaternion)
      else {
        mesh.lookAt(0, 0, 0)
        if (physical < 1) mesh.quaternion.slerp(camera.quaternion, 1 - physical)
      }
      light.value.copy(sun).applyQuaternion(inverse.copy(mesh.quaternion).invert())
      const resolved = smooth(0, 2.5, pixels)
      phase.value = parentId === null ? 0 : 0.96 * resolved
      material.opacity = star ? fade : fade * (0.22 + 0.78 * resolved)
      const aid = (star ? 1.65 : 1.1) * Math.max(0, 1 - projected / 2.2) ** 2
      const size =
        physical === 1 ? pixels : (projected + aid) * cosine * (1 - physical * (1 - cosine))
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
  day?: Texture
  tail: 'preview' | 'distant' | undefined
  owner?: SurfaceVisit
  visual: WorldVisual<Object3D>
  compact: boolean
  loading: boolean
  lease?: ReturnType<EarthStream['acquire']> | undefined
  buffers?: ReturnType<typeof earthBuffers>
}

interface Entry {
  target: boolean
  approach?: boolean
  id: string
  offset: Vector3
  pixels: number
  behind: boolean
  blend: number
  hiddenSince: number
  retryAt: number
  delay: number
  detail?: Detail
  next?: Detail
  point?: ReturnType<typeof disc>
  glare?: ReturnType<typeof createStarlight>
}

const retentionMs = 5000

function retire(detail: Detail) {
  if (detail.owner) detail.owner.release()
  else {
    detail.visual.root.removeFromParent()
    detail.visual.dispose()
  }
  detail.buffers?.dispose()
  detail.lease?.release()
}

function release(entry: Entry) {
  entry.glare?.dispose()
  entry.point?.dispose()
  if (entry.detail) retire(entry.detail)
  if (entry.next) retire(entry.next)
}

export function createViewport(
  scene: Scene,
  camera: PerspectiveCamera,
  factory: MappedWorldFactory<Object3D, Texture>,
  debris?: { belt: Belt; random: Random },
  feed?: SkyFeed,
  gpu?: WebGPURenderer,
  stream?: EarthStream,
  source?: SurfaceSource,
  ticket?: GraphicsTicket,
) {
  const entries: Entry[] = []
  // Trials may be denied or cancelled while an earlier globe stays
  // visible. Only the committed detail owns the flight's Earth readings.
  function earth() {
    return entries.find((entry) => entry.id === 'earth')?.detail?.visual
  }
  const meter = createLightMeter()
  const select = typeof source === 'function' ? source : undefined
  let pass = typeof source === 'function' ? undefined : source
  let visit = pass && gpu && createSurfacePass(pass, scene, camera, gpu)
  let selected: Body | undefined
  const budget = createAdmission(scene, camera, stream, visit, ticket, gpu)
  // Reserve one 140-byte quad in all trials. At or inside the sphere
  // there is no tangent cone for disc(). Approximate the local horizon
  // with a flat patch two metres below the eye, independent of radius.
  const surface = new Mesh(new PlaneGeometry(2, 2), new MeshBasicNodeMaterial())
  surface.name = 'Temporary surface'
  surface.visible = false
  surface.scale.setScalar(10000)
  scene.add(surface)
  const forward = new Vector3()
  const vehicle = createVehicle(scene, pass?.vehicle, !!ticket && !!gpu)
  let station: ReturnType<typeof createStation> | undefined
  let landing: ReturnType<typeof createLandingView> | undefined
  let retryLanding = 0
  let cockpit: ReturnType<typeof createCockpit> | undefined
  const belt = debris && createBelt(scene, camera, debris.belt, debris.random)
  let sky = feed && createSky(scene, feed.random)
  let batch: readonly Star[] | undefined
  let backdrop: Float32Array | undefined
  let skyPrimary: string | undefined
  let skyCompanion: string | undefined
  let releasedSky: Stats | undefined
  const zero = new Vector3()
  const origin = {
    id: 'origin',
    parent: null as Frame | null,
    position: new Vector3(),
    velocity: zero,
  }
  const eye = {
    id: 'eye',
    parent: origin,
    position: new Vector3(),
    velocity: visit?.velocity ?? zero,
  }
  const offset = new Vector3()
  const sun = new Vector3()
  const relative = { position: offset, velocity: new Vector3() }
  const lighting = { position: sun, velocity: new Vector3() }
  const local = new Vector3()
  const spin = { x: 0, y: 0, z: 0, w: 1 }
  const inverse = new Quaternion()
  let frameId: string | undefined
  const eyeRotation = new Quaternion()
  const sides = [new Vector3(), new Vector3(), new Vector3(), new Vector3()] as const
  let rebases = 0
  let details = 0
  let points = 0
  let tick = 0
  let evictions = 0
  let earthDetail = 'none'
  let earthPromoting = false
  let pausedMapTransfers = 0
  let compactEarth: Detail | undefined
  let nextRetirement = Infinity
  let lastDeniedBody = ''
  let surfaceFallback = ''
  let surfaceFallbackFrames = 0
  let now = 0
  let surfacePreset: Session['settings']['preset'] = 'low'

  function admitSurface() {
    return budget.admit(surfacePreset, false, relieve)
  }

  function resetRetries() {
    for (const entry of entries) entry.retryAt = entry.delay = 0
  }

  function releaseCompactEarth() {
    if (!compactEarth) return
    retire(compactEarth)
    compactEarth = undefined
  }

  function evict(entry: Entry) {
    if (entry.next) {
      retire(entry.next)
      delete entry.next
    }
    if (entry.detail) {
      retire(entry.detail)
      delete entry.detail
      evictions++
    }
    resetRetries()
  }

  function approach(body: Body | undefined) {
    if (!select || !gpu || selected === body) return
    // Release the old cut before asking the common lane for another body.
    // Detached writers remain charged to the queue until they finish.
    if (visit) {
      for (const entry of entries) {
        if (entry.detail?.owner === visit) evict(entry)
        entry.approach = false
      }
      visit.dispose()
    }
    pass = body && select(body)
    selected = pass?.body
    if (pass && (pass.body !== body || pass.incumbent || pass.vehicle))
      throw Error('Invalid flight terrain owner')
    visit = pass && createSurfacePass(pass, scene, camera, gpu)
    eye.velocity = visit?.velocity ?? zero
    budget.setSurface(visit)
  }

  function relieve() {
    let oldest: Entry | undefined
    for (const entry of entries) {
      if (entry.hiddenSince < 0 || !(entry.detail || entry.next)) continue
      if (!oldest || entry.hiddenSince < oldest.hiddenSince) oldest = entry
    }
    if (!oldest) return false
    evict(oldest)
    return true
  }

  function prepare(entry: Entry, body: Body, session: Session) {
    // Never trade a complete cut for a different tessellation of the
    // fallback globe during a preset change.
    if (entry.detail?.owner) return
    const { pixels } = entry
    const { settings } = session
    const preset = settings.preset
    const earth = body.id === 'earth'
    // Even the 512-wide cloud tail resolves 81 texels/radian. A small
    // secondary Earth (e.g. from the Moon) can keep all three mip tails
    // after adoption. Start promotion early and never discard a sharper
    // set on zoom-out. Always prepare the primary at normal resolution.
    const distant =
      earth &&
      !!stream &&
      session.flight.primary.body.id !== 'earth' &&
      (!entry.detail || !!entry.detail.tail) &&
      pixels <= (entry.next && !entry.next.tail ? 48 : 64)
    const tail = distant ? 'distant' : earth && ticket?.preview ? 'preview' : undefined
    const small = preset === 'low' || preset === 'medium'
    // The 4096 map resolves roughly 652 px/radian at the equator.
    // Keep existing full detail through the fade. Don't promote a
    // returning compact globe until more texels would be visible.
    const threshold = entry.next?.compact === false ? 576 : 652
    const coldReturn = (!!stream || tick > 1) && !entry.detail
    const compact =
      small ||
      !!ticket?.preview ||
      !!tail ||
      !!entry.detail?.tail ||
      (earth &&
        (stream?.fullSupported === false ||
          (entry.detail?.compact !== false && (coldReturn || pixels < threshold))))
    if (entry.next && (entry.next.compact !== compact || entry.next.tail !== tail)) {
      retire(entry.next)
      delete entry.next
      resetRetries()
    }
    if (
      (entry.detail?.compact === compact && entry.detail.tail === tail) ||
      entry.detail?.loading ||
      now < entry.retryAt
    )
      return
    if (!entry.next) {
      const lease = earth ? stream?.acquire(compact, !!tail) : undefined
      let visual
      try {
        visual = factory(
          body,
          compact && !small ? { ...settings, preset: 'medium' } : settings,
          lease?.ready,
          tail && lease ? 'mip-tail' : undefined,
        )
      } catch (error) {
        lease?.release()
        throw error
      }
      const loading = visual.stats().status === 'loading'
      if (loading && earth && !lease) budget.reserve(visual.root, earthMaps(compact))
      const trial: Detail = { visual, compact, tail, loading, lease }
      if (select?.landing && lease)
        void lease.ready.then(
          ({ day }) => {
            trial.day = day
          },
          () => {},
        )
      const hidden = entry.behind || entry.blend === 1
      if (earth && gpu && (tick > 1 || hidden) && (stream || !loading)) {
        trial.buffers = earthBuffers(visual.root, gpu)
        visual.root.visible = false
      }
      scene.add(visual.root)
      // Keep the larger storage allowance during a downgrade. Only the
      // legacy W5 loader can submit indivisible base levels.
      const limit = small && entry.detail?.compact === false ? 'high' : preset
      if (!budget.admit(limit, earth && loading && !lease, relieve)) {
        retire(trial)
        lastDeniedBody = body.id
        entry.delay = Math.min(4000, entry.delay ? entry.delay * 2 : 125)
        entry.retryAt = now + entry.delay
        return
      }
      entry.next = trial
      // The first layer can decode in parallel with the first hidden
      // submission. The other layers still queue on the same worker.
      if (tick === 1 && ticket && !ticket.preview) lease?.startDay?.()
    }
    if (entry.detail && entry.next.loading) {
      entry.next.visual.root.visible = false
      const status = entry.next.visual.stats().status
      if (status === 'loading') return
      if (status !== 'ready') {
        retire(entry.next)
        delete entry.next
        resetRetries()
        entry.retryAt = now + 2000
        return
      }
      entry.next.loading = false
      budget.loaded(entry.next.visual.root)
    }
    if (entry.next.buffers && !entry.next.buffers.ready) return
    if (entry.detail) {
      // Three drops its programs with the last live geometry/material.
      // Keep the compact globe hidden and fully charged through the first
      // full draw, so the new meshes can reuse the existing pipelines.
      if (earth && entry.detail.lease && entry.detail.compact && !entry.next.compact) {
        compactEarth = entry.detail
        compactEarth.visual.root.visible = false
      } else retire(entry.detail)
      resetRetries()
    }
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
    seconds = 0,
    packed = false,
  ) {
    // A refused or interrupted submission may never call submitted().
    releaseCompactEarth()
    const { sources, time } = session.flight
    surfacePreset = session.settings.preset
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
    budget.begin(
      session.settings.preset,
      Math.round(height * camera.aspect),
      height,
      samples,
      packed,
    )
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
      if (select) {
        const { body, frame } = session.flight.primary
        // A replacement adopts the normal orbital image first. Its queue
        // may start only when the full reservation belongs to this view.
        const live = !ticket || (ticket.adopted && !ticket.preview)
        if (live && body.id !== 'earth' && body.kind !== 'star') {
          relativeState(eye, frame, relative)
          approach(offset.lengthSq() <= 4 * body.radius ** 2 ? body : undefined)
        } else approach(undefined)
      }
      if (visit) {
        budget.resetWrites()
        if (!visit.begin(session, pose)) return false
      }
      // A legal ship pose can put the portrait chase arm below terrain.
      // Lift only the game eye along the radial. Fixed visits have their
      // own camera owner and must still hold until that owner moves it.
      if (visit && pass && pass.body === session.flight.primary.body) {
        relativeState(eye, session.flight.primary.frame, relative)
        const range = offset.length()
        bodyRotation(pass.body, time, spin)
        local.copy(offset).applyQuaternion(inverse.copy(spin).invert()).normalize()
        if (!range) return false
        if (!visit.checkEye(local, range)) {
          if (!select) return false
          const lift = visit.eyeLift
          eye.position.addScaledVector(offset, lift / range)
          if (!visit.checkEye(local, range + lift)) return false
        }
      }
      if (landing && (session.flight.clearance ?? session.flight.altitude) > 9000) {
        landing.dispose()
        landing = undefined
      }
      if (!landing && select?.landing && now >= retryLanding) {
        const {
          primary: { body },
          altitude,
          clearance,
        } = session.flight
        if (
          (body.id === 'earth' || hasFlightGround(body)) &&
          (clearance ?? altitude) < (body.id === 'earth' ? 7000 : 4000)
        ) {
          landing = select.landing(scene, vehicle)
          if (landing && !budget.admit(surfacePreset, false, relieve)) {
            landing.dispose()
            landing = undefined
            retryLanding = now + 500
          }
        }
      }
      const extension = landing?.deploy(session)
      vehicle.update(session, eye, focal, pose.hideVehicle, extension)
      if (session.flight.station) station ??= createStation(scene)
      station?.update(session, eye, vehicle.sun)
      // A photograph shows the actual light, without the pilot's overlay.
      const rings = pose.exposureEV === undefined ? session.flight.nightRings : 0
      pass?.lighting?.update(
        session,
        vehicle.root.position,
        vehicle.sun,
        vehicle.illuminates,
        eye,
        rings,
      )
      if (
        session.view === 'cockpit' &&
        !session.flight.excursion &&
        !pose.hideVehicle &&
        sources.length
      ) {
        if (!cockpit) {
          cockpit = createCockpit(vehicle.material, vehicle.cabin)
          scene.add(cockpit.root)
        }
        cockpit.root.visible = true
        cockpit.update(session, camera, vehicle.down, cssHeight)
      } else if (cockpit) cockpit.root.visible = false
      if (entries.length > sources.length) resetRetries()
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
      // Establish visibility before any admission, including when the new
      // foreground body precedes a now-hidden holder in source order.
      for (let i = 0; i < sources.length; i++) {
        const { body, frame } = sources[i]!
        let entry = entries[i]
        // A different ephemeris can reuse an id. Never wrap a globe
        // constructed for that other primary in this generation.
        const target = !select && body === pass?.body
        if (entry?.id !== body.id || entry.target !== target) {
          if (entry) {
            release(entry)
            resetRetries()
          }
          entry = entries[i] = {
            target,
            id: body.id,
            hiddenSince: -1,
            retryAt: 0,
            delay: 0,
            offset: new Vector3(),
            pixels: 0,
            behind: false,
            blend: 0,
          }
          if (body.kind === 'star') {
            entry.glare = createStarlight(body)
            scene.add(entry.glare.mesh)
          }
        }
        relativeState(frame, eye, relative)
        entry.offset.copy(offset)
        if (belt && body.id === belt.parentId) {
          relativeState(sources[0]!.frame, frame, lighting)
          belt.place(offset, sun, body.mu, time, session.settings.preset, height)
        }
        const distance = offset.length()
        if (visit) {
          entry.approach = visit.match(session, body, frame, distance)
          if (entry.detail?.owner && !entry.approach) evict(entry)
        }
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
        const behind = !entry.approach && forward.dot(offset) < -extent
        // Adoption requires ready maps even for a point or a rearward
        // Earth. Unticketed near-Earth starts still need the first call.
        const opening =
          body.id === 'earth' &&
          session.flight.primary.body.id === body.id &&
          ((ticket && !ticket.adopted) || (tick === 1 && distance < 2 * body.radius))
        let blend = 1 - smooth(3, 10, pixels)
        if (!entry.detail && pixels <= 4) blend = 1
        if (entry.approach) blend = 0
        entry.behind = behind
        entry.blend = blend
        entry.pixels = pixels
        if ((!behind && blend < 1) || opening) {
          entry.hiddenSince = -1
        } else {
          if (entry.hiddenSince < 0) {
            entry.hiddenSince = now
            // This holder is now evictable. A previous capacity refusal
            // should not wait out its timer before trying the new space.
            if (entry.detail || entry.next) resetRetries()
          }
          entry.delay = entry.retryAt = 0
          if (entry.detail) entry.detail.visual.root.visible = false
          const small = session.settings.preset === 'low' || session.settings.preset === 'medium'
          if (
            (entry.detail || entry.next) &&
            (now - entry.hiddenSince >= retentionMs || (small && entry.detail?.compact === false))
          )
            evict(entry)
          else if (entry.next && small && !entry.next.compact) {
            retire(entry.next)
            delete entry.next
            resetRetries()
          }
        }
      }
      const elapsed = session.flight.paused || session.settings.reducedMotion ? 0 : seconds
      const adapted = meter.update(camera, sources, entries, elapsed, pose.exposureEV !== undefined)
      if (sky && feed) {
        const star = sources[0]
        const galaxy = star?.frame.parent
        if (!star || galaxy?.id !== 'galaxy') sky.hide()
        else {
          const next = feed.sample()
          const distant = feed.distant?.()
          const last = sources.at(-1)!
          const companion = last !== star && last.body.kind === 'star' ? last : undefined
          if (
            next !== batch ||
            distant !== backdrop ||
            skyPrimary !== star.body.id ||
            skyCompanion !== companion?.body.id
          ) {
            batch = next
            backdrop = distant
            skyPrimary = star.body.id
            skyCompanion = companion?.body.id
            try {
              sky.setStars(next, skyPrimary, skyCompanion, backdrop)
            } catch (error) {
              // Remember rejected immutable publications too. Keep the last
              // usable field moving and report the rejection in sky stats.
              if (!(error instanceof RangeError)) throw error
            }
          }
          // Only the sky needs a Sol-relative position. Reuse scratch state
          // before preparing the visible globes, including the residual since rebase.
          relativeState(eye, galaxy, relative)
          sky.updateMetered(offset, camera, height, adapted, elapsed)
        }
      }
      for (let i = 0; i < sources.length; i++) {
        const { body, frame } = sources[i]!
        const entry = entries[i]!
        const { behind, pixels } = entry
        let blend = entry.blend
        offset.copy(entry.offset)
        const distance = offset.length()
        if (entry.hiddenSince < 0) {
          prepare(entry, body, session)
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
        }
        if (entry.detail && !entry.detail.owner)
          entry.detail.visual.root.visible = !behind && blend < 1
        if (behind) {
          if (entry.point) entry.point.mesh.visible = false
          continue
        }
        if (body.parentId === null || body.kind === 'star') sun.set(0, 0, 1)
        else {
          relativeState(sources[0]!.frame, frame, lighting)
          sun.normalize()
        }
        if (blend > 0) {
          if (!entry.point) {
            entry.point = disc(body, camera, forward)
            scene.add(entry.point.mesh)
          }
          entry.point.place(offset, sun, pixels, blend, focal)
          points++
        }
        if (entry.point) entry.point.mesh.visible = blend > 0
        if (blend < 1 && entry.detail) {
          details++
          const { root } = entry.detail.visual
          // A cold flight can show the globe before either the landing
          // datum or the terrain queue exists. Keep its closed, opaque
          // sphere below both measured ground points and the actual eye.
          // Leave the atmosphere, rings and eventual terrain cut alone.
          if (select && root instanceof OrbitalSurface) {
            let radius = body.radius
            const { primary, altitude, clearance, excursion } = session.flight
            if (body === primary.body && clearance !== undefined && !visit?.terrain) {
              const floor = Math.min(altitude - clearance, excursion?.walker.altitude ?? Infinity)
              const padding = Math.max(camera.near, radius * 2 ** -21)
              radius = Math.min(radius, Math.min(radius + floor, distance) - padding)
            }
            if (root.sphere.scale.x !== radius) root.sphere.scale.setScalar(radius)
          }
          if (
            visit &&
            !entry.detail.tail &&
            entry.approach &&
            !entry.detail.loading &&
            visit.attach(entry.detail.visual, admitSurface)
          ) {
            entry.detail.owner = visit
            visit.prepare(eye, frame, sources[0]!.frame, time, height)
            continue
          }
          root.position.copy(offset)
          bodyRotation(body, time, spin)
          root.quaternion.copy(spin)
          inverse.copy(root.quaternion).invert()
          local.copy(offset).negate().applyQuaternion(inverse)
          const visual = entry.detail.visual
          visual.update(local, sun.applyQuaternion(inverse), time)
          if (visual.clip) {
            // The eye is at the origin. Transform the four inward-facing
            // clip planes into the same body-fixed frame as the eye.
            eyeRotation.multiplyQuaternions(inverse, camera.quaternion)
            const p = camera.projectionMatrix.elements
            sides[0]
              .set(p[0], 0, p[8] - 1)
              .normalize()
              .applyQuaternion(eyeRotation)
            sides[1]
              .set(-p[0], 0, -p[8] - 1)
              .normalize()
              .applyQuaternion(eyeRotation)
            sides[2]
              .set(0, p[5], p[9] - 1)
              .normalize()
              .applyQuaternion(eyeRotation)
            sides[3]
              .set(0, -p[5], -p[9] - 1)
              .normalize()
              .applyQuaternion(eyeRotation)
            visual.clip(sides)
          }
        }
      }
      if (surface.visible) surfaceFallbackFrames++
      let overlap = 0
      let buffers
      let day
      earthDetail = 'none'
      earthPromoting = false
      // A paused backdrop may skip every subsequent draw. Remember the
      // earliest hidden holder, including a staged replacement, so one
      // visibility pass can retire it even when the camera stays still.
      nextRetirement = Infinity
      for (const entry of entries) {
        if (entry.hiddenSince >= 0 && (entry.detail || entry.next))
          nextRetirement = Math.min(nextRetirement, entry.hiddenSince + retentionMs)
        if (entry.id !== 'earth') continue
        buffers = entry.next?.buffers
        if (!entry.detail) continue
        day = entry.detail.day
        earthDetail = entry.detail.tail ?? (entry.detail.compact ? 'compact' : 'full')
        earthPromoting =
          entry.detail.tail === 'distant' && !!entry.next && entry.detail.visual.root.visible
        if (entry.next || compactEarth)
          overlap = stream ? stream.resident + stream.reserved : earthMaps(true) + earthMaps(false)
      }
      landing?.update(session, eye, visit?.terrain ?? false, day, rings)
      const atlas = vehicle.atlas
      if (atlas?.due()) atlas.apply((image) => budget.admitTexture(surfacePreset, atlas.map, image))
      const submitted = budget.finish(overlap, tick, buffers, visit?.update)
      // The final upload can publish the first terrain cut in this very
      // submission. Never let the datum intersect the resolved surface.
      if (visit?.terrain) landing?.resolved()
      return submitted
    } finally {
      visit?.end()
      origin.parent = null
    }
  }
  return {
    update,
    earth,
    // Only a normal visibility pass can evict. Recheck the camera on wake.
    retentionDue() {
      return (
        budget.deferredDraw ||
        !!vehicle.atlas?.due() ||
        (nextRetirement !== Infinity && performance.now() >= nextRetirement) ||
        !!(select && visit?.needsDraw())
      )
    },
    pumpHiddenEarth() {
      const earth = entries.find((entry) => entry.id === 'earth')
      const detail = earth?.detail
      if (!detail?.lease || detail.tail || earth?.next || !detail.loading) return false
      return detail.visual.stats().status === 'loading' && budget.pumpHiddenEarth()
    },
    pumpPausedEarth() {
      const earth = entries.find((entry) => entry.id === 'earth')
      const next = earth?.next
      if (!next?.lease || !next.loading || (next.buffers && !next.buffers.ready)) return false
      // A full globe can still be streaming when the pilot pauses near
      // Earth. Retire the compact set sooner by copying rows behind that
      // frozen view, just as for a distant globe during a paused zoom.
      const current = earth?.detail
      const upgrading =
        current?.compact && !current.tail && !next.compact && current.visual.root.visible
      if (!earthPromoting && !upgrading) return false
      if (!budget.pumpHiddenEarth('replacement')) return false
      pausedMapTransfers++
      return true
    },
    retainsPreview() {
      return entries.some((e) => e.detail?.tail === 'preview')
    },
    ready(primary: string) {
      if (visit && !visit.stats().surfaceReady) return false
      if (primary !== 'earth') return true
      return earth()?.stats().status === 'ready'
    },
    submitted() {
      releaseCompactEarth()
      visit?.submitted()
      if (ticket?.adopted && !ticket.preview && vehicle.atlas) void vehicle.atlas.request()
    },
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
      earthPromoting,
      pausedMapTransfers,
      ...(stream && { earthStatus: earth()?.stats().status ?? 'none' }),
      retainedDetails: entries.filter((entry) => entry.detail).length,
      ...budget.stats(),
      ...meter.stats(),
      ...visit?.stats(),
      ...pass?.lighting?.stats(),
      ...vehicle.stats(),
      ...station?.stats(),
      ...landing?.stats(),
      cockpit: false,
      cockpitGeometryBytes: 0,
      cockpitTextureBytes: 0,
      ...cockpit?.stats(),
      ...belt?.stats(),
      ...(sky?.stats() ?? releasedSky),
    }),
    dispose() {
      releaseCompactEarth()
      if (sky) {
        sky.dispose()
        releasedSky = sky.stats()
        sky = batch = feed = undefined
        backdrop = undefined
      }
      belt?.dispose()
      cockpit?.dispose()
      cockpit = undefined
      landing?.dispose()
      landing = undefined
      station?.dispose()
      vehicle.dispose()
      surface.removeFromParent()
      surface.geometry.dispose()
      surface.material.dispose()
      surfaceFallback = ''
      points = details = 0
      earthDetail = 'none'
      earthPromoting = false
      nextRetirement = Infinity
      while (entries.length) release(entries.pop()!)
      visit?.dispose()
      budget.dispose()
    },
  }
}
