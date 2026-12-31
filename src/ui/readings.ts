import type { Bindings, Binding } from '../core/contracts'

export function key(bindings: Bindings, action: Binding, fallback: string) {
  const code = bindings[action] ?? fallback
  switch (code) {
    case 'BracketLeft':
      return '['
    case 'BracketRight':
      return ']'
    case 'Comma':
      return ','
    case 'Backquote':
      return '`'
    default:
      return code.replace(/^(Key|Digit)/, '')
  }
}

/** Time to the next event. Past 100 days the hours alone show it running. */
export function countdown(seconds: number) {
  if (!Number.isFinite(seconds)) return '—'
  const whole = Math.max(0, Math.ceil(seconds))
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const days = Math.floor(whole / 86400)
  const hours = two((whole / 3600) % 24)
  if (days >= 100) return `T− ${days} d ${hours} h`
  return `T− ${days ? days + ' d ' : ''}${hours}:${two((whole / 60) % 60)}:${two(whole % 60)}`
}

export function measure(value: number, rate = false) {
  if (!Number.isFinite(value)) return '—'
  const n = Math.abs(value)
  const suffix = rate ? '/s' : ''
  // Switch units when the displayed number rounds up to the boundary.
  // Otherwise a circular orbit can show Pe 1000000 km and Ap 1.000 Gm.
  if (n < 1000 - 0.05) return value.toFixed(n < 10 ? 2 : 1) + ' m' + suffix
  if (n < 1e9 - 500) return (value / 1000).toFixed(n < 1e4 ? 3 : n < 1e6 ? 1 : 0) + ' km' + suffix
  return (value / 1e9).toPrecision(4) + ' Gm' + suffix
}

export function write(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text
}

export function disable(
  control: HTMLButtonElement | HTMLInputElement | HTMLSelectElement,
  value: boolean,
) {
  if (control.disabled !== value) control.disabled = value
}

/** Replace the digits in place. Removing and adding children on every
 * sample also wakes the modal observer and invalidates ancestor styles. */
export function writeReading(node: Element, value: string) {
  if (node.textContent === value) return
  const text = node.firstChild
  if (value && text instanceof Text && text === node.lastChild) text.textContent = value
  else node.textContent = value
}

const autopilotLabelHiddenQuery = '(max-width: 1319px), (max-height: 510px)'
let autopilotLabelHiddenMedia: MediaQueryList | null | undefined

function autopilotMedia() {
  if (autopilotLabelHiddenMedia === undefined) {
    autopilotLabelHiddenMedia =
      typeof globalThis.matchMedia === 'function'
        ? globalThis.matchMedia(autopilotLabelHiddenQuery)
        : null
  }
  return autopilotLabelHiddenMedia
}

export function autopilotNested() {
  return autopilotMedia()?.matches ?? false
}

export function onAutopilotPathChange(listener: () => void, signal?: AbortSignal) {
  const media = autopilotMedia()
  if (!media) return
  media.addEventListener('change', listener, signal ? { signal } : undefined)
}

/** Align Autopilot path instructions with whether the toolbar shows a labelled Autopilot button. */
export function adaptAutopilotPath(text: string, nested?: boolean) {
  if (!text.includes('Autopilot')) return text
  const useMaps = nested ?? autopilotNested()
  if (useMaps) {
    return text
      .replace(/(?<!Maps → )Autopilot (?=→|· (?:Review|Check)|for )/g, 'Maps → Autopilot ')
      .replace(/(?<!Maps → )in Autopilot\b/g, 'in Maps → Autopilot')
  }
  return text.replace(/Maps → Autopilot →/g, 'Autopilot →')
}

/** Show a non-interactive "More ↓" cue whenever a scrollable container has content below the fold. */
export function attachScrollCue(
  getScroller: HTMLElement | (() => HTMLElement),
  cue: HTMLElement,
  signal?: AbortSignal,
  extraTargets: readonly HTMLElement[] = [],
) {
  const resolve = typeof getScroller === 'function' ? getScroller : () => getScroller
  const refresh = () => {
    const scroller = resolve()
    const ownHeight = scroller.contains(cue) && !cue.hidden ? cue.offsetHeight : 0
    const fitsWithoutCue = scroller.scrollHeight - ownHeight <= scroller.clientHeight + 1
    const hidden =
      scroller.clientHeight <= 0 ||
      fitsWithoutCue ||
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
    if (cue.hidden !== hidden) cue.hidden = hidden
  }
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null
  const watched = new Set<HTMLElement>(extraTargets)
  if (typeof getScroller !== 'function') watched.add(getScroller)
  for (const el of watched) {
    observer?.observe(el)
    el.addEventListener('scroll', refresh, signal ? { passive: true, signal } : { passive: true })
  }
  signal?.addEventListener('abort', () => observer?.disconnect(), { once: true })
  return {
    refresh,
    dispose() {
      observer?.disconnect()
    },
  }
}
