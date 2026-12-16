import type { CockpitAudio, Random } from '../core/contracts'
import { createGate, type Phase } from './gate'
import { createAudio } from './index'
import styles from './flightSound.css?inline'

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
    phase = state
    paused = pause
    changed(state, pause, ready)
  })

  function prepare() {
    const id = ++latest
    let retired = false
    const audio: CockpitAudio = {
      async unlock() {}, // The application button alone can grant consent.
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
    return {
      audio,
      adopt(next: HTMLCanvasElement) {
        if (retired || id !== latest || active === id || phase === 'disposed') return false
        // A pending gesture was for the departing flight. Preserve only
        // settled consent. The first new frame supplies pause and volume.
        if (phase === 'starting') gate.silence()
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
    choose(enable: boolean) {
      if (!ready || !canvas || !foreground()) return
      canvas.focus({ preventScroll: true })
      if (enable) void gate.enable()
      else gate.silence()
    },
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
  let press: { id: number; button: HTMLButtonElement } | undefined
  let released: HTMLButtonElement | undefined
  function cancel() {
    press = undefined
    released = undefined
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
      cancel()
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
  for (const button of [enable, silent, toggle]) {
    function activate(keyboard: boolean) {
      if (!button.offsetWidth || document.hidden || !document.hasFocus()) return
      if (button !== toggle) return owner.choose(button === enable)
      const expand = toggle.getAttribute('aria-expanded') !== 'true'
      toggle.setAttribute('aria-expanded', String(expand))
      if (keyboard && expand && (!enable.hidden || !silent.hidden))
        (enable.hidden ? silent : enable).focus({ preventScroll: true })
      else if (!expand) canvasFocus()
    }
    // As in flightPress, commit a touch on release. WebKit can route its
    // compatibility click to a held mouse capture, and a second finger
    // may not generate one at all. Leave touchstart available for scrolling.
    button.addEventListener('touchend', (e) => e.preventDefault(), { ...options, passive: false })
    function matches(e: PointerEvent) {
      return e.isTrusted && press?.id === e.pointerId && press.button === button
    }
    function inside(e: PointerEvent) {
      return button.contains(document.elementFromPoint(e.clientX, e.clientY))
    }
    button.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.isTrusted || e.button) return
        e.preventDefault()
        button.setPointerCapture(e.pointerId)
        press = { id: e.pointerId, button }
      },
      options,
    )
    button.addEventListener(
      'pointerup',
      (e) => {
        if (!matches(e)) return
        cancel()
        if (e.button !== 0 || !inside(e)) return
        if (e.pointerType === 'touch') activate(false)
        else released = button
      },
      options,
    )
    button.addEventListener(
      'pointermove',
      (e) => {
        if (matches(e) && !inside(e)) cancel()
      },
      options,
    )
    for (const type of ['pointercancel', 'lostpointercapture'] as const)
      button.addEventListener(
        type,
        (e) => {
          if (matches(e)) cancel()
        },
        options,
      )
    button.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
      },
      options,
    )
    button.addEventListener(
      'click',
      (e) => {
        // Cancel and Mute can replace Enable under the same fingertip.
        // Accept a matched repeat to stop, never to unlock or retry.
        if (!e.isTrusted) return
        const stop =
          button === silent && (bar.dataset.phase === 'starting' || bar.dataset.phase === 'enabled')
        const matched = released === button && (e.detail === 1 || button === toggle || stop)
        if (!e.detail || matched) activate(!e.detail)
        cancel()
      },
      options,
    )
  }
  window.addEventListener('blur', cancel, options)
  window.addEventListener('pagehide', cancel, options)
  document.addEventListener('visibilitychange', cancel, options)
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
    stats: owner.stats,
    dispose() {
      deferred = undefined
      owner.dispose()
    },
  }
}
