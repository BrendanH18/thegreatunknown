import type { CockpitAudio, Random } from '../core/contracts'
import { createGate, type Phase } from './gate'
import { createAudio } from './index'
import { soundPress } from './soundPress'
import styles from './flightSound.css?inline'

/** Only the active flight's Settings can change the application sound gate. */
export interface FlightSoundControls {
  readonly phase: Phase | undefined
  choose(enable: boolean): void
}

// Only the opt-out belongs to this browser. Never restore audio permission
// from storage, a flight save or a link.
const silentKey = 'tgu.flightSound.silent.v1'

function prefersSilence() {
  try {
    return (
      new URLSearchParams(location.search).get('sound') !== 'choice' &&
      localStorage.getItem(silentKey) === '1'
    )
  } catch {
    return false
  }
}

function rememberSilence(silent: boolean) {
  try {
    if (silent) localStorage.setItem(silentKey, '1')
    else localStorage.removeItem(silentKey)
  } catch {
    // Blocked or full storage still allows a choice for this flight.
  }
}

// One gate per application. Only the active generation forwards borrowed
// frames and cues. The owner never stores a Session, Play or Passage.
export function createFlightSoundOwner(
  create: () => CockpitAudio,
  foreground: () => boolean,
  changed: (phase: Phase, paused: boolean, ready: boolean) => void,
) {
  let latest = 0
  let active = 0
  let ready = false
  let phase: Phase = 'fresh'
  let paused = false
  let canvas: HTMLCanvasElement | undefined
  const gate = createGate(create, foreground, (state, pause) => {
    // A cancelled or unsuccessful start must not undo a previous opt-out.
    if (phase === 'starting' && state === 'enabled') rememberSilence(false)
    phase = state
    paused = pause
    changed(state, pause, ready)
  })

  function choose(enable: boolean, focus = true) {
    if (!ready || !canvas || !foreground()) return
    if (focus) canvas.focus({ preventScroll: true })
    if (enable) void gate.enable()
    else {
      // Only the Fly silent action persists. Cancel, Mute and zero volume
      // still stop the current device without choosing for the next visit.
      if (phase === 'fresh' || phase === 'interrupted' || phase === 'retry') rememberSilence(true)
      gate.silence()
    }
  }

  function prepare() {
    const id = ++latest
    let retired = false
    const audio: CockpitAudio = {
      async unlock() {}, // Only an explicit sound choice can grant consent.
      update(session, seconds) {
        if (active !== id) return
        gate.output.update(session, seconds)
        if (!ready) {
          ready = true
          changed(phase, paused, true)
        }
      },
      cue(event) {
        if (active === id && ready) gate.output.cue(event)
      },
      stats: () =>
        active === id
          ? gate.output.stats()
          : { gate: retired || id !== latest ? 'retired' : 'preparing' },
      dispose() {
        retired = true
        if (active !== id) return
        active = 0
        ready = false
        canvas = undefined
        gate.silence()
      },
    }
    const controls: FlightSoundControls = {
      get phase() {
        return active === id && ready ? phase : undefined
      },
      choose(enable) {
        // The modal owns focus until the pilot closes it.
        if (active === id) choose(enable, false)
      },
    }
    return {
      audio,
      controls,
      adopt(next: HTMLCanvasElement) {
        if (retired || id !== latest || active === id || phase === 'disposed') return false
        // A pending gesture was for the departing flight. Preserve only
        // settled consent. The first new frame supplies pause and volume.
        if (phase === 'starting' || (phase === 'fresh' && prefersSilence())) gate.silence()
        active = id
        canvas = next
        ready = false
        changed(phase, paused, false)
        return true
      },
    }
  }

  return {
    prepare,
    choose,
    background: gate.background,
    stats: () => ({ ...gate.output.stats(), gate: phase, active, ready }),
    dispose() {
      active = 0
      ready = false
      canvas = undefined
      gate.output.dispose()
    },
  }
}

const labels: Record<Phase, [string, string, string]> = {
  fresh: ['Sound off', 'Enable', 'Fly silent'],
  silent: ['Flying silently', 'Enable', ''],
  starting: ['Starting sound…', '', 'Cancel'],
  enabled: ['Sound enabled', '', 'Mute'],
  interrupted: ['Sound paused', 'Resume', 'Fly silent'],
  retry: ['Sound failed', 'Retry', 'Fly silent'],
  muted: ['Volume is zero in Settings', '', ''],
  disposed: ['', '', ''],
}

