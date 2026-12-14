import { createJobs, createLoop, createRandom, defaultSettings, readSettings } from '../core'
import type { Loop, Renderer, Session, Subsystem } from '../core/contracts'
import { createWorldFactory } from '../planet'
import { createRenderer } from '../render'
import { solarSystem } from '../universe'
import type { MeasuredFlight, TestRoute } from './device'
import { createPlay, type Play } from './play'
import { createQuality, requiredSize } from './viewQuality'
import { createBackdrop, plumePreview } from './warm'

type Route = TestRoute | 'game' | 'standby'

export function frameSize(route: Route, canvas: HTMLCanvasElement, scale: number) {
  const fixed = requiredSize(route)
  if (fixed) return fixed
  return [canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio * scale] as const
}

function taskWorker(domain: 'terrain' | 'stars') {
  if (domain === 'terrain') throw new RangeError('No terrain jobs in orbital flight')
  return new Worker(new URL('../workers/stars.worker.ts', import.meta.url), { type: 'module' })
}

function options(route: Route) {
  const settings = route === 'game' ? readSettings() : defaultSettings()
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
): Promise<MeasuredFlight> {
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.id = 'space'
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Spaceflight view')
  canvas.textContent = 'A browser with canvas support is required for the spaceflight view.'
  canvas.style.visibility = 'hidden'
  document.querySelector('#space')!.replaceWith(canvas)
  const root = document.createElement('div')
  root.hidden = true
  document.querySelector('#hud')!.append(root)
  const system = solarSystem()
  const { settings, compact } = options(route)
  const seed = 1
  const random = createRandom(seed)
  const jobs = createJobs(taskWorker)
  const worlds = createWorldFactory(jobs, random.fork('worlds'))
  const belt = system.belt
  let globe: Subsystem | undefined
  let loading = false
  let renderer: Renderer | undefined
  let loop: Loop | undefined
  let player: Play | undefined
  let stopped = false
  let ready = false
  let resizeNeeded = true
  let scale = 0
  const events = new AbortController()
  const backdrop = createBackdrop()
  const observer = new ResizeObserver(() => {
    resizeNeeded = true
  })
  function dispose() {
    if (stopped) return
    stopped = true
    ready = false
    events.abort()
    observer.disconnect()
    loop?.dispose()
    player?.dispose()
    renderer?.dispose()
    jobs.dispose()
    root.remove()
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
      (body, prefs) => {
        const world = worlds(body, prefs)
        if (body.id === 'earth') {
          globe = world
          loading = true
        }
        return world
      },
      belt ? { belt, random: random.fork('belt/' + system.star.id) } : undefined,
    )
    if (stopped) {
      gpu.dispose()
      throw signal.reason
    }
    renderer = gpu
    const limit = gpu.stats().maxTextureSize
    const maxTextureSize =
      typeof limit === 'number' ? limit : gpu.backend === 'webgl2' ? textureLimit(canvas) : 8192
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
    const play = createPlay({
      canvas,
      root,
      settings,
      qualityNotice: quality.notice,
      system,
      seed,
      random,
      isolated: route !== 'game',
      automated: route !== 'game' && route !== 'native',
      diagnostics: () => ({
        renderer: gpu.stats(),
        backdrop: backdrop.stats(),
        quality: { preferred: settings.preset, active: quality.active() },
        jobs: jobs.stats(),
        clock: loop?.stats() ?? {},
        earth: globe?.stats() ?? {},
      }),
    })
    player = play
    const forRenderer = quality.presentation(play.read())
    const fixed = requiredSize(route)
    let appliedPreset: Session['settings']['preset'] | undefined
    function draw(session: Session, seconds: number) {
      if (stopped) throw new Error('Inactive graphics device')
      const ratio = window.devicePixelRatio * settings.scale
      const changed = resizeNeeded || ratio !== scale
      if (changed) {
        resizeNeeded = false
        scale = ratio
        const [width, height, pixelRatio] = frameSize(route, canvas, settings.scale)
        gpu.resize(width, height, pixelRatio)
      }
      const pose = play.pose(canvas.width / canvas.height)
      const frame = forRenderer(session)
      // Keep submitting through the first ready frame. A higher-resolution
      // world may replace the current one during this very draw.
      const waiting = loading
      if (waiting && globe?.stats().status !== 'loading') loading = false
      if (backdrop.skip(frame, route === 'game', changed || waiting, pose)) return
      gpu.draw(frame, pose, seconds)
      if (changed || appliedPreset !== frame.settings.preset) {
        if (fixed && (canvas.width !== fixed[0] || canvas.height !== fixed[1]))
          throw new Error('Required display size unavailable')
        appliedPreset = frame.settings.preset
        quality.applied(gpu.stats())
      }
    }
    observer.observe(canvas)
    // Use the hidden submission that requests Earth, before the texture
    // wait. A separate fourth draw can block on the driver queue.
    draw(plumePreview(play.update(0, 0)), 0)
    const start = performance.now()
    while (globe?.stats().status !== 'ready') {
      if (stopped) throw signal.reason
      if (!globe || globe.stats().status === 'failed' || performance.now() - start > 25000)
        throw new Error('Earth textures unavailable')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16))
    }
    // Both prepared views use the real coasting state.
    play.dispatch({ type: 'view', view: 'cockpit' })
    draw(play.update(0, 0), 0)
    play.dispatch({ type: 'view', view: 'chase' })
    draw(play.update(0, 0), 0)
    signal.throwIfAborted()
    play.release()
    ready = true
    canvas.dataset.backend = gpu.backend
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
    return { play, canvas, backend: gpu.backend, draw, ready: () => ready, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

function textureLimit(canvas: HTMLCanvasElement): number {
  const gl = canvas.getContext('webgl2')
  return gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) : 0
}
