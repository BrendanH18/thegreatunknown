import {
  refuseTransfer,
  refresh as transferRefresh,
  submitted as submitOrbit,
} from '../../tools/flight/orbit-transfer/index'
import { createJobs, createLoop, createRandom, defaultSettings, readSettings } from '../core'
import type { Body, Loop, Renderer, Session, Settings, Subsystem } from '../core/contracts'
import { createWorldFactory } from '../planet'
import { hasFlightGround } from '../planet/flightGround'
import type { createFlightTerrain } from '../planet/flightTerrain'
import { createRenderer, retentionDue } from '../render'
import { solarSystem } from '../universe'
import { advanceHiddenEarth, transferWake } from './earthStream'
import type { TestRoute } from './device'
import type { Passage } from './journey'
import { createPlay, type Play } from './play'
import { previewNotice, requireScene, sceneMark, sceneStats, type SceneLease } from './sceneBudget'
import { flightSky } from './sky'
import { createQuality, requiredSize, returnMapWidth } from './viewQuality'
import { createBackdrop, plumePreview } from './warm'

type Route = TestRoute | 'game' | 'standby'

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
  if (route === 'high' || route === 'heap') settings.preset = 'high'
  else if (route === 'low' || (compact && route !== 'game')) settings.preset = 'low'
  return { settings, compact: compact && route === 'game' }
}

