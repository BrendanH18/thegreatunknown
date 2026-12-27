import { smooth } from '../core/smooth'

/** Lowest useful ship centre, as a fraction of the whole canvas height.
 * The paused instruments share the screen with sound and credits. On a
 * short phone the HUD can also grow to fit guidance or the control tray. */
export function orbitFraming(root: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const hud = root.querySelector('.tgu')!
  const footer = hud.querySelector('footer')!
  let height = 0
  let start = 0
  let from = 1
  let to = 1
  function read(reducedMotion: boolean) {
    if (from === to) return to
    const t = (performance.now() - start) / 220
    if (reducedMotion || t >= 1) from = to
    return from + (to - from) * smooth(t)
  }
  // Only measure on layout changes. Scrolling through the credits must
  // neither steer the camera nor keep waking a settled paused backdrop.
  const observer = new ResizeObserver(() => {
    const screen = canvas.getBoundingClientRect()
    if (screen.width > 470 || screen.width >= screen.height) {
      height = 0
      from = to = 1
      return
    }
    const bounds = hud.getBoundingClientRect()
    if (!bounds.height) return
    const top = bounds.top - screen.top + (root.parentElement?.scrollTop ?? 0)
    // The chase arm scales with screen width. Allow half a hull on either
    // side of the centre. In the tightest layout the instruments split to
    // the sides, leaving the space immediately below the sight available.
    const margin = 0.12 * screen.width
    const edge = footer.getBoundingClientRect().top - bounds.top
    const centre = Math.max(
      bounds.height / 2 + margin,
      Math.min(bounds.height * 0.63, edge - margin),
    )
    const next = (top + centre) / screen.height
    if (next === to && height === screen.height) return
    from = height === screen.height ? read(false) : next
    to = next
    height = screen.height
    start = performance.now()
  })
  observer.observe(canvas)
  observer.observe(hud, { box: 'border-box' })
  observer.observe(footer)
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  return read
}
