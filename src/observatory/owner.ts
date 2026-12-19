import type { JobPool } from '../core/contracts'
import {
  targets,
  type Command,
  type CreateDeck,
  type Instrument,
  type Key,
  type ObservationContext,
  type OpenInstrument,
  type Preferences,
  type Reading,
  type Target,
  type View,
} from './contracts'
import { optics } from './renderer'
import { resolveTarget, SelectionError } from './session'

const discInterval = 1000 / 60
const roundingMs = 1

export type Acquisition = Omit<ObservationContext, 'renderer'>
export type InstrumentLoader = (
  key: Key,
) => Promise<OpenInstrument | { prepare(context: Acquisition): Promise<OpenInstrument> }>

export function createOwner(
  host: HTMLElement,
  settings: Preferences,
  jobs: JobPool,
  close: () => void,
  createDeck: CreateDeck,
  load: InstrumentLoader,
  initial: Key,
  restart: (next: Key) => void,
) {
  const lifetime = new AbortController()
  const events = { signal: lifetime.signal }
  const canvas = document.createElement('canvas')
  const drawn = new Event('observatory-draw')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const deck = createDeck(host, canvas, send, settings)
  const graphics = optics(canvas, lost)
  let key = initial
  let phase: Reading['phase'] = 'loading'
  let current: AbortController | undefined
  let instrument: Instrument | undefined
  let opening: Promise<void> = Promise.resolve()
  let failed = false
  const smoothDisc = settings.preset === 'high' || settings.preset === 'ultra'
  let frame: number | undefined
  let lastDraw: number | undefined
  let lastCallback = 0
  let nextDiscDraw = 0
  let draws = 0
  let playing = false,
    dirty = false,
    resized = true
  const view: View = { x: 0, y: 0, zoom: 1, alternate: false, seconds: 0 }

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = lastDraw = undefined
  }
  function retire() {
    stop()
    graphics.clearFirst()
    current?.abort()
    current = undefined
    canvas.style.visibility = 'hidden'
    playing = false
    const previous = instrument
    instrument = undefined
    previous?.dispose()
  }
  function error(message: string) {
    retire()
    phase = 'error'
    deck.update({ phase, key, message })
  }
  function lost() {
    if (events.signal.aborted) return
    failed = true
    error('Graphics interrupted. Try again to reopen this view.')
    void opening.then(graphics.dispose)
  }
  function ready() {
    phase = 'ready'
    deck.update({ phase, key, legend: instrument!, playing })
  }
  function schedule() {
    if (frame === undefined && instrument && !document.hidden) frame = requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = undefined
    if (!instrument || document.hidden) return
    if (smoothDisc && playing && key === 'hole' && !view.alternate) {
      // Carry the deadline across fast callbacks so 90/144 Hz displays don't
      // lose the fractional interval. A full display gap drops any backlog.
      if (dirty || now - lastCallback >= discInterval - roundingMs) nextDiscDraw = now
      lastCallback = now
      if (now + roundingMs < nextDiscDraw) return schedule()
      nextDiscDraw += discInterval
    } else if (!dirty && lastDraw !== undefined && now - lastDraw < 1000 / 24) return schedule()
    try {
      graphics.check()
      if (!dirty && graphics.pending()) return schedule()
      if (resized) graphics.resize()
      resized = dirty = false
      if (playing && lastDraw !== undefined) view.seconds += (now - lastDraw) / 1000
      lastDraw = now
      instrument.draw(view)
      graphics.check()
      draws++
      canvas.dispatchEvent(drawn)
      if (phase === 'loading') {
        if (playing) graphics.firstDraw()
        canvas.style.visibility = 'visible'
        ready()
      }
      if (playing) schedule()
    } catch {
      error('Could not draw this view. Select the target again.')
    }
  }

  async function prepare(request: AbortController, target: Target) {
    const { signal } = request
    let message = 'Could not verify the record. Select the target again.'
    try {
      const [session, module] = await Promise.all([
        resolveTarget(target, jobs, signal),
        load(target.key).catch(() => {
          throw new SelectionError(
            'Could not load this instrument. Check your connection and try again.',
          )
        }),
      ])
      session.check()
      message = target.name + ' optics unavailable. Try again or select another target.'
      // A WebGL context request can block on outstanding flight draws.
      // Let the selected instrument acquire its CPU inputs while they drain.
      const inputs = { target, ...session, settings, signal }
      const open = typeof module === 'function' ? module : await module.prepare(inputs)
      session.check()
      const renderer = await graphics.get()
      const check = () => {
        session.check()
        graphics.check()
      }
      check()
      // Only the actual renderer borrower must drain before the next open.
      // A slow module transfer can never hold up a newer selection.
      await opening
      check()
      graphics.resize()
      const install = async () => {
        const next = await open({ ...inputs, renderer, check })
        try {
          check()
        } catch (reason) {
          next.dispose()
          throw reason
        }
        instrument = next
        playing = !!next.moving && !settings.reducedMotion && !reduced.matches
        dirty = true
        schedule()
      }
      const started = install()
      opening = started.catch(() => {})
      await started
    } catch (reason) {
      if (!signal.aborted) error(reason instanceof SelectionError ? reason.message : message)
    }
  }
  function select(next: Key) {
    const target = targets.find((entry) => entry.key === next)
    if (!target) return error('Unknown target. Choose a listed observation.')
    if (failed) return restart(next)
    retire()
    key = next
    Object.assign(view, { x: 0, y: 0, zoom: 1, alternate: false, seconds: 0 })
    phase = 'loading'
    deck.update({ phase, key })
    if (!document.hidden) void prepare((current = new AbortController()), target)
  }
  function send(command: Command) {
    if (events.signal.aborted) return
    if (command.type === 'close') return close()
    if (command.type === 'select') return select(command.key)
    if (!instrument || phase !== 'ready' || document.hidden) return
    if (command.type === 'aim') Object.assign(view, command.aim)
    else if (instrument.moving) {
      playing = command.playing
      lastDraw = undefined
      ready()
    }
    dirty = true
    schedule()
  }
  function resize() {
    resized = dirty = true
    schedule()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas.parentElement!)
  window.addEventListener('resize', resize, events)
  reduced.addEventListener(
    'change',
    () => {
      if (reduced.matches && playing) {
        playing = false
        if (!dirty) stop()
        if (phase === 'ready') ready()
      }
    },
    events,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      stop()
      if (phase === 'loading') select(key)
      else if (!document.hidden) resize()
    },
    events,
  )
  select(key)
  return {
    stats: () => ({
      phase,
      key,
      draws,
      playing,
      backend: graphics.backend(),
      seconds: view.seconds,
    }),
    dispose() {
      if (events.signal.aborted) return
      lifetime.abort()
      observer.disconnect()
      retire()
      deck.dispose()
      void opening.then(graphics.dispose)
    },
  }
}
