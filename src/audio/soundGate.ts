import type { CockpitAudio } from '../core/contracts'
import { createGate, type Phase } from './gate'

const labels: Record<Phase, [string, string, string]> = {
  fresh: ['Sound off', 'Enable sound', 'Fly silent'],
  silent: ['Flying silently', 'Enable sound', ''],
  starting: ['Starting sound…', '', 'Cancel'],
  enabled: ['Sound enabled', '', 'Mute sound'],
  interrupted: ['Sound interrupted', 'Resume sound', 'Fly silent'],
  retry: ['Sound unavailable', 'Retry sound', 'Fly silent'],
  muted: ['Volume is zero in Settings', '', ''],
  disposed: ['', '', ''],
}

// The caller owns layout and supplies its regular C609 factory. Pass the
// returned instance to createActions. No global activation listeners.
export function mountSoundGate(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  create: () => CockpitAudio,
): CockpitAudio {
  const bar = document.createElement('div')
  bar.className = 'sound-gate'
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Flight sound')
  bar.innerHTML = `<style>
  .sound-gate {
    display:flex; flex-wrap:wrap; align-items:center; justify-content:center;
    gap:6px 10px; padding:10px; pointer-events:auto; color:#edf6ff;
    font:500 14px/1.35 system-ui,sans-serif; background:#0a1522;
    border-bottom:1px solid #314558;
  }
  .sound-gate span {display:flex; align-items:center; gap:10px; margin-inline-end:10px}
  .sound-gate svg {stroke:#adc9df;stroke-width:2;stroke-linecap:round}
  .sound-gate[data-phase="enabled"] svg {stroke:#76dfca}
  .sound-gate button {
    font:inherit; font-weight:600; min-height:44px; padding:0 15px;
    touch-action:manipulation; cursor:pointer; border:1px solid #526a81;
    border-radius:6px; background:#172638; color:inherit;
  }
  .sound-gate button:first-of-type {background:#ffc477; color:#101824; border-color:transparent}
  .sound-gate button:focus-visible {outline:3px solid white; outline-offset:3px}
  .sound-gate button:hover {filter:brightness(1.13)}
  @media(max-width:530px){
    .sound-gate span {flex-basis:100%;justify-content:center;margin:0}
  }
  </style>
  <span><svg aria-hidden="true" width="22" height="20" viewBox="0 0 22 20">
  <path d="M2 8v4m4-8v12m5-14v16m5-12v8m4-6v4"/></svg>
  <strong role="status"></strong></span>
  <button type="button"></button><button type="button"></button>`
  const status = bar.querySelector('strong')!
  const enable = bar.querySelector('button')!
  const silent = bar.querySelectorAll('button')[1]!
  const events = new AbortController()
  const options = { signal: events.signal }
  function render(phase: Phase, paused: boolean) {
    if (phase === 'disposed') {
      events.abort()
      bar.remove()
      return
    }
    const [message, on, off] = labels[phase]
    bar.dataset.phase = phase
    status.textContent = paused && phase === 'enabled' ? 'Sound paused' : message
    enable.textContent = on
    enable.hidden = !on
    silent.textContent = off
    silent.hidden = !off
  }
  const foreground = () => !document.hidden && document.hasFocus()
  const gate = createGate(create, foreground, render)
  function press(event: MouseEvent) {
    if (!event.isTrusted || !foreground()) return
    canvas.focus({ preventScroll: true })
    if (event.currentTarget === enable) void gate.enable()
    else gate.silence()
  }
  // Moving focus to a button would release W1 held input. Keep pointer
  // gestures on the canvas and leave native Tab/Enter/Space intact.
  for (const button of [enable, silent]) {
    button.addEventListener('pointerdown', (event) => event.preventDefault(), options)
    button.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
      },
      options,
    )
    button.addEventListener('click', press, options)
  }
  window.addEventListener('blur', gate.background, options)
  window.addEventListener('pagehide', gate.background, options)
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) gate.background()
    },
    options,
  )
  render('fresh', false)
  root.append(bar)
  return gate.output
}
