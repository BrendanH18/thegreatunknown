import { TerrainError } from '../return-coast/terrain'
import { arrivalTime } from '../../../src/flight/arrival'
import { limit, prefix, watch } from '../return-forecast/prefix'
import { evaluate, register, type Program } from '../return-forecast/check'
import './transfer.css'
import '../orbit-notice/notice.css'
import type { Session } from '../../../src/core/contracts'
import type { Width } from '../../../src/render/uploads/earthLoansBudget'
import { listen, submitted as observe } from '../orbit-hold'
import * as receiver from '../flying-return'
import type { Live, Publication } from '../flying-return'
import { installReturn } from '../../../src/ui/menuReturn'
import { flightPath, recovery, restart } from './recovery'

declare const __FORECAST__: Program

type Root = ReturnType<typeof receiver.connect>
type Ticket = Awaited<ReturnType<Root['prepare']>>
type Transferred = ReturnType<Root['claim']>
type Stamp = NonNullable<ReturnType<Parameters<Parameters<typeof listen>[0]>[0]>>
type Offer = {
  original: Stamp
  owner: Source
  root: Root
  publication: Publication
  controller: AbortController
  ticket?: Ticket
  bytes?: Uint8Array
}
type Source = { live: Live; signal: AbortSignal; loaded: boolean; slow: number }
const { connect } = receiver
const sources = new WeakMap<HTMLCanvasElement, Source>()
let controller: ReturnType<typeof install> | undefined
let release:
  | {
      ticks: Live['t']
      withdrawn: boolean
      lifetime: AbortSignal
      retired: boolean
      failed: boolean
    }
  | undefined

export function supply(
  canvas: HTMLCanvasElement,
  live: Live,
  signal: AbortSignal,
  loaded: boolean,
) {
  if (sources.has(canvas) || signal.aborted) throw Error('Invalid source')
  const source = { live, signal, loaded, slow: 0 }
  watch(live, signal)
  sources.set(canvas, source)
  signal.addEventListener(
    'abort',
    () => {
      sources.delete(canvas)
      controller?.revoke(source)
    },
    { once: true },
  )
}

// The old action owner relinquishes only its ticks. Every other disposal,
// including normal flight replacement, follows its existing path.
export function retiring(ticks: Live['t']) {
  if (!release || release.ticks !== ticks) return false
  if (release.withdrawn) throw Error('Repeated withdrawal')
  release.withdrawn = true
  return true
}

// Abort listeners can throw without propagating to the caller of abort().
// The current journey must reach its own final disposal before we can claim.
export function retired(signal: AbortSignal) {
  if (release && release.lifetime === signal) release.retired = true
}

// Only absorb an error during the synchronous withdrawal. In every other
// context preserve the original caller's exception behavior.
export function refuseTransfer(error: unknown) {
  if (!release) throw error
  release.failed = true
  console.info('Retirement issue', String(error))
}

export function refresh(canvas: HTMLCanvasElement, frame: Session) {
  return !!controller && canvas.id === 'space' && controller.fresh(frame)
}

export function submitted(
  canvas: HTMLCanvasElement,
  frame: Session,
  current: () => boolean,
  seconds: number,
  mapWidth: Width | undefined,
) {
  if (!controller || canvas.id !== 'space') return
  const source = sources.get(canvas)
  // A backend name says nothing about its speed. Use actual moving frames,
  // ignoring menus, a single long gap and frames frozen during preparation.
  if (source && frame.panel === 'flight' && !frame.flight.paused && seconds > 0) {
    source.slow = Math.max(0, Math.min(6, source.slow + (seconds > 0.1 ? 1 : -1)))
  }
  let stamp: Stamp | undefined
  if (frame.flight.paused) {
    const unlisten = listen((take) => {
      stamp = take()
    })
    try {
      observe(canvas, frame, current)
    } finally {
      unlisten()
    }
  }
  controller.update(stamp, source, frame, mapWidth)
}

export function mount(stop: () => void, signal: AbortSignal) {
  if (controller || signal.aborted) throw Error('Unavailable game')
  controller = install(stop, signal)
}

async function bounded(stream: ReadableStream<Uint8Array>, size: number) {
  const out = new Uint8Array(size)
  let offset = 0,
    complete = false
  const reader = stream.getReader()
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (chunk.value.byteLength > size - offset) throw Error('Terrain too large')
      out.set(chunk.value, offset)
      offset += chunk.value.byteLength
    }
    if (offset !== size) throw Error('Truncated terrain')
    complete = true
    return out
  } finally {
    if (!complete) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}
