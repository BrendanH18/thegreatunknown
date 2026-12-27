/* global __CONTACT__,console,document,window,performance,requestAnimationFrame,cancelAnimationFrame,AbortController,structuredClone */
import { advancing, choices, createMission, phase } from '../pilot-release/mission'
import { opener } from '../earth-pilot/open'
import { receive } from '../orbital-descent/receiver.mjs'

import { bind } from '../return-instruments/press.mjs'
import { returnOptics } from '../return-optics/index.mjs'
import { pace, resolution } from '../return-view/pace'
import { createDisplay, skiffEye } from '../entry-camera/index.mjs'
import { mountCockpit } from '../return-cockpit/index.mjs'
import { returnAudio } from '../return-audio/index.mjs'
import { openSunset } from '../../worlds/surface-sunset/index.mjs'
import { canWatch, instruments, shell } from './instruments.mjs'
import sheet from './deck.css?inline'

export function mountReturn() {
  const accepted = receive(shell, sheet)
  const root = document.querySelector('main')
  const host = root.querySelector('section')
  const panel = instruments(root)
  const deck = root.querySelector('.ri-console')
  const backend = accepted.backend
  const size = resolution(host.clientWidth, host.clientHeight, accepted.quality, accepted.scale)
  let clock = pace(true)
  let preferredFast = true
  let deciding = false
  const owner = new AbortController()
  const { signal } = owner
  const now = () => performance.now()
  const report = {
    backend,
    mapWidth: accepted.mapWidth,
    quality: accepted.quality,
    fast: true,
    size,
    frames: 0,
    held: 0,
    maxWait: 0,
    maxStep: 0,
    handoverMs: null,
    air: [],
    mapPeak: 0,
    requests: [],
    history: [],
  }
  let flight, view, active, wake, frame, eye, stagingSince, failure
  let scene, cockpit, audio, watch, completed
  let pending = false
  let side = 1
  const reset = bind(root, host, (b) => request(b.dataset.command), signal)
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        watch ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      if (event.key === 'Escape' && !view) return end()
      if (!view || (event.key !== 'Escape' && event.key.toLowerCase() !== 'p')) return
      const page = flight.read()
      const key = page.paused ? 'resume' : 'pause'
      if (!choices(page, pending).includes(key)) return
      event.preventDefault()
      reset()
      request(key)
    },
    { signal },
  )

  window.readReturn = () =>
    structuredClone({
      ...report,
      eye,
      active,
      side,
      pending,
      status: root.dataset.stage,
      view: !signal.aborted ? view?.stats() : undefined,
    })

  function leavePreview() {
    if (!watch) return
    watch.dispose()
    watch = undefined
    deck.hidden = false
  }
  function end(error) {
    if (signal.aborted) return
    failure = error
    leavePreview()
    stopOpening.abort()
    cold.remove()
    cancelAnimationFrame(frame)
    owner.abort()
    audio?.dispose()
    cockpit?.dispose()
    panel.buttons([])
    wake?.()
  }
  function stopWork() {
    cancelAnimationFrame(frame)
    frame = stagingSince = undefined
    reset()
    clock.reset()
    view?.cancel()
  }
  function setPace(fast) {
    if (fast === report.fast) return
    report.fast = fast
    clock = pace(fast)
  }
  function stage() {
    if (signal.aborted || document.hidden || watch) return
    pending = true
    const page = flight.read()
    panel.buttons(choices(page, true), report.fast)
    if (page.opening) panel.show(page, report)
    root.dataset.stage = page.opening ? 'loading' : 'staging'
    if (!page.opening) frame = requestAnimationFrame(draw)
  }

  function request(key) {
    if (signal.aborted || document.hidden || watch || !view) return
    try {
      const page = flight.read()
      if (!pending && page !== active) return
      if (!pending && key === 'speed' && !page.done) {
        if (deciding) return
        preferredFast = !preferredFast
        setPace(preferredFast)
        return panel.speed(report.fast)
      }
      if (!pending && key === 'sunset' && canWatch(page)) {
        if (!flight.withdraw(page)) return
        stopWork()
        deck.hidden = true
        root.dataset.stage = 'sunset'
        watch = openSunset({
          host,
          scene,
          view,
          picture: page.picture,
          onClose() {
            watch = undefined
            deck.hidden = false
            host.focus({ preventScroll: true })
            stage()
          },
        })
        return
      }
      if (!pending && key === 'reverse') {
        if (!flight.withdraw(page)) return
        side = side === 1 ? -1 : side === -1 ? 2 : 1
      } else if (!pending && key === 'close' && page.done) {
        completed = phase(page)
        return end()
      } else {
        if (!choices(page, pending).includes(key)) return
        report.requests.push({ action: key, tick: page.picture.tick, time: page.picture.time })
        if (report.requests.length > 128) report.requests.shift()
        if (key === 'land') {
          stopWork()
          flight.land(page).then((ok) => {
            if (!signal.aborted) {
              if (!ok) return end(Error('Gate expired'))
              stage()
            }
          }, end)
          return stage()
        }
        if (!flight.send(key, page) && flight.read() === page)
          throw Error('Rejected command ' + key)
        if (key === 'abort') return end()
      }
      stopWork()
      stage()
    } catch (e) {
      end(e)
    }
  }

  function publish(page) {
    const receipt = view.present()
    const craft = view.stats().craft
    if (craft?.tick !== page.picture.tick || craft.side !== side) throw Error('Stale craft')
    if (!receipt || !flight.publish(page, receipt)) throw Error('Image and state disagree')
    active = page
    eye = receipt
    pending = false
    if (stagingSince !== undefined) report.maxWait = Math.max(report.maxWait, now() - stagingSince)
    stagingSince = undefined
    report.frames++
    const p = page.picture
    // Wait resumes a short, live decision window. Keep it at real time
    // through pauses and camera changes, then restore the pilot's pace.
    if (!page.paused) deciding = p.phase === 'deferred'
    setPace(preferredFast && !deciding)
    if (p.phase === 'airborne' && report.air.at(-1)?.sample.tick !== p.tick) {
      // Keep only recent displayed endpoints. The pilot validates each
      // intervening 60 Hz tick, including batches that stop at a decision.
      if (report.air.length === 64) report.air.shift()
      report.air.push({ sample: p.accepted, radial: p.clearance, eye: receipt.clearance, side })
    }
    const last = report.history.at(-1)
    const s = page.picture
    if (last?.state !== phase(page) || last.side !== side || last.permitted !== s.permitted) {
      report.history.push({
        state: phase(page),
        side,
        tick: s.tick,
        time: s.time,
        fuel: s.fuel,
        clearance: s.clearance,
        permitted: s.permitted,
        pose: s.ship.position,
      })
      if (report.history.length > 128) report.history.shift()
    }
    root.dataset.stage = phase(page)
    panel.show(page, report, deciding)
    cockpit.show(page, side)
    audio.show(page)
    const list = page.done ? ['reverse', 'close'] : ['speed', 'reverse', ...choices(page, false)]
    if (canWatch(page)) list.push('sunset')
    panel.buttons(list, report.fast, deciding)
    if (advancing(page)) frame = requestAnimationFrame(draw)
  }

  function draw(time) {
    frame = undefined
    if (signal.aborted || document.hidden || watch) return
    try {
      if (!pending) {
        const limit = clock.grant(time)
        if (!limit) {
          frame = requestAnimationFrame(draw)
          return
        }
        const start = now()
        const count = flight.step(limit, report.fast ? 8 : 3)
        if (!Number.isInteger(count) || count < 0 || count > limit)
          throw Error('Invalid flight slice')
        const duration = now() - start
        if (active.mode === 'arming') report.handoverMs = duration
        report.maxStep = Math.max(report.maxStep, duration)
        if (flight.read().picture.tick !== active.picture.tick + count) throw Error('Tick mismatch')
        if (count !== limit) clock.reset()
        pending = true
      }
      const page = flight.read()
      const s = page.picture
      const pose = skiffEye(s, size.width / size.height, side)
      if (view.stage(s, pose) === 'ready') return publish(page)
      stagingSince ??= now()
      if (now() - stagingSince > 30000) throw Error('Terrain preparation timed out')
      report.held++
      clock.reset()
      stage()
    } catch (error) {
      end(error)
    }
  }

  async function visit(world, display) {
    scene = world
    view = display
    stopOpening.abort()
    cold.remove()
    const canvas = scene.renderer.domElement
    canvas.setAttribute('aria-label', 'Earth return over procedural terrain')
    scene.life.signal.addEventListener('abort', () => end(Error('Display lost')), { signal })
    cockpit = mountCockpit(root.querySelector('.ri-gauges'))
    document.addEventListener(
      'visibilitychange',
      () => {
        leavePreview()
        stopWork()
        pending = true
        flight.setHidden(document.hidden)
        panel.buttons([])
        root.dataset.stage = 'hidden'
        if (!document.hidden) stage()
      },
      { signal },
    )
    try {
      publish(flight.read())
      host.prepend(canvas)
      host.focus({ preventScroll: true })
      await new Promise((resolve) => {
        wake = resolve
      })
    } finally {
      canvas.remove()
    }
  }

  const stopOpening = new AbortController()
  const cold = root.querySelector('.ri-cancel')
  cold.addEventListener('click', () => end(), { signal })
  document.addEventListener('visibilitychange', () => end(Error('Opening interrupted')), {
    signal: stopOpening.signal,
  })
  async function open() {
    window.addEventListener('pagehide', () => end(), { signal, once: true })
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat || e.isComposing) return
        if (!watch && e.key === '`') panel.toggle()
      },
      { signal },
    )
    const { bits, source, guide } = accepted
    signal.addEventListener('abort', accepted.dispose, { once: true })
    signal.throwIfAborted()
    if (document.hidden) throw Error('Opening interrupted')
    flight = createMission(
      bits,
      source,
      guide,
      accepted.bind(bits, opener(__CONTACT__), signal),
      signal,
    )
    if (flight.read().picture !== accepted.first) throw Error('Return picture changed')
    audio = returnAudio(root.querySelector('.ri-audio'), signal)
    await returnOptics({
      mapWidth: accepted.mapWidth,
      loadMaps: accepted.loadMaps,
      readStars: accepted.readStars,
      id: backend,
      ...size,
      loadCoast: (request) => accepted.loadCoast(request),
      signal,
      visit,
      createDisplay: (scene) => createDisplay({ ...scene, reducedMotion: accepted.reducedMotion }),
      first: flight.read().picture,
      observe(name, data) {
        if (name === 'maps') report.mapPeak = Math.max(report.mapPeak, data.bytes)
        if (name === 'committed' || name === 'closed') report[name] = data
      },
    })
  }
  open()
    .catch((error) => {
      if (!signal.aborted) end(error)
      else if (error !== signal.reason) failure ??= error
    })
    .finally(() => {
      end()
      flight = view = wake = scene = audio = cockpit = undefined
      deck.hidden = false
      if (failure) console.info('Earth Return interrupted', String(failure))
      panel.finish(failure, completed)
    })
}