export interface FlightSoundTicket {
  audio: CockpitAudio
  controls: FlightSoundControls
  commit(canvas: HTMLCanvasElement): void
}

export function mountFlightSound(slot: HTMLElement, random: Random) {
  const bar = document.createElement('div')
  bar.className = 'sound-gate flight-sound'
  bar.hidden = true
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Flight sound')
  bar.innerHTML = `<style>${styles}</style>
  <span role="status" aria-atomic="true"></span>
  <button type="button"></button><button type="button"></button>
  <button type="button" class="soundOptions" aria-expanded="false">
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
      <path d="M2 8H5L10 4V16L5 12H2Z"/>
      <path class="off" d="M13 8L18 13M18 8L13 13"/>
      <path class="on" d="M13 7Q16 10 13 13M16 4Q21 10 16 16"/>
    </svg>
  </button>`
  const status = bar.querySelector('span')!
  const enable = bar.querySelector('button')!
  const silent = bar.querySelectorAll('button')[1]!
  const toggle = bar.querySelector<HTMLButtonElement>('.soundOptions')!
  const events = new AbortController()
  const options = { signal: events.signal }
  function close() {
    toggle.setAttribute('aria-expanded', 'false')
  }
  function canvasFocus() {
    document.getElementById('space')?.focus({ preventScroll: true })
  }
  const owner = createFlightSoundOwner(
    () => createAudio(random.fork('sound'), 'gesture'),
    () => !document.hidden && document.hasFocus(),
    (state, paused, ready) => {
      if (state === 'disposed') {
        events.abort()
        bar.remove()
        return
      }
      const [text, on, off] = labels[state]
      cancel()
      if (!ready || state !== 'starting') close()
      bar.hidden = !ready
      bar.dataset.phase = state
      status.textContent = paused && state === 'enabled' ? 'Flight paused' : text
      toggle.title = status.textContent + ' · Sound options'
      toggle.setAttribute('aria-label', toggle.title)
      enable.textContent = on
      enable.setAttribute('aria-label', on + ' sound')
      enable.hidden = !on
      silent.textContent = off
      silent.hidden = !off
    },
  )
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!bar.contains(e.target as Node)) close()
    },
    { ...options, capture: true },
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        e.key !== 'Escape' ||
        (!bar.contains(e.target as Node) &&
          (toggle.getAttribute('aria-expanded') !== 'true' || !toggle.offsetWidth))
      )
        return
      e.preventDefault()
      e.stopPropagation()
      close()
      canvasFocus()
    },
    options,
  )
  const cancel = soundPress(
    [enable, silent, toggle],
    events.signal,
    (button, keyboard) => {
      if (!button.offsetWidth || document.hidden || !document.hasFocus()) return
      if (button !== toggle) return owner.choose(button === enable)
      const expand = toggle.getAttribute('aria-expanded') !== 'true'
      toggle.setAttribute('aria-expanded', String(expand))
      if (keyboard && expand && (!enable.hidden || !silent.hidden))
        (enable.hidden ? silent : enable).focus({ preventScroll: true })
      else if (!expand) canvasFocus()
    },
    (button) =>
      button === toggle ||
      (button === silent && (bar.dataset.phase === 'starting' || bar.dataset.phase === 'enabled')),
  )
  window.addEventListener('blur', owner.background, options)
  window.addEventListener('pagehide', owner.background, options)
  let deferred: (() => void) | undefined
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) owner.background()
      else deferred?.()
    },
    options,
  )
  slot.append(bar)
  function prepare(): FlightSoundTicket {
    const ticket = owner.prepare()
    return {
      audio: ticket.audio,
      controls: ticket.controls,
      commit(canvas: HTMLCanvasElement) {
        // Initial navigation can finish in a background tab. Only attach
        // after reveal. No gesture or pending permission is replayed.
        function reveal() {
          deferred = undefined
          if (canvas.inert || !canvas.isConnected || canvas.id !== 'space') return
          if (canvas.style.visibility === 'hidden') return
          try {
            ticket.adopt(canvas)
          } catch {
            // Audio device cleanup can fail. Never undo a graphics commit.
            ticket.audio.dispose()
          }
        }
        if (document.hidden) deferred = reveal
        else reveal()
      },
    }
  }
  return {
    prepare,
    dispose() {
      deferred = undefined
      owner.dispose()
    },
  }
}
