import {
  refuseTransfer,
  refresh as transferRefresh,
  submitted as submitOrbit,
} from '../../tools/flight/orbit-transfer/index'
import { createLoop, defaultSettings, readSettings } from '../core'
import { surfaceModule } from '../core/surfaceModule'
import type { Body, Loop, Renderer, Scenario, Session, Settings } from '../core/contracts'
import { createWorldFactory } from '../planet'
import { preparedEarth } from '../planet/earthBake'
import { flightGround, hasFlightGround } from '../planet/flightGround'
import type { createFlightTerrain } from '../planet/flightTerrain'
import { createRenderer, retentionDue } from '../render'
import { presentationQueue } from '../render/pacing'
import type { FrameTimer } from '../render/frameTimer'
import type { createLandingView } from '../render/landingView'
import { advanceHiddenEarth, nextEarthWake, transferWake } from './earthStream'
import type { Sample } from './device'
import type { terrainReplay } from './terrainReplay'
import type { Passage } from './journey'
import { createPlay, loadDeck, loadPortTools, type Play } from './play'
import { previewNotice, requireScene, sceneMark, sceneStats, type SceneLease } from './sceneBudget'
import { flightSky } from './sky'
import { createQuality, requiredSize, returnMapWidth } from './viewQuality'
import { createBackdrop, plumePreview } from './warm'
import { createGroundCheck } from './arrival'

type Route = Scenario | 'game' | 'standby'
type Scene = Pick<Passage, 'voyage' | 'random' | 'jobs' | 'system' | 'decoder' | 'initial'>

const loadLanding = /* @__PURE__ */ surfaceModule(
  'landingView',
  () => import('../render/landingView'),
)
const loadTerrain = /* @__PURE__ */ surfaceModule(
  'flightTerrain',
  () => import('../planet/flightTerrain'),
)

