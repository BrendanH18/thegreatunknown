/* global __CONTACT__,document,window,location,performance,requestAnimationFrame,cancelAnimationFrame,AbortController,structuredClone,ResizeObserver */
import { createMission } from '../pilot-release/mission'
import { opener } from '../earth-pilot/open'
import { receive } from '../orbital-descent/receiver.mjs'

import { bind } from '../return-instruments/press.mjs'
import { returnOptics } from '../return-optics/index.mjs'
import { pace, resolution } from '../return-view/pace'
import { createDisplay, skiffEye } from '../entry-camera/index.mjs'
import { advancing, choices, phase } from '../pilot-release/mission'
import { instruments } from './instruments.mjs'

export function mountReturn() {
  const accepted = receive(
    '<main data-stage="opening">\n      <section aria-label="Flight view" tabindex="-1"></section>\n      <div id="study"></div>\n      <div class="ri-console">\n        <h1>Preparing Earth</h1>\n        <p id="reading"></p>\n        <div class="ri-actions" role="group" aria-label="Flight decisions"></div>\n      </div>\n      <output aria-live="polite"></output>\n      <pre hidden></pre>\n    </main>',
    "* {\n  box-sizing: border-box;\n}\nbody {\n  margin: 0;\n  background: #020306;\n  color: #f7f7ed;\n  font:\n    14px/1.4 system-ui,\n    sans-serif;\n  font-variant-numeric: tabular-nums;\n}\nmain,\nsection {\n  position: absolute;\n  inset: 0;\n}\ncanvas {\n  display: block;\n  width: 100%;\n  height: 100%;\n}\n.ri-console,\n#study,\noutput,\npre {\n  position: absolute;\n  left: max(12px, env(safe-area-inset-left));\n  max-width: calc(100% - 24px);\n  text-shadow:\n    0 1px 2px #05080c,\n    0 0 4px #05080c;\n}\n#study {\n  top: max(12px, env(safe-area-inset-top));\n  max-width: calc(100% - 172px);\n  font-size: 11px;\n  letter-spacing: 0.12em;\n  text-transform: uppercase;\n}\nh1,\np {\n  width: fit-content;\n  margin: 0;\n  background: #071116b8;\n  padding: 2px 7px;\n  border-radius: 3px;\n}\nh1 {\n  font-size: 15px;\n  font-weight: 620;\n}\np {\n  font:\n    13px/1.35 ui-monospace,\n    monospace;\n}\n.ri-console {\n  bottom: max(8px, env(safe-area-inset-bottom));\n}\n.ri-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n}\nbutton {\n  color: inherit;\n  font: inherit;\n  font-weight: 600;\n  background: #0b121bd9;\n  border: 1px solid #fbfcfa75;\n  border-radius: 6px;\n  padding: 5px 10px;\n  min-width: 44px;\n  min-height: 44px;\n  margin-top: 5px;\n  touch-action: manipulation;\n}\nbutton[data-command='pause'],\nbutton[data-command='resume'],\nbutton[data-command='abort'] {\n  position: fixed;\n  top: max(8px, env(safe-area-inset-top));\n  margin: 0;\n}\nbutton[data-command='pause'],\nbutton[data-command='resume'] {\n  right: calc(max(12px, env(safe-area-inset-right)) + 72px);\n}\nbutton[data-command='abort'] {\n  right: max(12px, env(safe-area-inset-right));\n}\nbutton[data-command='reverse'] {\n  order: 2;\n}\nbutton:hover,\nbutton:focus-visible,\nbutton[data-command='begin'],\nbutton[data-command='brake'],\nbutton[data-command='approach'],\nbutton[data-command='lower'],\nbutton[data-command='depart'] {\n  color: #041019;\n  background: #f7f7ed;\n}\n@media (max-width: 400px) {\n  .ri-actions {\n    gap: 4px;\n  }\n  button {\n    padding-inline: 7px;\n    font-size: 13px;\n  }\n  p {\n    font-size: 12px;\n  }\n}\nbutton:focus-visible {\n  outline: 3px double #111;\n  outline-offset: -5px;\n}\noutput {\n  top: 42%;\n  max-width: min(33em, 85%);\n  background: #090e15ec;\n  overflow-wrap: anywhere;\n}\noutput:not(:empty),\npre {\n  padding: 10px;\n}\npre {\n  top: 36px;\n  max-height: 42vh;\n  overflow: auto;\n  background: #0a0f18ed;\n}\n",
  )
  const root = document.querySelector('main')
  const host = root.querySelector('section')
  const panel = instruments(root)
  const draft = location.search === '?rehearsal'
  const rehearsal = draft || location.search === '?accelerated'
  const backend = accepted.backend
  const clock = pace(rehearsal)
  const size = resolution(host.clientWidth, host.clientHeight, draft)
  const owner = new AbortController()
  const { signal } = owner
  const now = () => performance.now()
  const report = {
    backend,
    rehearsal,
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
  let pending = false
  let side = 1
  const reset = bind(root, host, (b) => request(b.dataset.command), signal)
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented)
        return
      reset()
      request('pause')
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

  function end(error) {
    if (signal.aborted) return
    failure = error
    stopOpening.abort()
    cold.remove()
    cancelAnimationFrame(frame)
    owner.abort()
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
  function stage() {
    if (signal.aborted || document.hidden) return
    pending = true
    const page = flight.read()
    panel.buttons(choices(page, true))
    if (page.opening) panel.show(page, report)
    root.dataset.stage = page.opening ? 'loading' : 'staging'
    if (!page.opening) frame = requestAnimationFrame(draw)
  }

  function request(key) {
    if (signal.aborted || document.hidden || !flight) return
    try {
      const page = flight.read()
      if (!pending && page !== active) return
      if (!pending && key === 'reverse') {
        if (!flight.withdraw(page)) return
        side *= -1
      } else if (!pending && key === 'close' && page.done) {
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
        if (!flight.send(key, page)) throw Error('Rejected command ' + key)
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
    if (p.phase === 'airborne' && report.air.at(-1)?.sample.tick !== p.tick) {
      if (report.air.length >= 60 || p.steps !== report.air.length + 1)
        throw Error('Unshown airborne interval')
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
    panel.show(page, report)
    const list = choices(page, false)
    panel.buttons(page.done ? ['reverse', 'close'] : [...list, 'reverse'])
    if (advancing(page)) frame = requestAnimationFrame(draw)
  }

  function draw(time) {
    frame = undefined
    if (signal.aborted || document.hidden) return
    try {
      if (!pending) {
        const limit = clock.grant(time)
        if (!limit) {
          frame = requestAnimationFrame(draw)
          return
        }
        const start = now()
        const count = flight.step(limit, rehearsal ? 8 : 3)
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

  async function visit(scene, display) {
    view = display
    stopOpening.abort()
    cold.remove()
    const canvas = scene.renderer.domElement
    canvas.setAttribute('aria-label', 'Earth return over procedural terrain')
    scene.life.signal.addEventListener('abort', () => end(Error('Display lost')), { signal })
    const rect = [host.clientWidth, host.clientHeight]
    const resize = new ResizeObserver(() => {
      if (rect[0] !== host.clientWidth || rect[1] !== host.clientHeight)
        end(Error('Viewport changed'))
    })
    resize.observe(host)
    document.addEventListener(
      'visibilitychange',
      () => {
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
      await new Promise((resolve) => {
        wake = resolve
      })
    } finally {
      resize.disconnect()
      canvas.remove()
    }
  }

  const stopOpening = new AbortController()
  const cold = document.createElement('button')
  cold.textContent = 'End trial'
  cold.type = 'button'
  cold.style.cssText = 'position:fixed;bottom:12px;right:12px'
  root.append(cold)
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
        if (e.key === '`') panel.toggle()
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
    panel.label(backend, rehearsal, __CONTACT__.setting)
    await returnOptics({
      readStars: accepted.readStars,
      id: backend,
      ...size,
      loadCoast: (request) => accepted.loadCoast(request),
      signal,
      visit,
      createDisplay,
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
      flight = view = wake = undefined
      panel.finish(failure)
    })
}
