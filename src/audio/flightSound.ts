import type { CockpitAudio, Random } from '../core/contracts'
import { createGate, type Phase } from './gate'
import { createAudio } from './index'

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
  bar.innerHTML = `<style>
  /* Both views need the same size during handover. The staging canvas
     uses inline full-screen dimensions until it replaces #space. */
  body.flying { --sound-inset:calc(60px + env(safe-area-inset-top,0px)) }
  body.flying #space, body.flying > canvas[inert] {
    position:absolute; top:var(--sound-inset) !important;
    height:calc(100dvh - var(--sound-inset)) !important;
  }
  body.flying #hud {top:var(--sound-inset)}
  .flight-sound:not([hidden]) {
    position:absolute; inset:calc(-1 * var(--sound-inset)) 0 auto; min-height:44px;
    display:flex; align-items:center; justify-content:center; gap:8px;
    padding:8px; background:#0a1522; color:#eff7ff; pointer-events:auto;
    padding-top:calc(8px + env(safe-area-inset-top,0px));
    user-select:none; -webkit-user-select:none;
    font:600 14px/1.2 system-ui,sans-serif;
  }
  .flight-sound button {
    border:1px solid #537089; border-radius:6px; background:#172638;
    font:inherit; color:inherit; padding:0 12px; min-height:44px;
    touch-action:manipulation; cursor:pointer;
  }
  .flight-sound button:first-of-type {background:#ffc477; color:#101824; border-color:transparent}
  .flight-sound button:focus-visible {outline:3px solid white; outline-offset:2px}
  .flight-sound span {margin-inline-end:6px}
  .flight-sound[data-phase=enabled] span {color:#82ead6}
  @media(max-width:380px){.flight-sound button{padding:0 8px}.flight-sound span{margin:0}}
  </style><span role="status"></span><button type="button"></button><button type="button"></button>`
  const status = bar.querySelector('span')!
  const enable = bar.querySelector('button')!
  const silent = bar.querySelectorAll('button')[1]!
  const events = new AbortController()
  const options = { signal: events.signal }
  const owner = createFlightSoundOwner(
    () => createAudio(random.fork('sound')),
    () => !document.hidden && document.hasFocus(),
    (state, paused, ready) => {
      if (state === 'disposed') {
        events.abort()
        bar.remove()
        return
      }
      const [text, on, off] = labels[state]
      bar.hidden = !ready
      bar.dataset.phase = state
      status.textContent = paused && state === 'enabled' ? 'Flight paused' : text
      enable.textContent = on
      enable.setAttribute('aria-label', on + ' sound')
      enable.hidden = !on
      silent.textContent = off
      silent.hidden = !off
    },
  )
  for (const button of [enable, silent]) {
    // Keep pointer input on the canvas so W1 does not release held axes.
    button.addEventListener('pointerdown', (e) => e.preventDefault(), options)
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
        if (e.isTrusted && e.detail <= 1 && !button.hidden) owner.choose(button === enable)
      },
      options,
    )
  }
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
