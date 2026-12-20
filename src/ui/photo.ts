import styles from './photo.css?inline'
import { photoControls, type LiveCamera } from './photoControls'

export type PhotoSample = Readonly<{
  phase: 'ready' | 'capturing' | 'preview' | 'error'
  width: number
  height: number
  notice: string
  url?: string
}>

type Command = 'capture' | 'retake' | 'download' | 'close'

// The flight owner holds the camera and owns both the PNG and its object URL.
// Never draw a replacement preview or start a download here.
export function createPhotoPanel(
  host: HTMLElement,
  dispatch: (command: Command) => void,
  camera?: LiveCamera,
) {
  const dialog = document.createElement('dialog')
  dialog.className = camera ? 'tgu-photo live' : 'tgu-photo'
  dialog.ariaLabel = 'Photograph'
  dialog.innerHTML = `
    <header><div class="identity"><svg aria-hidden="true" width="26" height="24" viewBox="0 0 26 24">
      <path d="M1 8V2H8M18 2H25V8M25 16V22H18M8 22H1V16"/>
      <circle cx="13" cy="12" r="6"/></svg><div><h2>Photograph</h2></div></div>
      <button class="exit" aria-label="Close" title="Close (Escape)">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>
        <span>Close</span></button></header>
    <div class="frame"></div>
    <footer>
      <div role="status" aria-atomic="true" tabindex="-1"><strong></strong><div></div></div>
      <div class="actions"></div>
    </footer>`
  const close = dialog.querySelector('button')!
  const frame = dialog.querySelector<HTMLElement>('.frame')!
  const scale = document.createElement('button')
  scale.textContent = '1:1'
  scale.ariaLabel = 'Actual size'
  scale.title = 'Actual size'
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const label = status.querySelector('strong')!
  const note = status.querySelector('div')!
  const actions = dialog.querySelector<HTMLElement>('.actions')!
  const controls = camera && photoControls(dialog, frame, camera)
  const style = document.createElement('style')
  style.textContent = styles
  dialog.prepend(style)
  host.append(dialog)
  let current: PhotoSample | undefined
  let image: HTMLImageElement | undefined
  let closing = false
  let disposed = false
  let previews = 0
  let failures = 0

  function active() {
    return !disposed && !closing && dialog.open && dialog.isConnected
  }
  function exit() {
    if (!active()) return
    closing = true
    dispatch('close')
  }
  dialog.oncancel = (event) => {
    event.preventDefault()
    exit()
  }
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat && !event.isComposing) exit()
    } else if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    else controls?.key(event)
  }
  close.onclick = exit

  // A second finger or a changed preview invalidates the pending press.
  // Native keyboard and assistive clicks have zero detail.
  let pressed: EventTarget | null = null
  dialog.onpointerdown = (event) => {
    pressed = event.isPrimary && event.button === 0 ? event.target : null
  }
  dialog.onpointercancel = () => {
    pressed = null
  }
  function button(text: string, run: () => void) {
    const control = document.createElement('button')
    control.textContent = text
    let activated = false
    control.onclick = (event) => {
      if (
        !active() ||
        !actions.contains(control) ||
        control.disabled ||
        document.hidden ||
        dialog.closest('[hidden],[inert],[aria-hidden=true]') ||
        !control.checkVisibility({ visibilityProperty: true })
      )
        return
      // Browsers can count a tap on Try again as the second click on Capture.
      if (event.detail && (pressed !== control || (activated && event.detail > 1))) return
      pressed = null
      activated = true
      run()
    }
    actions.append(control)
    return control
  }

  function fit() {
    scale.setAttribute('aria-pressed', 'false')
    frame.classList.remove('actual')
    frame.removeAttribute('tabindex')
    frame.removeAttribute('aria-label')
    frame.removeAttribute('role')
  }
  function drop() {
    fit()
    scale.remove()
    scale.onclick = null
    if (image) {
      image.onload = image.onerror = null
      image.removeAttribute('src')
      image = undefined
    }
    frame.replaceChildren()
    actions.replaceChildren()
    pressed = null
  }

  function update(sample: PhotoSample) {
    if (disposed || closing) return
    const { phase, width, height, url, notice } = sample
    if (note.textContent !== notice) note.textContent = notice
    if (
      current &&
      phase === current.phase &&
      width === current.width &&
      height === current.height &&
      url === current.url
    )
      return
    const focus = !dialog.open || document.activeElement !== close
    drop()
    current = { ...sample }
    const preview = phase === 'preview'
    const busy = phase === 'capturing'
    dialog.dataset.phase = phase
    const valid =
      Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
    const size = valid ? `PNG · ${width} × ${height} px` : 'PNG'
    const capture = button(
      preview ? 'Retake' : busy ? 'Capturing…' : phase === 'error' ? 'Try again' : 'Capture',
      () => {
        if (preview && controls) return dispatch('retake')
        update({ phase: 'capturing', width, height, notice: '' })
        dispatch('capture')
      },
    )
    capture.disabled = busy
    // Reserve the same space in every phase. A double tap on Capture must
    // never find a newly enabled Download button under the second tap.
    const download = button('Download PNG', () => {
      if (
        image &&
        frame.contains(image) &&
        !image.closest('[hidden],[aria-hidden=true]') &&
        image.complete &&
        image.naturalWidth === width &&
        image.naturalHeight === height &&
        image.currentSrc === url &&
        image.src === url &&
        image.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        image.clientWidth &&
        image.clientHeight
      )
        dispatch('download')
    })
    download.disabled = true
    frame.ariaBusy = String(busy || preview)
    if (!dialog.open) dialog.showModal()
    controls?.update(!preview, busy)
    if (focus) (busy ? status : capture).focus({ preventScroll: true })

    if (!preview) {
      if (!controls)
        frame.innerHTML = `<div>Flight controls stay out of the picture.
          Cockpit instruments appear in cockpit view.</div>`
      label.textContent = busy
        ? 'Capturing photograph…'
        : phase === 'error'
          ? 'Capture failed'
          : size
      return
    }

    label.textContent = 'Loading preview…'
    const photo = new Image()
    image = photo
    photo.alt = 'Flight photograph preview'
    photo.draggable = false
    function failed() {
      if (image !== photo || !active()) return
      failures++
      download.disabled = true
      frame.replaceChildren()
      frame.ariaBusy = 'false'
      label.textContent = 'Preview unavailable · retake the photograph'
    }
    photo.onerror = failed
    photo.onload = () => {
      if (image !== photo || !active()) return
      if (
        photo.currentSrc !== url ||
        photo.naturalWidth !== width ||
        photo.naturalHeight !== height
      )
        return failed()
      frame.replaceChildren(photo)
      frame.ariaBusy = 'false'
      label.textContent = size + ' · Fit to view'
      // Inspect the decoded original directly. Never resample or replace
      // the download when the pilot pans around a high resolution image.
      close.before(scale)
      scale.onclick = () => {
        if (frame.classList.contains('actual')) {
          label.textContent = size + ' · Fit to view'
          return fit()
        }
        scale.setAttribute('aria-pressed', 'true')
        label.textContent = size + ' · Actual size'
        frame.classList.add('actual')
        frame.tabIndex = 0
        frame.setAttribute('role', 'region')
        frame.ariaLabel = 'Photograph at actual size. Scroll to inspect.'
        frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2
        frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2
      }
      previews++
      download.disabled = false
    }
    if (valid && url?.startsWith('blob:')) photo.src = url
    else failed()
  }
  return {
    update,
    stats: () => ({ previews, failures, open: dialog.open }),
    dispose() {
      disposed = true
      controls?.dispose()
      drop()
      current = undefined
      dialog.close()
      dialog.remove()
    },
  }
}
