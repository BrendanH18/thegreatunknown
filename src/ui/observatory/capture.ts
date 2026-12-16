import type { Key } from '../../observatory/contracts'

export function exporter(canvas: HTMLCanvasElement, button: HTMLButtonElement, tray: HTMLElement) {
  const link = tray.querySelector('a')!
  const message = tray.querySelector('span')!
  let pending: AbortController | undefined
  let timeout = 0
  function clear() {
    if (!pending) return
    pending.abort()
    pending = undefined
    window.clearTimeout(timeout)
    if (link.href) URL.revokeObjectURL(link.href)
    link.removeAttribute('href')
    link.hidden = tray.hidden = true
    button.ariaBusy = 'false'
  }
  tray.querySelector('button')!.onclick = () => {
    clear()
    button.focus()
  }
  function capture(key: Key, draw: () => void) {
    if (button.ariaBusy === 'true') return
    clear()
    const { signal } = (pending = new AbortController())
    tray.hidden = false
    message.textContent = 'Preparing PNG…'
    button.ariaBusy = 'true'
    function failed() {
      if (signal.aborted) return
      window.clearTimeout(timeout)
      pending?.abort()
      message.textContent = 'Capture failed. Try again.'
      button.ariaBusy = 'false'
    }
    // The first readback can queue behind the initial scene. Keep a slow
    // capture cancellable and let the same encode finish before asking for a retry.
    timeout = window.setTimeout(() => {
      if (signal.aborted) return
      message.textContent = 'Still preparing… Dismiss to cancel.'
      timeout = window.setTimeout(failed, 30000)
    }, 15000)
    // Snapshot the original drawing buffer synchronously before presentation.
    // A new target or capture retires the entire request, including late encodes.
    canvas.addEventListener(
      'observatory-draw',
      () => {
        const size = canvas.width + ' × ' + canvas.height
        try {
          canvas.toBlob((blob) => {
            if (signal.aborted) return
            if (!blob?.size || blob.type !== 'image/png') return failed()
            window.clearTimeout(timeout)
            button.ariaBusy = 'false'
            message.textContent = size
            link.download = 'observatory-' + key + '.png'
            link.href = URL.createObjectURL(blob)
            link.hidden = false
            // Leave the final action to a native click, including in WebKit.
            if (document.activeElement === button) link.focus()
          }, 'image/png')
        } catch {
          failed()
        }
      },
      { once: true, signal },
    )
    draw()
  }
  return { clear, capture }
}
