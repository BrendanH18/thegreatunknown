export interface LiveCamera {
  canvas: HTMLCanvasElement
  cockpit: boolean
  lens: { yaw: number; pitch: number; fov: number; exposureEV: number; hideVehicle: boolean }
}

const rad = Math.PI / 180
const eye = 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0'
const expand = 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5'
const contract = 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5'

function icon(path: string) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`
}

export function photoControls(
  dialog: HTMLDialogElement,
  frame: HTMLElement,
  { canvas, cockpit, lens }: LiveCamera,
) {
  const original = { ...lens }
  const tools = document.createElement('div')
  tools.className = 'tools'
  tools.innerHTML = `
    <button class="subject">${icon(eye)}<span></span></button>
    <button class="reset" title="Reset view (0)" aria-label="Reset view" aria-keyshortcuts="0">
      ${icon('M4 4v6h6M4 10a8.5 8.5 0 1 1 .5 6')}<span>Reset</span></button>
    <button class="fold" aria-keyshortcuts="h"></button>`
  dialog.querySelector('.exit')!.before(tools)
  const subject = tools.querySelector('button')!
  const fold = tools.querySelector<HTMLButtonElement>('.fold')!
  const ranges = document.createElement('div')
  ranges.className = 'ranges'
  ranges.innerHTML = `
    <label>Field of view<b aria-hidden="true"></b>
      <input type="range" min="12" max="120" step="1"></label>
    <label>Exposure<b aria-hidden="true"></b>
      <input type="range" min="-2" max="2" step="0.1"></label>`
  dialog.querySelector('.actions')!.before(ranges)
  const fov = ranges.querySelector('input')!
  const exposure = ranges.querySelectorAll('input')[1]!
  const direction = cockpit ? 'look' : 'orbit'
  const hint = document.createElement('div')
  hint.className = 'hint'
  hint.innerHTML = `Drag<span> or use arrows</span> to ${direction}<span> · Pinch or scroll to zoom</span>`
  dialog.querySelector('h2')!.after(hint)

  // Keep the actual drawing buffer at flight resolution. Only fit its CSS
  // presentation into the unobscured space between the two control strips.
  const previous = canvas.style.transform
  function fit() {
    if (!dialog.open || !canvas.clientWidth || !canvas.clientHeight) return
    const { x, y, width, height } = frame.getBoundingClientRect()
    const dx = x + (width - canvas.clientWidth) / 2
    const dy = y + (height - canvas.clientHeight) / 2
    const scale = Math.min(width / canvas.clientWidth, height / canvas.clientHeight)
    canvas.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`
  }
  const observer = new ResizeObserver(fit)
  observer.observe(frame)
  observer.observe(canvas)

  const fingers = new Map<number, { x: number; y: number }>()
  const life = new AbortController()
  const options = { signal: life.signal }
  let editing = false
  let angle = lens.fov
  let gestureScale = 0

  function cancel() {
    fingers.clear()
    gestureScale = 0
  }
  function folded(value: boolean) {
    cancel()
    dialog.classList.toggle('clear', value)
    fold.ariaLabel = value ? 'Show controls' : 'Hide controls'
    fold.title = fold.ariaLabel + ' (H)'
    fold.innerHTML = icon(value ? contract : expand)
  }
  function readout(input: HTMLInputElement, value: number, label: string) {
    input.valueAsNumber = value
    input.setAttribute('aria-valuetext', label)
    const amount = (value - Number(input.min)) / (Number(input.max) - Number(input.min))
    input.style.setProperty('--value', amount * 100 + '%')
    input.previousElementSibling!.textContent = label
  }
  function describe() {
    angle = lens.fov
    readout(fov, lens.fov, lens.fov + '°')
    const ev = lens.exposureEV
    readout(exposure, ev, (ev > 0 ? '+' : '') + ev.toFixed(1) + ' EV')
    const action = lens.hideVehicle ? 'Show ' : 'Hide '
    subject.title = subject.ariaLabel = action + (cockpit ? 'cockpit' : 'ship')
    subject.querySelector('span')!.textContent = subject.title
    subject.querySelector('path')!.setAttribute('d', eye + (lens.hideVehicle ? 'M3 3l18 18' : ''))
  }
  function reset() {
    if (!editing) return
    cancel()
    Object.assign(lens, original)
    describe()
  }
  fov.oninput = () => {
    if (editing) lens.fov = fov.valueAsNumber
    describe()
  }
  exposure.oninput = () => {
    if (editing) lens.exposureEV = exposure.valueAsNumber
    describe()
  }
  subject.onclick = () => {
    if (editing) lens.hideVehicle = !lens.hideVehicle
    describe()
  }
  fold.onclick = () => {
    if (editing) folded(!dialog.classList.contains('clear'))
  }
  tools.querySelector<HTMLButtonElement>('.reset')!.onclick = reset
  function orbit(yaw: number, pitch: number) {
    const limit = 89 * rad
    lens.yaw = (lens.yaw + yaw) % (2 * Math.PI)
    lens.pitch = Math.min(limit, Math.max(-limit, lens.pitch + pitch))
  }
  function zoom(next: number) {
    if (!Number.isFinite(next)) return
    // Keep fractional motion from high-resolution trackpads between steps.
    angle = Math.min(120, Math.max(12, next))
    const degrees = Math.round(angle)
    if (lens.fov === degrees) return
    lens.fov = degrees
    readout(fov, degrees, degrees + '°')
  }
  function magnify(ratio: number) {
    zoom((2 * Math.atan(Math.tan((angle * rad) / 2) / ratio)) / rad)
  }

  window.addEventListener('blur', cancel, options)
  document.addEventListener('visibilitychange', cancel, options)
  frame.onpointerdown = (event) => {
    if (!editing || event.button || fingers.size >= 2) return
    frame.setPointerCapture(event.pointerId)
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }
  frame.onpointermove = (event) => {
    const point = fingers.get(event.pointerId)
    if (!point) return
    const { clientX, clientY } = event
    if (fingers.size === 1) {
      const step =
        (2 * lens.fov * rad) / Math.max(1, Math.min(frame.clientWidth, frame.clientHeight))
      orbit((point.x - clientX) * step, (point.y - clientY) * step)
    } else {
      for (const other of fingers.values()) {
        if (other === point) continue
        const before = Math.hypot(point.x - other.x, point.y - other.y)
        const span = Math.hypot(clientX - other.x, clientY - other.y)
        if (before > 1 && span > 1) magnify(span / before)
      }
    }
    point.x = clientX
    point.y = clientY
  }
  frame.onpointerup =
    frame.onpointercancel =
    frame.onlostpointercapture =
      (event) => {
        fingers.delete(event.pointerId)
      }
  // WebKit trackpads use cumulative scale. Touch pointers already handle
  // the same gesture on a screen, and Chromium also sends Ctrl + wheel.
  function gesture(event: Event) {
    if (!editing) return
    event.preventDefault()
    if (event.type === 'gestureend') {
      gestureScale = 0
      return
    }
    const { scale } = event as Event & { scale: number }
    if (!(scale > 0 && Number.isFinite(scale))) return
    if (gestureScale && fingers.size < 2) magnify(scale / gestureScale)
    gestureScale = scale
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    frame.addEventListener(type, gesture, { passive: false, ...options })
  frame.addEventListener(
    'wheel',
    (event) => {
      if (!editing || event.metaKey) return
      event.preventDefault()
      if (gestureScale && event.ctrlKey) return
      const dy = event.deltaMode ? Math.sign(event.deltaY) * 100 : event.deltaY
      magnify(Math.exp(-dy / (event.ctrlKey ? 100 : 460)))
    },
    { passive: false, ...options },
  )

  function key(event: KeyboardEvent) {
    if (!editing || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const step = (event.shiftKey ? 0.5 : 3) * rad
    if (event.key === 'h' || event.key === 'H') {
      if (!event.repeat) {
        fold.click()
        fold.focus({ preventScroll: true })
      }
    } else if (event.key === '0') reset()
    else if (event.key === '+' || event.key === '=') zoom(lens.fov - 3)
    else if (event.key === '-') zoom(lens.fov + 3)
    else if (event.target instanceof HTMLInputElement) return
    else if (event.key === 'ArrowLeft') orbit(step, 0)
    else if (event.key === 'ArrowRight') orbit(-step, 0)
    else if (event.key === 'ArrowUp') orbit(0, step)
    else if (event.key === 'ArrowDown') orbit(0, -step)
    else return
    event.preventDefault()
  }
  folded(false)
  describe()
  return {
    key,
    update(live: boolean, busy: boolean) {
      cancel()
      editing = live && !busy
      tools.inert = ranges.inert = !editing
      if (!editing) folded(false)
      if (live) fit()
      if (!editing) return
      frame.tabIndex = 0
      frame.setAttribute('role', 'group')
      frame.ariaLabel = `${cockpit ? 'Cockpit' : 'Exterior'} camera. Drag or use arrow keys to ${direction}. Pinch, scroll or use plus and minus to zoom.`
    },
    dispose() {
      life.abort()
      observer.disconnect()
      cancel()
      canvas.style.transform = previous
    },
  }
}