// Verify required controls and camera before reserving a canvas.
// An interrupted import leaves the active flight and its controls intact.
async function resumeControls<T>(signal: AbortSignal, load: () => Promise<T>, failure: string) {
  let cancel!: () => void
  const stopped = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([load(), stopped])
  } catch {
    signal.throwIfAborted()
    throw new Error(failure)
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export function frameSize(route: Route, canvas: HTMLCanvasElement, scale: number) {
  const fixed = requiredSize(route)
  if (fixed) return fixed
  return [canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio * scale] as const
}

export function taskWorker(domain: 'terrain' | 'stars') {
  return domain === 'terrain'
    ? new Worker(new URL('../workers/terrain.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('../workers/stars.worker.ts', import.meta.url), { type: 'module' })
}

export function flightDisplay(route: Route, previous?: Settings) {
  const settings = previous
    ? structuredClone(previous)
    : route === 'game'
      ? readSettings()
      : defaultSettings()
  const compact =
    Math.min(window.innerWidth, window.innerHeight) < 580 ||
    window.matchMedia('(pointer: coarse)').matches
  if (route === 'high' || route === 'heap' || route === 'terrain') settings.preset = 'high'
  else if (route === 'low' || (compact && route !== 'game')) settings.preset = 'low'
  return { settings, compact: compact && route === 'game' }
}

export async function openView(
  route: Route,
  signal: AbortSignal,
  fail: (error: unknown) => void,
  scene: Scene | Passage,
  display: ReturnType<typeof flightDisplay>,
  lease: SceneLease,
) {
  signal.throwIfAborted()
  const passage = 'archive' in scene ? scene : undefined
  let localView: typeof createLandingView | undefined
  const record = passage?.record
  let berthTools: Awaited<ReturnType<typeof loadPortTools>> | undefined
  if (record && 'shipLog' in record && record.shipLog.berth) {
    berthTools = await resumeControls(signal, loadPortTools, 'Station controls unavailable')
    signal.throwIfAborted()
  }
  if (record && 'expedition' in record && record.expedition.walker) {
    const [view] = await resumeControls(
      signal,
      () => Promise.all([loadLanding(), loadDeck()]),
      'Surface controls unavailable',
    )
    localView = view.createLandingView
    signal.throwIfAborted()
  }
  const ticket = lease.ticket
  const canvas = document.createElement('canvas')
  let old = document.querySelector<HTMLCanvasElement>('#space')
  if (!old) throw new Error('Missing flight canvas')
  let active = false
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Spaceflight view')
  canvas.textContent = 'A browser with canvas support is required for the spaceflight view.'
  canvas.style.visibility = 'hidden'
  // Hidden but laid out at the same CSS size. Only one canvas is live
  // for input, diagnostics and accessibility, even during slow loads.
  canvas.inert = true
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100dvh;visibility:hidden'
  old.after(canvas)
  const root = document.createElement('div')
  root.hidden = true
  document.querySelector('#hud')!.append(root)
  const { system, jobs, random, decoder, voyage } = scene
  const { settings, compact } = display
  const seed = voyage.authority.seed
  const ground = flightGround(seed)
  const protect = route === 'game' ? createGroundCheck(ground) : undefined
  const worlds = createWorldFactory(jobs, random.fork('worlds'))
  const belt = system.belt
  const sky = flightSky(voyage, random.fork('sky'))
  let firstField = true
  let preparing = !!decoder
  let warmFrames = 0
  let earthRequested = false
  const fadeUntil = new WeakMap<object, number>()
  let loading = false
  let renderer: Renderer | undefined
  let queue: ReturnType<typeof presentationQueue>
  let timer: FrameTimer | undefined
  let visit: ReturnType<typeof terrainReplay> | undefined
  const transfers = decoder
    ? transferWake(() => {
        const stats = renderer?.stats()
        return !!stats?.mapDecodedBytes && !stats.mapTransferBusy
      })
    : undefined
  let loop: Loop | undefined
  let player: Play | undefined
  let stopped = false
  let terrain: ReturnType<typeof createFlightTerrain> | undefined
  let requesting = false
  let terrainChanged = false
  let retryTerrain = 0
  let terrainDelay = 2000
  let fetchingView = false
  let retryView = 0
  let viewDelay = 2000
  function landing(
    scene: Parameters<typeof createLandingView>[0],
    craft: Parameters<typeof createLandingView>[1],
  ) {
    if (localView) return localView(scene, craft, ground, seed)
    if (fetchingView || performance.now() < retryView) return
    fetchingView = true
    void loadLanding()
      .then(({ createLandingView }) => {
        if (stopped) return
        localView = createLandingView
        terrainChanged = true
      })
      .catch(() => {
        retryView = performance.now() + viewDelay
        viewDelay = Math.min(30_000, viewDelay * 2)
      })
      .finally(() => {
        fetchingView = false
      })
  }
  // Keep the terrain renderer out of the opening Sol download. The
  // adopted orbit remains usable throughout a cold or failed import.
  function surface(body: Body) {
    if (stopped || !active || !hasFlightGround(body)) return
    if (terrain) return terrain.pass(body)
    if (requesting || performance.now() < retryTerrain) return
    requesting = true
    void loadTerrain()
      .then(({ createFlightTerrain }) => {
        if (stopped) return
        terrain = createFlightTerrain(seed, random.fork('terrain'))
        terrainChanged = true
      })
      .catch(() => {
        retryTerrain = performance.now() + terrainDelay
        terrainDelay = Math.min(30_000, terrainDelay * 2)
      })
      .finally(() => {
        requesting = false
      })
  }
  let ready = false
  let resizeNeeded = true
  let scale = 0
  let clearPreview: (() => void) | undefined
  const events = new AbortController()
  const backdrop = createBackdrop()
  const observer = new ResizeObserver(() => {
    resizeNeeded = true
  })
  function dispose() {
    if (stopped) return
    stopped = true
    ready = false
    clearPreview?.()
    events.abort()
    observer.disconnect()
    try {
      loop?.dispose()
    } catch (error) {
      refuseTransfer(error)
      loop?.stop()
    }
    player?.dispose()
    timer?.dispose()
    queue?.dispose()
    sky.dispose()
    transfers?.dispose()
    try {
      renderer?.dispose()
    } finally {
      terrain?.dispose()
    }
    if (decoder && renderer) {
      const { resourceBytes, mapLayers, mapReservedBytes, mapResidentBytes, skyCpuBytes } =
        renderer.stats()
      performance.clearMarks('scene-retired')
      performance.mark('scene-retired', {
        detail: { resourceBytes, mapLayers, mapReservedBytes, mapResidentBytes, skyCpuBytes },
      })
    }
    root.remove()
    if (!active) canvas.remove()
    canvas.style.visibility = 'hidden'
    signal.removeEventListener('abort', dispose)
  }

  function interrupted(reason: unknown) {
    if (stopped) return
    if (active) player?.preserve()
    dispose()
    if (route === 'game' || route === 'standby') fail(reason)
  }

  signal.addEventListener('abort', dispose, { once: true })
  try {
    if (belt && !system.bodies.some((body) => body.id === belt.parentId))
      throw new Error('Missing belt parent')
    const gpu = await createRenderer(
      canvas,
      (body, prefs, maps, resolution) => {
        const world = worlds(body, prefs, maps, resolution)
        if (body.id === 'earth') {
          earthRequested = true
          if (maps) transfers?.watch(maps)
          else loading = true
        }
        return world
      },
      belt ? { belt, random: random.fork('belt/' + system.star.id) } : undefined,
      sky,
      decoder,
      route === 'game'
        ? Object.assign(surface, { landing })
        : route === 'terrain'
          ? surface
          : undefined,
      ticket,
    )
    if (stopped) {
      gpu.dispose()
      throw signal.reason
    }
    renderer = gpu
    const limit = gpu.stats().maxTextureSize
    const verifiedLimit =
      typeof limit === 'number'
        ? limit
        : gpu.backend === 'webgl2'
          ? textureLimit(canvas)
          : undefined
    const mapWidth = returnMapWidth(verifiedLimit, compact)
    const maxTextureSize = verifiedLimit ?? 8192
    const quality = createQuality(settings, compact, maxTextureSize)
    if (requiredSize(route) && quality.active() !== settings.preset)
      throw new Error('High textures unavailable')
    void gpu.lost.then(interrupted)
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault()
        canvas.style.visibility = 'hidden'
        queueMicrotask(() => interrupted('WebGL context lost'))
      },
      { signal: events.signal },
    )
    const play: Play = createPlay({
      surfaceReady: () => !!localView,
      ...(berthTools && { berthTools }),
      canvas,
      root,
      settings,
      qualityNotice: quality.notice,
      ...(passage && { passage }),
      ...(passage &&
        route === 'game' && {
          resetClock() {
            // A long optical draw can straddle Close. Discard its entire
            // interval before the first unpaused simulation step.
            if (!loop?.stats().running || stopped) return
            loop.stop()
            loop.start()
          },
          photoView: {
            gpu,
            refining,
            available: () => {
              if (
                !active ||
                stopped ||
                requesting ||
                terrainChanged ||
                resizeNeeded ||
                awaitingFrame ||
                !ticket.writable() ||
                window.devicePixelRatio * settings.scale !== scale ||
                !play.read().flight.paused
              )
                return false
              // Capture may follow an edit before the next animation frame.
              // Let the preview present that pose first, so the shutter's
              // one required redraw can keep using the same paused backdrop.
              const session = forRenderer(play.read())
              if (!backdrop.matches(session, camera(session))) return false
              const stars = sky.stats()
              if (!decoder && gpu.earth?.stats().status === 'loading') return false
              return stars.generation > 0 || (!stars.scheduled && !stars.retrying)
            },
            frame: () => {
              const session = forRenderer(play.read())
              return { session, pose: camera(session) }
            },
          },
        }),
      system,
      seed,
      random,
      jobs,
      isolated: route !== 'game',
      automated: !!requiredSize(route),
      diagnostics: () => ({
        renderer: gpu.stats(),
        backdrop: backdrop.stats(),
        ...(queue && { presentation: queue.stats() }),
        quality: { preferred: settings.preset, active: quality.active() },
        jobs: jobs.stats(),
        clock: loop?.stats() ?? {},
        earth: gpu.earth?.stats() ?? {},
        graphics: sceneStats(lease),
        stars: { ...sky.stats(), cacheTrims: voyage.stats().cacheTrims ?? 0 },
        ...(decoder && { decoder: { ...decoder.stats(), warmFrames } }),
      }),
    })
    player = play
    const forRenderer = quality.presentation(play.read())
    const fixed = requiredSize(route)
    // Promotion changes the ticket before the full-size image is submitted.
    let awaitingFrame = ticket.preview
    let appliedPreset: Session['settings']['preset'] | undefined
    // Earth mixes in its verified optical tables over 850 ms of wall time.
    // A held preview can otherwise stop mid-fade until the shutter draws.
    // Only follow an actual bake, once per visible map set, with a hard end
    // even if that visual fails to advance. Fallback flights never wait.
    function refining() {
      const globe = gpu.earth
      if (!decoder || !globe?.root.visible || !preparedEarth(play.ship)) return false
      const { status, detail, opticalTables } = globe.stats()
      // The small globe seen from the Moon never acquires optical tables.
      if (!opticalTables || status !== 'ready' || typeof detail !== 'number' || detail >= 1)
        return false
      const now = performance.now()
      const until = fadeUntil.get(globe)
      if (until !== undefined) return now < until
      fadeUntil.set(globe, now + 1200)
      return true
    }
    function camera(session: Session) {
      const aspect = canvas.width / canvas.height
      const base = play.pose(aspect)
      const rig = session.flight.paused && play.photos?.rig
      const pose = rig ? rig.compose(base, session.flight.ship.position) : base
      if (session.view !== 'cockpit') protect?.(pose, session.flight)
      return pose
    }
    function draw(session: Session, seconds: number, sample?: Sample) {
      if (stopped) throw new Error('Inactive graphics device')
      if (!ticket.writable()) {
        if (sample) throw Error('Graphics unavailable')
        return
      }
      const ratio = window.devicePixelRatio * settings.scale
      const changed = resizeNeeded || ratio !== scale
      // An encode owns the drawing buffer until validation releases it.
      if (changed) play.photos?.invalidate()
      else if (play.photos?.capturing()) return
      if (changed) {
        resizeNeeded = false
        scale = ratio
        const [width, height, pixelRatio] = frameSize(route, canvas, settings.scale)
        // The canvas is still hidden while compact map rows are copied.
        // Avoid shading a full display for each transfer-only submission.
        const pumpRatio = Math.min(pixelRatio, 400 / Math.max(1, width, height))
        gpu.resize(width, height, preparing ? pumpRatio : pixelRatio)
      }
      const pose = camera(session)
      const frame = forRenderer(session)
      // Prepare the candidate's own field while its Earth maps stream.
      sky.observe(frame.flight)
      // The terrain path measures its first draw. No catalogue transfer
      // should compete with the terrain tile budget during that replay.
      if (active && route !== 'terrain' && route !== 'standby' && !play.photos?.visible())
        sky.extend()
      const starsChanged = sky.changed()
      const waiting = loading || (transfers?.needsDraw(frame.flight.paused) ?? false)
      if (loading && gpu.earth?.stats().status !== 'loading') loading = false
      // A stationary paused frame can skip GPU submission indefinitely.
      // Wake it once when a deferred import can be attempted again.
      if (retryView || retryTerrain) {
        const now = performance.now()
        if (retryView && now >= retryView) {
          retryView = 0
          terrainChanged = true
        }
        if (retryTerrain && now >= retryTerrain) {
          retryTerrain = 0
          terrainChanged = true
        }
      }
      const refresh =
        changed ||
        terrainChanged ||
        starsChanged ||
        (frame.flight.paused && (retentionDue(gpu) || (play.photos?.visible() && refining()))) ||
        (active && transferRefresh(canvas, frame))
      // A paused zoom can require dozens of map slices. Copy one
      // per animation frame without shading the same preview again.
      // Settlement, camera changes and other visible work still draw.
      if (
        waiting &&
        !refresh &&
        active &&
        route === 'game' &&
        frame.flight.paused &&
        backdrop.matches(frame, pose) &&
        gpu.pumpPausedEarth()
      )
        return
      if (backdrop.skip(frame, route === 'game', refresh || waiting, pose)) return
      terrainChanged = false
      if (sample) {
        const lunar = visit?.prepare(frame)
        timer?.begin(sample.frame)
        try {
          const start = performance.now()
          gpu.draw(lunar?.session ?? frame, lunar?.pose ?? pose, seconds)
          sample.submissionMs = performance.now() - start
        } finally {
          timer?.end()
        }
        if (visit) Object.assign(sample, visit.submitted(gpu.stats()))
      } else gpu.draw(frame, pose, seconds)
      if (active) queue?.submitted()
      if (awaitingFrame && !ticket.preview) awaitingFrame = false
      if (preparing) {
        warmFrames++
        return
      }
      if (firstField) {
        const count = sky.sample().length
        const submitted = count && gpu.stats()
        if (submitted && !submitted.stagedDataBytes && submitted.skyStars === count) {
          firstField = false
          performance.clearMarks('sky-submitted')
          performance.mark('sky-submitted', { detail: { count, ready, system: system.star.id } })
        }
      }
      if (changed || appliedPreset !== frame.settings.preset) {
        if (fixed && (canvas.width !== fixed[0] || canvas.height !== fixed[1]))
          throw new DOMException('Required display size unavailable', 'IndexSizeError')
        appliedPreset = frame.settings.preset
        quality.applied(gpu.stats())
      }
      if (active && route === 'game' && passage)
        submitOrbit(
          canvas,
          frame,
          () =>
            ready &&
            active &&
            !stopped &&
            !signal.aborted &&
            !awaitingFrame &&
            !ticket.preview &&
            ticket.writable() &&
            !gpu.stats().temporaryPreview &&
            earthStatus() === 'ready',
          seconds,
          mapWidth,
        )
    }
    observer.observe(canvas)
    // Use the hidden submission that requests Earth, before the texture
    // wait. A separate fourth draw can block on the driver queue.
    draw(plumePreview(play.update(0, 0)), 0)
    const start = performance.now()
    const earthStatus = () => gpu.earth?.stats().status
    const drawLoadingView = () => draw(play.read(), 0)
    let transferred: boolean | Promise<void> = false
    while (
      !stopped &&
      play.read().flight.primary.body.id === 'earth' &&
      earthStatus() !== 'ready'
    ) {
      if (
        (!earthRequested && !ticket.preview) ||
        earthStatus() === 'failed' ||
        performance.now() - start > 25000
      )
        throw new Error('Earth textures unavailable')
      await nextEarthWake(transferred)
      if (decoder && !stopped) {
        // Drawing through a pending WebGPU error scope queues scene
        // submissions faster than the driver can validate earlier writes.
        const opening =
          scene.initial &&
          !resizeNeeded &&
          scale === window.devicePixelRatio * settings.scale &&
          !ticket.preview &&
          ticket.writable()
        transferred = advanceHiddenEarth(gpu, opening, drawLoadingView)
      }
    }
    // Keep a playable first orbit on catalogue failure. A replacement
    // still has a live source and must supply its own field before adoption.
    while (!stopped && !sky.stats().generation) {
      if (sky.stats().failures && passage?.initial) break
      if (sky.stats().failures || performance.now() - start > 25000)
        throw new Error('Stellar field unavailable')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16))
    }
    if (stopped) throw signal.reason ?? new Error('Flight interrupted')
    if (preparing) {
      preparing = false
      resizeNeeded = true
    }
    for (const view of ['cockpit', 'chase'] as const) {
      play.dispatch({ type: 'view', view })
      const coast = play.update(0, 0)
      draw(coast, 0)
      // A late catalogue and the cockpit can exceed Low's upload budget.
      // The renderer staged the tables without drawing. Finish that same
      // view before changing the camera and rebuilding the star order.
      if (gpu.stats().stagedDataBytes) draw(coast, 0)
    }
    if ((!passage || sky.sample().length) && firstField)
      throw new Error('Stellar field not submitted')
    if (route === 'terrain') {
      const [{ createFlightTerrain }, { terrainReplay }] = await Promise.all([
        import('../planet/flightTerrain'),
        import('./terrainReplay'),
      ])
      signal.throwIfAborted()
      if (stopped) throw Error('Flight interrupted')
      terrain = createFlightTerrain(seed, random.fork('terrain'), true)
      visit = terrainReplay()
      const label = document.createElement('span')
      label.textContent = 'Lunar camera · Earth flight instruments frozen'
      label.style.cssText =
        'position:fixed;left:1rem;top:30%;max-width:17rem;padding:.4rem .6rem;color:#f4f6fa;background:#07131dee;border-radius:4px;font:500 14px/1.4 system-ui'
      root.append(label)
    }
    if (fixed) {
      const { frameTimer } = await import('../render/frameTimer')
      signal.throwIfAborted()
      if (stopped) throw Error('Flight interrupted')
      timer = frameTimer(gpu)
    }
    signal.throwIfAborted()
    play.release()
    ready = true
    canvas.dataset.backend = gpu.backend
    function activate() {
      if (stopped) throw new Error('Flight no longer available')
      if (active || !old?.isConnected) throw new Error('Flight already replaced')
      requireScene(ticket.adopt())
      sceneMark(lease, 'adopted')
      if (ticket.preview)
        clearPreview = previewNotice(
          root,
          lease,
          () => awaitingFrame || !!gpu.stats().temporaryPreview,
        )
      play.activate()
      old.replaceWith(canvas)
      old = null
      canvas.style.cssText = ''
      canvas.inert = false
      canvas.id = 'space'
      active = true
      if (route === 'game') queue = presentationQueue(gpu)
      canvas.style.visibility = 'visible'
      root.hidden = false
      if (route === 'game' || route === 'standby') {
        let sinceDraw = 0
        loop = createLoop({
          ...(route === 'game' && {
            betweenFrames(alpha: number, seconds: number) {
              try {
                play.update(alpha, seconds)
                sinceDraw += seconds
              } catch (error) {
                interrupted(error)
              }
            },
          }),
          step(seconds) {
            try {
              play.step(seconds)
            } catch (error) {
              interrupted(new Error('Simulation stopped', { cause: error }))
            }
          },
          render(alpha, seconds) {
            try {
              // Continue to sample controls, simulation and instruments
              // even while the GPU is behind. Keep the elapsed draw time
              // for the transfer's slow-frame detector.
              const session = play.update(alpha, seconds)
              sinceDraw += seconds
              if (queue && !queue.ready()) return
              draw(session, sinceDraw)
              sinceDraw = 0
              play.photos?.presented()
            } catch (error) {
              interrupted(error)
            }
          },
        })
        loop.start()
        document.addEventListener(
          'visibilitychange',
          () => {
            resizeNeeded = true
          },
          { signal: events.signal },
        )
        window.addEventListener(
          'pagehide',
          () => {
            loop?.stop()
            play.release()
          },
          { signal: events.signal },
        )
        window.addEventListener(
          'pageshow',
          (event) => {
            if (event.persisted && !stopped) {
              resizeNeeded = true
              loop?.start()
            }
          },
          { signal: events.signal },
        )
        canvas.focus({ preventScroll: true })
      }
      if (system.star.id === 'sun') worlds.interactive(play.ship, events.signal)
    }
    function redraw() {
      resizeNeeded = true
      sceneMark(lease, 'restored')
    }
    function promote() {
      if (stopped || !active) return
      requireScene(ticket.promote())
      resizeNeeded = true
      sceneMark(lease, 'promoted')
    }
    return {
      play,
      canvas,
      backend: gpu.backend,
      draw,
      readTiming: () => timer?.read(),
      ready: () => ready,
      warmed() {
        const stats = gpu.stats()
        const distant = sky.distant()
        // Sol's replay fits both catalogues. Do not count a missing
        // supplement or its first upload and fade as steady flight.
        return (
          ready &&
          !firstField &&
          stats.skyStars === sky.sample().length &&
          distant !== undefined &&
          stats.skyDistantStars === distant.length / 5 &&
          stats.skyDistantFade === 1 &&
          stats.earthStatus === 'ready' &&
          stats.earthDetail === (route === 'low' ? 'compact' : 'full') &&
          gpu.earth?.stats().detail === 1 &&
          stats.craftFinish === 'baked' &&
          !stats.temporaryPreview &&
          !stats.graphicsFrozen
        )
      },
      activate,
      dispose,
      ticket,
      redraw,
      promote,
    }
  } catch (error) {
    dispose()
    throw error
  }
}

function textureLimit(canvas: HTMLCanvasElement): number {
  const gl = canvas.getContext('webgl2')
  return gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 0
}