function install(stop: (() => void) | undefined, signal: AbortSignal) {
  if (!stop) throw Error('Missing source owner')
  const panel = document.createElement('section')
  panel.id = 'return-transfer'
  panel.setAttribute('aria-label', 'Earth Return')
  panel.hidden = true
  const title = document.createElement('strong')
  title.textContent = 'Earth Return'
  const info = document.createElement('p')
  info.setAttribute('role', 'status')
  info.tabIndex = -1
  let command = document.createElement('button')
  const cancel = document.createElement('button')
  command.type = cancel.type = 'button'
  cancel.textContent = 'Cancel'
  panel.append(title, info, command, cancel)
  document.body.append(panel)
  const events = new AbortController()
  const options = { signal: events.signal }
  let pending: Offer | undefined
  let requested: 'prepare' | 'claim' | undefined
  let shown: Stamp | undefined, bound: Source | undefined
  let transferring = false,
    closed = false
  let session: Transferred | undefined
  let stage = 'off',
    dirty = false
  let explicit = false
  let paused = false
  let freshOrbit = location.hash === '#fresh-orbit'
  const flights = location.hash === '#flights'
  if (freshOrbit || flights) history.replaceState(null, '', flightPath())
  installReturn((dispatch) => {
    if (closed || transferring || document.hidden) return
    const canvas = document.querySelector<HTMLCanvasElement>('#space')
    if (!canvas) return
    clear()
    explicit = true
    dirty = true
    if (!(sources.get(canvas)?.live.t.nav.paused ?? paused)) dispatch({ type: 'pause' })
  }, events.signal)
  if (flights) document.querySelector<HTMLButtonElement>('#hud .flights')?.click()
  function fresh(frame: Session) {
    if (!frame.flight.paused || frame.panel !== 'flight' || document.hidden) {
      if (stage !== 'off') clear()
      return false
    }
    return dirty
  }

  function show(key: string, description: string, text: string) {
    if (stage === key) return
    const focus = panel.contains(document.activeElement) || explicit
    explicit = false
    stage = key
    panel.dataset.phase = key
    panel.hidden = key === 'off'
    info.textContent = description
    // Withdraw the old element. A delayed activation must not become the
    // next command, even when the panel is in the same place.
    const next = document.createElement('button')
    next.type = 'button'
    command.replaceWith(next)
    command = next
    command.textContent = text
    command.hidden = !text
    cancel.hidden = key === 'off'
    cancel.textContent = key === 'preparing' || key === 'prepared' ? 'Cancel' : 'Back'
    if (focus && key !== 'off') (text ? command : cancel).focus({ preventScroll: true })
  }
  function revoke(owner: Source) {
    if (!transferring && bound === owner) clear()
  }
  function clear() {
    requested = undefined
    explicit = false
    const old = pending
    pending = undefined
    old?.controller.abort()
    shown = undefined
    bound = undefined
    show('off', '', '')
  }
  function back() {
    clear()
    document.querySelector<HTMLCanvasElement>('#space')?.focus({ preventScroll: true })
  }
  function close(reason?: string) {
    if (closed) return
    closed = true
    events.abort()
    clear()
    session?.dispose()
    session = undefined
    stop = undefined
    controller = undefined
    panel.remove()
    if (reason) recovery(reason)
  }
  function lost() {
    if (transferring || session) close('Transfer interrupted')
    else {
      clear()
      dirty = true
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      if (!transferring) close()
    },
    { once: true },
  )
  document.addEventListener('visibilitychange', lost, options)
  window.addEventListener('pagehide', lost, options)
  function other(event: Event) {
    if (
      event instanceof KeyboardEvent &&
      event.repeat &&
      (event.key === 'Enter' || event.key === ' ') &&
      panel.contains(event.target as Node)
    ) {
      event.preventDefault()
      return
    }
    if (
      event instanceof KeyboardEvent &&
      event.key === 'Escape' &&
      panel.contains(event.target as Node)
    ) {
      event.preventDefault()
      return back()
    }
    if (closed || transferring || session || panel.contains(event.target as Node)) return
    if (event instanceof KeyboardEvent && event.key === 'Tab') return
    clear()
  }
  for (const type of ['pointerdown', 'keydown', 'wheel'])
    window.addEventListener(type, other, { ...options, capture: true })
  cancel.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || transferring || closed) return
      back()
    },
    options,
  )

  function failed(reason?: unknown) {
    pending?.controller.abort()
    pending = undefined
    show(
      'refused',
      reason instanceof TerrainError
        ? reason.message + '. Orbit retained.'
        : 'Descent checks could not finish. Your orbit is paused. Retry or go back.',
      'Try again',
    )
  }
  function unavailable(reason: string) {
    pending?.controller.abort()
    pending = undefined
    show('unavailable', reason, 'Fresh orbit')
  }
  async function prepare(original: Stamp, owner: Source, mapWidth: Width | undefined) {
    if (!connect || !owner.live.t.nav.paused || owner.signal.aborted) return failed()
    if (!mapWidth)
      return show('unsupported', 'Earth maps need 4096 px textures. Your orbit is paused.', '')
    let attempt: Offer | undefined
    try {
      const root = connect(owner.live, mapWidth)
      const publication = root.hold()
      register(owner.live, publication)
      if (
        !receiver.eligible(publication) ||
        publication.ticks !== original.tick ||
        publication.time !== original.seconds ||
        publication.ship.fuel !== original.fuel ||
        !same(publication.ship.position, owner.live.ship.position)
      )
        return unavailable(
          'This orbit is outside the landing window. Start from a fresh Earth orbit.',
        )
      try {
        prefix(owner.live, publication)
      } catch {
        return unavailable('Return needs an uninterrupted manual flight at 1× from Earth orbit.')
      }
      const c = new AbortController()
      attempt = { original, owner, root, publication, controller: c }
      pending = attempt
      show('preparing', 'Checking the approach…', '')
      const stream = await root.terrain(publication, c.signal, owner.signal)
      const bytes = await bounded(stream, 4194304)
      c.signal.throwIfAborted()
      if (pending !== attempt || owner.signal.aborted) return
      const path = AbortSignal.any([c.signal, owner.signal])
      const gate = await evaluate(owner.live, publication, bytes, path, __FORECAST__, bounded)
      if (pending !== attempt || path.aborted) return
      if (!gate) {
        return unavailable('No landing approach found from this orbit. Try a fresh insertion.')
      }
      info.textContent = 'Loading the return view…'
      const ready = await checkDisplay(path)
      if (pending !== attempt || path.aborted) return
      if (document.hidden) return clear()
      if (!ready) {
        if (!displayFailed()) return failed()
        return unavailable('Descent view unavailable. Save in Flights before restarting.')
      }
      info.textContent = 'Checking maps and flight systems…'
      await root.checkAssets(publication, c.signal, owner.signal)
      if (pending !== attempt || path.aborted) return
      if (document.hidden) return clear()
      const ticket = await root.prepare(publication, bytes, c.signal)
      if (pending === attempt && !c.signal.aborted && !owner.signal.aborted) {
        attempt.ticket = ticket
        attempt.bytes = bytes
        dirty = true
      }
    } catch (error) {
      console.info('Preparation issue', String(error))
      if (!closed && (!attempt || (pending === attempt && !attempt.owner.signal.aborted)))
        failed(error)
    }
  }
  function cross(offer: Offer, settings: Session['settings']) {
    if (!offer.ticket || offer.controller.signal.aborted || offer.owner.signal.aborted)
      return clear()
    const root = offer.root
    try {
      root.sealAssets(offer.ticket, offer.publication, offer.controller.signal, offer.owner.signal)
    } catch {
      return failed()
    }
    transferring = true
    release = {
      ticks: offer.owner.live.t,
      withdrawn: false,
      lifetime: signal,
      retired: false,
      failed: false,
    }
    pending = undefined
    shown = undefined
    bound = undefined
    try {
      const view = document.querySelector('#space')?.getAttribute('data-backend')
      if (
        !stop ||
        !offer.bytes ||
        !(['webgl2', 'webgpu'] as readonly (typeof view)[]).includes(view)
      )
        throw Error('Retired source')
      const quality = offer.owner.slow >= 3 ? 'slow' : settings.preset
      const { scale, reducedMotion } = settings
      stop()
      stop = undefined
      if (
        closed ||
        !release.withdrawn ||
        !release.retired ||
        release.failed ||
        !signal.aborted ||
        !offer.owner.signal.aborted ||
        document.hidden
      )
        throw Error('Source failed to retire')
      session = root.claim(offer.ticket, offer.publication)
      const x = session.guide.sample()
      if (
        x.phase !== 'ready' ||
        x.tick !== offer.original.tick ||
        x.fuel !== offer.original.fuel ||
        x.time !== offer.original.seconds
      )
        throw Error('Unexpected opening')
      const acquired = session
      enter(acquired, offer.bytes, view === 'webgl2' ? 'gl' : 'gpu', {
        quality,
        scale,
        reducedMotion,
      })
      session = undefined
      close()
    } catch (error) {
      console.info('Withdrawal issue', String(error))
      delete document.body.dataset.flight
      const notice = closed && document.getElementById('return-ended')
      if (notice) document.body.replaceChildren(notice)
      else document.body.replaceChildren()
      // An exception at the call site can leave the game listening for input.
      // Try the original teardown if it hasn't even aborted the lifetime.
      if (!signal.aborted && stop) {
        try {
          const retire = stop
          retire()
        } catch (reason) {
          console.info('Retirement issue', String(reason))
        }
      }
      if (!session) root.dispose()
      offer.controller.abort()
      close('Transfer failed')
    } finally {
      release = undefined
      transferring = false
    }
  }
  panel.addEventListener(
    'click',
    (event) => {
      if (
        event.target !== command ||
        event.detail > 1 ||
        !event.isTrusted ||
        closed ||
        transferring ||
        requested ||
        document.hidden
      )
        return
      if (session) return
      if (stage === 'unavailable') {
        show(
          'restart',
          'Leave this unsaved flight for a new Earth orbit? Saved flights stay on this device.',
          'Start fresh',
        )
        return
      }
      if (stage === 'restart') return restart('#fresh-orbit')
      if (!shown || !bound || bound.signal.aborted) return
      if (stage === 'prepared') requested = 'claim'
      if (stage === 'offer' || stage === 'refused') requested = 'prepare'
      if (requested) dirty = true
    },
    options,
  )

  function update(
    stamp: Stamp | undefined,
    owner: Source | undefined,
    frame: Session,
    mapWidth: Width | undefined,
  ) {
    if (closed || transferring || session) return
    dirty = false
    paused = frame.flight.paused
    if (freshOrbit && owner && owner.live.t.stats().ticks > 0 && !document.hidden) {
      freshOrbit = false
      if (!paused && frame.panel === 'flight') {
        document.querySelector<HTMLButtonElement>('#hud .pause')?.click()
        dirty = explicit = true
        return
      }
    }
    if (!paused || frame.panel !== 'flight' || document.hidden) return clear()
    // A pause belongs to the pilot. Only Flights or the confirmed fresh
    // insertion should open a descent offer over the ordinary controls.
    if (!explicit && stage === 'off') return
    if (stage === 'restart' || stage === 'unavailable') return
    if (!stamp || !owner || owner.signal.aborted || owner.loaded) {
      if (explicit)
        return unavailable(
          owner?.loaded
            ? 'Loaded flights have no launch history. Start a fresh orbit to land on Earth.'
            : 'Start in Sol, seed 1. Pause within the first minute of manual flight at 1×, with Earth targeted and no burn plan.',
        )
      return clear()
    }
    if (bound && (bound !== owner || !same(shown, stamp))) clear()
    bound = owner
    shown = stamp
    if (
      stamp.epoch !== arrivalTime ||
      stamp.tick > limit ||
      stamp.hold !== 'manual' ||
      owner.live.t.nav.target !== 'earth'
    ) {
      if (explicit)
        return unavailable(
          'Pause in the first minute of manual flight at 1× with Earth targeted. Or start a fresh orbit.',
        )
      return clear()
    }
    if (owner.live.t.stats().reason === 'thrust')
      return unavailable('Resume, coast briefly at zero thrust, then pause again for Earth Return.')
    if (stage === 'off')
      show(
        'offer',
        'Plan a guided descent to the landing pad. You choose when to brake and land.',
        'Prepare return',
      )
    const action = requested
    requested = undefined
    if (action === 'prepare' && !pending) void prepare(stamp, owner, mapWidth)
    const offer = pending
    if (
      offer &&
      (offer.root.mapWidth !== mapWidth || !same(stamp, offer.original) || owner !== offer.owner)
    )
      return clear()
    if (!offer?.ticket) return
    if (action === 'claim' && stage === 'prepared') cross(offer, frame.settings)
    else
      show(
        'prepared',
        'Transfer ends this orbit and starts guided descent. Cancel to save in Flights first.',
        'Transfer',
      )
  }
  return { update, fresh, revoke }
}

import { enter, checkDisplay, displayFailed } from '../orbital-descent/receiver.mjs'