export async function openView(
  route: Route,
  signal: AbortSignal,
  fail: (error: unknown) => void,
  passage?: Passage,
  display = flightDisplay(route),
  lease?: SceneLease,
) {
  signal.throwIfAborted()
  const ticket = lease?.ticket
  const canvas = document.createElement('canvas')
  let old = document.querySelector<HTMLCanvasElement>('#space')
  if (!old) throw new Error('Missing flight canvas')
  let active = !passage
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Spaceflight view')
  canvas.textContent = 'A browser with canvas support is required for the spaceflight view.'
  canvas.style.visibility = 'hidden'
  if (passage) {
    // Hidden but laid out at the same CSS size. Only one canvas is live
    // for input, diagnostics and accessibility, even during slow loads.
    canvas.inert = true
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100dvh;visibility:hidden'
    old.after(canvas)
  } else {
    canvas.id = 'space'
    old.replaceWith(canvas)
    old = null
  }
  const root = document.createElement('div')
  root.hidden = true
  document.querySelector('#hud')!.append(root)
  const system = passage?.system ?? solarSystem()
  const { settings, compact } = display
  const seed = passage?.voyage.authority.seed ?? 1
  const random = passage?.random ?? createRandom(seed)
  // Retain workers across a voyage change. Reopening a cached module
  // worker can fail under WebKit's cross-origin isolation checks.
  const jobs = passage?.jobs ?? createJobs(taskWorker)
  const worlds = createWorldFactory(jobs, random.fork('worlds'))
  const belt = system.belt
  const decoder = passage?.decoder
  const sky = passage && decoder ? flightSky(passage.voyage, random.fork('sky')) : undefined
  let firstField = true
  let preparing = !!decoder
  let warmFrames = 0
  let globe: Subsystem | undefined
  let loading = false
  let renderer: Renderer | undefined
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
  // Keep the terrain renderer out of the opening Sol download. The
  // adopted orbit remains usable throughout a cold or failed import.
  function surface(body: Body) {
    if (stopped || !active || !hasFlightGround(body)) return
    if (terrain) return terrain.pass(body)
    if (requesting || performance.now() < retryTerrain) return
    requesting = true
    void import('../planet/flightTerrain')
      .then(({ createFlightTerrain }) => {
        if (stopped) return
        terrain = createFlightTerrain(seed, random.fork('terrain'))
        terrainChanged = true
      })
      .catch(() => {
        retryTerrain = performance.now() + 2000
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
    sky?.dispose()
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
    if (!passage) jobs.dispose()
    root.remove()
    if (!active) canvas.remove()
    canvas.style.visibility = 'hidden'
    signal.removeEventListener('abort', dispose)
  }

  function interrupted(reason: unknown) {
    if (stopped) return
    dispose()
    if (route === 'game' || route === 'standby') fail(reason)
  }

  signal.addEventListener('abort', dispose, { once: true })
  try {
    if (belt && !system.bodies.some((body) => body.id === belt.parentId))
      throw new Error('Missing belt parent')
    const gpu = await createRenderer(
      canvas,
      (body, prefs, maps) => {
        const world = worlds(body, prefs, maps)
        if (body.id === 'earth') {
          globe = world
          if (maps) transfers?.watch(maps)
          else loading = true
        }
        return world
      },
      belt ? { belt, random: random.fork('belt/' + system.star.id) } : undefined,
      sky,
      decoder,
      passage && route === 'game' ? surface : undefined,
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
    if ((route === 'high' || route === 'heap') && quality.active() !== settings.preset)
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
            available: () => {
              if (
                !active ||
                stopped ||
                requesting ||
                terrainChanged ||
                resizeNeeded ||
                awaitingFrame ||
                (ticket && !ticket.writable()) ||
                window.devicePixelRatio * settings.scale !== scale ||
                !play.read().flight.paused
              )
                return false
              const stars = sky?.stats()
              if (globe && !decoder && globe.stats().status === 'loading') return false
              return !stars || stars.generation > 0 || (!stars.scheduled && !stars.retrying)
            },
            frame: () => ({
              session: forRenderer(play.read()),
              pose: play.pose(canvas.width / canvas.height),
            }),
          },
        }),
      system,
      seed,
      random,
      jobs,
      isolated: route !== 'game',
      automated: route !== 'game' && route !== 'native',
      diagnostics: () => ({
        renderer: gpu.stats(),
        backdrop: backdrop.stats(),
        quality: { preferred: settings.preset, active: quality.active() },
        jobs: jobs.stats(),
        clock: loop?.stats() ?? {},
        earth: globe?.stats() ?? {},
        ...(lease && { graphics: sceneStats(lease) }),
        ...(decoder && sky && { decoder: { ...decoder.stats(), warmFrames }, stars: sky.stats() }),
      }),
    })
    player = play
    const forRenderer = quality.presentation(play.read())
    const fixed = requiredSize(route)
    // Promotion changes the ticket before the full-size image is submitted.
    let awaitingFrame = !!ticket?.preview
    let appliedPreset: Session['settings']['preset'] | undefined
    function draw(session: Session, seconds: number) {
      if (stopped) throw new Error('Inactive graphics device')
      if (ticket && !ticket.writable()) return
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
      const pose = play.pose(canvas.width / canvas.height)
      const frame = forRenderer(session)
      // Prepare the candidate's own field while its Earth maps stream.
      sky?.observe(frame.flight)
      const starsChanged = sky?.changed() ?? false
      const waiting = loading || (transfers?.needsDraw(frame.flight.paused) ?? false)
      if (loading && globe?.stats().status !== 'loading') loading = false
      const refresh =
        changed ||
        terrainChanged ||
        waiting ||
        starsChanged ||
        (frame.flight.paused && retentionDue(gpu)) ||
        (active && transferRefresh(canvas, frame))
      if (backdrop.skip(frame, route === 'game', refresh, pose)) return
      terrainChanged = false
      gpu.draw(frame, pose, seconds)
      if (awaitingFrame && !ticket?.preview) awaitingFrame = false
      if (preparing) {
        warmFrames++
        return
      }
      if (firstField && sky) {
        const count = sky.sample().length
        if (count && gpu.stats().skyStars === count) {
          firstField = false
          performance.clearMarks('sky-submitted')
          performance.mark('sky-submitted', { detail: { count, ready, system: system.star.id } })
        }
      }
      if (changed || appliedPreset !== frame.settings.preset) {
        if (fixed && (canvas.width !== fixed[0] || canvas.height !== fixed[1]))
          throw new Error('Required display size unavailable')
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
            !ticket?.preview &&
            (!ticket || ticket.writable()) &&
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
    // A lease is ready only once the maps have reached their GPU textures.
    // A promotion may have replaced the last factory handle while the
    // current visual is still compact.
    const earthStatus = () => (decoder ? gpu.stats().earthStatus : globe?.stats().status)
    const drawLoadingView = () => draw(play.read(), 0)
    while (
      !stopped &&
      play.read().flight.primary.body.id === 'earth' &&
      earthStatus() !== 'ready'
    ) {
      if (
        (!globe && !ticket?.preview) ||
        earthStatus() === 'failed' ||
        performance.now() - start > 25000
      )
        throw new Error('Earth textures unavailable')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16))
      if (decoder && !stopped) {
        // Drawing through a pending WebGPU error scope queues scene
        // submissions faster than the driver can validate earlier writes.
        const opening =
          route === 'game' &&
          passage?.initial === true &&
          !resizeNeeded &&
          scale === window.devicePixelRatio * settings.scale &&
          !!ticket &&
          !ticket.preview &&
          ticket.writable()
        advanceHiddenEarth(gpu, opening, drawLoadingView)
      }
    }
    // Keep a playable first orbit on catalogue failure. A replacement
    // still has a live source and must supply its own field before adoption.
    while (!stopped && sky && !sky.stats().generation) {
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
    // Both prepared views use the real coasting state.
    play.dispatch({ type: 'view', view: 'cockpit' })
    draw(play.update(0, 0), 0)
    play.dispatch({ type: 'view', view: 'chase' })
    draw(play.update(0, 0), 0)
    if (sky && sky.sample().length && firstField) throw new Error('Stellar field not submitted')
    signal.throwIfAborted()
    play.release()
    ready = true
    canvas.dataset.backend = gpu.backend
    function activate() {
      if (stopped) throw new Error('Flight no longer available')
      if (passage) {
        if (active || !old?.isConnected) throw new Error('Flight already replaced')
        if (lease) {
          requireScene(lease.ticket.adopt())
          sceneMark(lease, 'adopted')
          if (lease.ticket.preview)
            clearPreview = previewNotice(
              root,
              lease,
              () => awaitingFrame || !!gpu.stats().temporaryPreview,
            )
        }
        play.activate()
        old.replaceWith(canvas)
        old = null
        canvas.style.cssText = ''
        canvas.inert = false
        canvas.id = 'space'
        active = true
      }
      canvas.style.visibility = 'visible'
      root.hidden = route === 'standby'
      if (route === 'game') {
        loop = createLoop({
          step(seconds) {
            try {
              play.step(seconds)
            } catch (error) {
              interrupted(new Error('Simulation stopped', { cause: error }))
            }
          },
          render(alpha, seconds) {
            try {
              draw(play.update(alpha, seconds), seconds)
              play.photos?.presented()
            } catch (error) {
              interrupted(error)
            }
          },
        })
        loop.start()
        if (passage && system.star.id === 'sun') worlds.interactive(passage.ship, events.signal)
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
    }
    if (!passage) activate()
    function redraw() {
      resizeNeeded = true
      if (lease) sceneMark(lease, 'restored')
    }
    function promote() {
      if (!lease || stopped || !active) return
      requireScene(lease.ticket.promote())
      resizeNeeded = true
      sceneMark(lease, 'promoted')
    }
    return {
      play,
      canvas,
      backend: gpu.backend,
      draw,
      ready: () => ready,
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
