import { targets, type CreateDeck, type Key, type Reading } from '../../observatory/contracts'
import { attachSpotCopy } from '../copySpot'
import { centered, navigation } from './input'
import { exporter } from './capture'
import './deck.css'

function icon(path: string) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`
}

const symbols: Record<Key, string> = {
  hole: 'M6 13a6 6 0 0 1 12-2M18 12a6 6 0 0 1-12 2M6 11c-12 6 3 4 6 3s19-6 6-4',
  nebula:
    'M4 17c-5-7 5-5 4-10s8-5 8 0c9-1 5 9 1 8s0 8-9 5M7 14l2-1 1-2 1 2 2 1-2 1-1 2-1-2zM15 10h1',
  pulsar: 'M3 13c6-9 15-9 18-2M3 13c3 7 12 7 18-2M14 2l-4 20M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  ocean:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M17 12a5 7 0 1 1-10 0 5 7 0 0 1 10 0M14 12a2 3 0 1 1-4 0 2 3 0 0 1 4 0',
  ring: 'M5 14a7 7 0 1 1 2 3M5 12c-12 12 25-5 13-5',
  rogue: 'M18 5a9 9 0 1 0 2 11M18 5C8 3 7 18 20 16',
  jupiter:
    'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M4 8l16 1M3 12l9 .5m4 .3 5 .2M5 16l14 1M16 13a2 1 0 1 1-4 0 2 1 0 0 1 4 0',
  sun: 'M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
}

export const createDeck: CreateDeck = (host, canvas, send, settings) => {
  const dialog = document.createElement('dialog')
  dialog.className = 'observatory'
  dialog.dataset.palette = settings.palette
  dialog.ariaLabel = 'Observatory'
  dialog.innerHTML = `
    <header>
      <div class="identity">${icon('M2 13q10-9 20-2M2 17q10-9 20-2M4 21h16M13 2v5m-2-3h4')}
        <div><strong>Observatory</strong><span>Flight paused</span></div>
      </div>
      <span class="hint">Drag<span> or use arrows</span> to pan · Pinch<span> or ±</span> to zoom<span class="swipe"> · Swipe for targets</span></span>
      <button class="share" title="Copy link" aria-label="Copy link">${icon('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7')}<span>Copy link</span></button>
      <button class="capture" title="Capture PNG" aria-label="Capture PNG">${icon('M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0')}</button>
      <div class="exposure" hidden>
        <span role="status"></span><a hidden>Download PNG</a>
        <button aria-label="Dismiss capture">${icon('M6 6l12 12M6 18 18 6')}</button>
      </div>
      <button class="fold" title="Hide controls" aria-label="Hide controls" aria-keyshortcuts="h">${icon('M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')}</button>
      <button class="exit" title="Close observatory" aria-label="Close observatory">${icon('M5 5l14 14M5 19 19 5')}</button>
    </header>
    <footer>
      <div class="readout">
        <div class="copy" role="status" aria-atomic="true">
          <small></small><h2></h2><div class="caption"></div>
        </div>
        <div class="tools">
          <button class="retry">Try again</button>
          <button class="mode"></button>
          <button class="motion"></button>
          <div class="framing">
            <button class="minus" aria-label="Zoom out" title="Zoom out">${icon('M5 12h14')}</button>
            <output class="zoom" aria-label="Magnification"></output>
            <button class="plus" aria-label="Zoom in" title="Zoom in">${icon('M5 12h14M12 5v14')}</button>
            <button class="reset" aria-label="Reset view" title="Reset view">${icon('M9 4H4v5m0 0a8.5 8.5 0 1 1 1 8')}</button>
          </div>
        </div>
      </div>
      <nav aria-label="Observation targets"></nav>
    </footer>`
  const find = <T extends HTMLElement = HTMLElement>(s: string) => dialog.querySelector<T>(s)!
  const button = (name: string) => find<HTMLButtonElement>('.' + name)
  const fold = button('fold')
  const capture = button('capture')
  const photo = exporter(canvas, capture, find('.exposure'))
  const mode = button('mode')
  const motion = button('motion')
  const retry = button('retry')
  const nav = find('nav')
  const caption = find('.caption')
  const zoom = find('.zoom')
  const minus = button('minus')
  const plus = button('plus')
  const aim = centered()
  let reading: Reading
  const copy = attachSpotCopy(button('share'), () => {
    const url = new URL('/play', location.origin)
    url.searchParams.set('observatory', reading.key)
    return url.href
  })
  let closing = false
  const life = new AbortController()
  const choices = targets.map(({ key, name }) => {
    const item = document.createElement('button')
    item.innerHTML = icon(symbols[key])
    item.append(name)
    item.onclick = () => {
      item.focus({ preventScroll: true })
      item.scrollIntoView({ inline: 'center', block: 'nearest' })
      if (reading.key !== key || reading.phase === 'error') send({ type: 'select', key })
    }
    nav.append(item)
    return item
  })
  function close() {
    if (closing) return
    photo.clear()
    closing = true
    send({ type: 'close' })
  }
  function describe() {
    if (reading.phase !== 'ready') return
    const { legend } = reading
    mode.ariaPressed = String(aim.alternate)
    const text = (aim.alternate && legend.alternateCaption) || legend.caption
    if (caption.textContent !== text) caption.textContent = text
    const magnification = aim.zoom.toFixed(2) + '×'
    if (zoom.textContent !== magnification) zoom.textContent = magnification
    minus.ariaDisabled = String(aim.zoom <= 1)
    plus.ariaDisabled = String(aim.zoom >= 4)
  }
  function draw() {
    send({ type: 'aim', aim: { ...aim } })
  }
  function change() {
    if (reading.phase !== 'ready' || closing) return
    photo.clear()
    describe()
    draw()
  }
  const { move, cancel } = navigation(canvas, aim, change, life.signal)
  function reset() {
    cancel()
    Object.assign(aim, centered())
    change()
  }
  button('exit').onclick = close
  capture.onclick = () => {
    if (reading.phase === 'ready' && !closing) photo.capture(reading.key, draw)
  }
  retry.onclick = () => {
    choices[targets.findIndex((t) => t.key === reading.key)]!.focus()
    send({ type: 'select', key: reading.key })
  }
  plus.onclick = () => move(0, 0, Math.SQRT2)
  minus.onclick = () => move(0, 0, 1 / Math.SQRT2)
  button('reset').onclick = reset
  mode.onclick = () => {
    aim.alternate = !aim.alternate
    change()
  }
  motion.onclick = () => {
    if (reading.phase === 'ready' && reading.legend.moving)
      send({ type: 'motion', playing: !reading.playing })
  }
  function foldControls(hidden: boolean) {
    photo.clear()
    copy.clear()
    dialog.classList.toggle('folded', hidden)
    fold.ariaLabel = fold.title = hidden ? 'Show controls' : 'Hide controls'
    fold.innerHTML = hidden
      ? icon('M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5')
      : icon('M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')
    if (hidden) fold.focus()
  }
  fold.onclick = () => foldControls(!dialog.classList.contains('folded'))
  dialog.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  dialog.onkeydown = (event) => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    event.stopPropagation()
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) close()
      return
    }
    if (reading.phase !== 'ready') return
    switch (event.key) {
      case 'ArrowLeft':
        move(-0.1, 0)
        break
      case 'ArrowRight':
        move(0.1, 0)
        break
      case 'ArrowDown':
        move(0, -0.1)
        break
      case 'ArrowUp':
        move(0, 0.1)
        break
      case '+':
      case '=':
        move(0, 0, Math.SQRT2)
        break
      case '-':
        move(0, 0, 1 / Math.SQRT2)
        break
      case '0':
        reset()
        break
      case 'h':
      case 'H':
        if (!event.repeat) fold.click()
        break
      default:
        return
    }
    event.preventDefault()
  }
  function update(next: Reading) {
    if (closing) return
    const i = targets.findIndex((t) => t.key === next.key)
    const target = targets[i]!
    if (next.key !== reading?.key || next.phase !== 'ready') {
      copy.clear()
      photo.clear()
      cancel()
      Object.assign(aim, centered())
      if (dialog.classList.contains('folded')) foldControls(false)
      // A lost display can restart on any target. Preserve focus on the
      // selected button even when the previously focused controls disappear.
      if (
        dialog.open &&
        (next.key !== reading.key ||
          (next.phase === 'error' && !nav.contains(document.activeElement))) &&
        document.activeElement !== button('exit') &&
        document.activeElement !== choices[i]
      )
        choices[i]!.focus()
    }
    reading = next
    dialog.dataset.phase = next.phase
    if (dialog.dataset.target !== target.key) {
      dialog.dataset.target = target.key
      choices.forEach((item, index) => (item.ariaPressed = String(index === i)))
      const sol = target.key === 'jupiter' || target.key === 'sun'
      find('small').textContent = `Remote model · ${sol ? 'Sol · ' : ''}Sandbox seed ${target.seed}`
      find('h2').textContent = target.name
      canvas.ariaLabel = target.name + ' · Remote model'
    }
    retry.hidden = next.phase !== 'error'
    fold.disabled = capture.disabled = next.phase !== 'ready'
    const legend = next.phase === 'ready' ? next.legend : undefined
    mode.hidden = !legend?.alternateLabel || !legend.alternateCaption
    mode.textContent = legend?.alternateLabel ?? ''
    motion.hidden = !legend?.moving
    if (next.phase === 'ready') {
      motion.ariaLabel = motion.title = next.playing ? 'Pause motion' : 'Play motion'
      motion.ariaPressed = String(next.playing)
      motion.innerHTML = icon(next.playing ? 'M9 5v14M15 5v14' : 'M7 4v16l12-8Z')
      describe()
    } else {
      caption.textContent = next.phase === 'loading' ? 'Acquiring view…' : next.message
    }
    // Wait for the owner's first selection before announcing or focusing a target.
    if (!dialog.open) {
      choices[i]!.autofocus = true
      dialog.showModal()
      choices[i]!.scrollIntoView({ inline: 'center', block: 'nearest' })
    }
  }
  canvas.setAttribute('role', 'img')
  dialog.prepend(canvas)
  host.append(dialog)
  return {
    update,
    dispose() {
      closing = true
      copy.dispose()
      photo.clear()
      life.abort()
      // The last legend can be a whole instrument, including its scene.
      // A queued dialog event or a stale button must not hold it open.
      reading = { phase: 'loading', key: reading.key }
      dialog.oncancel = dialog.onkeydown = null
      for (const item of dialog.querySelectorAll('button')) item.onclick = null
      dialog.close()
      dialog.remove()
      dialog.replaceChildren()
    },
  }
}
