import { createRandom } from '../core'
import type { Session } from '../core/contracts'
import { createMix } from './mix'
import { level, observeFrame, reading, type Reading } from './soundCheckTiming'
import './soundCheck.css'

declare const __BUILD_SHA__: string
const now = () => performance.now()
const duration = 3500
const deadline = 8000
const format = (ms: number | null) => (ms === null ? '—' : ms.toFixed(1) + ' ms')

// Route only this private mix through the meter. Web Audio methods and
// getters require their native receiver. No prototype or shared context edits.
function preview(ctx: AudioContext, session: Session, volume: number) {
  const meter = ctx.createAnalyser()
  const gate = ctx.createGain()
  meter.connect(gate).connect(ctx.destination)
  const view = new Proxy(ctx, {
    get(target, key) {
      if (key === 'destination') return meter
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const mix = createMix(view, createRandom(402))
  // A blocked UI timer must never leave a sustained preview playing.
  const end = ctx.currentTime + duration / 1000
  gate.gain.setValueAtTime(1, end - 0.1)
  gate.gain.linearRampToValueAtTime(0, end)
  mix.update({ ...session, settings: { ...session.settings, volume } })
  const samples = new Float32Array(meter.fftSize)
  return {
    signal() {
      meter.getFloatTimeDomainData(samples)
      return samples.some((x) => Number.isFinite(x) && x !== 0)
    },
    dispose() {
      gate.disconnect()
      meter.disconnect()
      mix.dispose()
    },
  }
}

/** Mount in a dedicated host with a stationary, unpaused test Session. */
export function mountSoundCheck(root: HTMLElement, session: Session) {
  if (root.querySelector('.sound-check')) throw Error('Sound check is already mounted')
  const mountedMs = now()
  const host = document.createElement('section')
  host.className = 'sound-check'
  host.setAttribute('aria-label', 'Sound check')
  host.innerHTML = `
    <header><span class="orbit" aria-hidden="true"></span>Flight lab <small>Local only</small></header>
    <h2>Sound check</h2>
    <p>Lower your volume first. Play a quiet 3.5-second orbital score or compare frame timing in silence.</p>
    <div class="buttons">
      <button type="button" class="play">Play preview</button>
      <button type="button" class="silent">Silent control</button>
      <button type="button" class="stop" disabled>Stop</button>
    </div>
    <strong role="status">Ready. Sound is off.</strong>
    <p class="hint">To test recovery, switch tabs during the preview. Return and choose Wake sound.</p>
    <div class="results" hidden>
      <h3></h3><dl></dl>
      <p class="hint">Timing starts at your tap. The browser detects signal internally and may estimate output delay. Speaker latency is unknown. A dash means no reading.</p>
      <a download="sound-check.json"></a>
    </div>
    <footer>No microphone, recording or upload. The last 20 results stay in this tab unless you download a copy.</footer>`
  root.append(host)
  const button = (name: string) => host.querySelector<HTMLButtonElement>('.' + name)!
  const play = button('play'),
    silent = button('silent'),
    stop = button('stop')
  const status = host.querySelector('strong')!
  const link = host.querySelector('a')!
  const history: Reading[] = []
  let current: Reading | undefined
  let context: AudioContext | undefined
  let graph: ReturnType<typeof preview> | undefined
  let startClock = 0,
    frame = 0,
    timer = 0
  let returned: number | undefined
  let disposed = false,
    busy = false
  let url = ''
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }

  function controls() {
    play.disabled = !!current || busy || document.hidden
    play.textContent = context && !current ? 'Wake sound' : 'Play preview'
    silent.disabled = play.disabled || !!context
    stop.disabled = !context && !current
  }
  function releaseUrl() {
    if (url) URL.revokeObjectURL(url)
    url = ''
  }
  function publish(row: Reading) {
    history.push(row)
    if (history.length > 20) history.shift()
    host.querySelector<HTMLElement>('.results')!.hidden = false
    host.querySelector('h3')!.textContent =
      row.mode + ' · ' + row.callbacks + (row.callbacks === 1 ? ' frame' : ' frames')
    const list = host.querySelector('dl')!
    list.replaceChildren()
    for (const [label, value] of [
      ['Resume resolved', row.runningMs],
      ['First signal', row.signalMs],
      ['First callback', row.firstCallbackMs],
      ['Longest gap', row.maxCallbackGapMs],
      ['Clock advanced', row.clockMs],
      ['Output estimate', row.outputEstimateMs],
    ] as const) {
      const term = document.createElement('dt'),
        detail = document.createElement('dd')
      term.textContent = label
      detail.textContent = format(value)
      list.append(term, detail)
    }
    releaseUrl()
    const json = JSON.stringify(
      { version: 1, sha: __BUILD_SHA__, mountedMs, readings: history },
      null,
      2,
    )
    try {
      link.href = url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      link.textContent =
        'Download JSON · ' + history.length + (history.length === 1 ? ' result' : ' results')
    } catch {
      link.removeAttribute('href')
      link.textContent = 'Local download unavailable'
    }
  }
  function finish(reason: string) {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    graph?.dispose()
    graph = undefined
    if (current) {
      current.outcome = reason
      current.elapsedMs = now() - current.inputMs
      if (!disposed) publish(current)
      current = undefined
    }
    status.textContent = reason
  }
  function close(reason: string) {
    finish(reason)
    const ctx = context
    if (ctx) {
      returned = undefined
      ctx.onstatechange = null
      context = undefined
      busy = true
      void ctx.close().then(
        () => {
          busy = false
          controls()
        },
        () => {
          busy = ctx.state !== 'closed'
          if (busy) {
            context = ctx
            status.textContent = 'Could not close. Press Stop again.'
          }
          controls()
        },
      )
    }
    controls()
  }

  function interrupt() {
    const ctx = context
    if (!ctx || !graph) return close('Interrupted. Start again.')
    finish(document.hidden ? 'Backgrounded' : 'Interrupted')
    status.textContent = 'Sound is off. Choose Wake sound to resume.'
    busy = true
    controls()
    timer = window.setTimeout(() => close('Wake expired. Start again.'), 60000)
    const pending = ctx.state === 'running' ? ctx.suspend() : Promise.resolve()
    void pending.then(
      () => {
        if (ctx !== context) return
        busy = false
        controls()
      },
      () => {
        if (ctx === context) close('Unable to suspend. Start again.')
      },
    )
  }
  function visibility() {
    if (document.hidden && current) interrupt()
    if (!document.hidden && context && !current) returned = now()
    controls()
  }
  function tick() {
    const row = current
    if (!row) return
    if (document.hidden) return interrupt()
    const ctx = context
    if (graph && ctx?.state !== 'running') return interrupt()
    observeFrame(
      row,
      now(),
      ctx?.state === 'running' && ctx.currentTime > startClock,
      !!graph && row.signalMs === null && graph.signal(),
    )
    frame = requestAnimationFrame(tick)
  }
  async function start(event: MouseEvent, sound: boolean) {
    if (
      disposed ||
      busy ||
      current ||
      document.hidden ||
      !event.isTrusted ||
      navigator.userActivation?.isActive === false ||
      (!sound && context)
    )
      return
    const input = now()
    const volume = sound ? level(session.settings.volume) : 0
    const row = (current = reading(!sound ? 'Silent' : context ? 'Wake' : 'Preview', input, volume))
    if (returned !== undefined) row.returnToTapMs = input - returned
    returned = undefined
    clearTimeout(timer)
    controls()
    frame = requestAnimationFrame(tick)
    function complete() {
      close(
        !sound
          ? 'Silent control complete'
          : !volume
            ? 'Muted'
            : row.signalMs === null
              ? 'No signal observed'
              : 'Preview complete',
      )
    }
    if (!sound) {
      status.textContent = 'Measuring in silence…'
      timer = window.setTimeout(complete, duration)
      return
    }
    status.textContent = 'Starting audio…'
    timer = window.setTimeout(() => close('Start timed out. Try again.'), deadline)
    try {
      const before = now()
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' })
        row.constructMs = now() - before
      }
      const ctx = context
      ctx.onstatechange = () => {
        if (ctx !== context) return
        if (ctx.state === 'closed') close('Audio closed. Try again.')
        else if (graph && ctx.state !== 'running') interrupt()
      }
      startClock = ctx.currentTime
      const call = now()
      const pending = ctx.resume()
      row.resumeCallMs = now() - call
      await pending
      if (current !== row) return
      if (document.hidden || ctx.state !== 'running' || now() - input >= deadline)
        return close('Start interrupted. Try again.')
      row.runningMs = now() - input
      if (Number.isFinite(ctx.outputLatency) && ctx.outputLatency > 0)
        row.outputEstimateMs = 1000 * ctx.outputLatency
      const build = now()
      graph = preview(ctx, session, volume)
      row.graphMs = now() - build
      status.textContent = volume ? 'Playing quietly…' : 'Muted. Checking the clock…'
      clearTimeout(timer)
      timer = window.setTimeout(complete, duration)
    } catch {
      if (current === row) close('Audio unavailable. Try again or use silence.')
    }
  }
  play.onclick = (e) => void start(e, true)
  silent.onclick = (e) => void start(e, false)
  stop.onclick = () => close('Stopped')
  link.onclick = (e) => {
    if (!e.isTrusted) e.preventDefault()
  }
  document.addEventListener('visibilitychange', visibility, options)
  window.addEventListener('pagehide', () => close('Page left. Start again.'), options)
  window.addEventListener('pageshow', controls, options)
  controls()
  return () => {
    if (disposed) return
    disposed = true
    lifetime.abort()
    close('Stopped')
    releaseUrl()
    host.remove()
  }
}
