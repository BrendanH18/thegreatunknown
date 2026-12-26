import { RenderPipeline } from 'three/webgpu'
import { grant, terrainGrant } from '../../flight/return-optics/budget'
import { previewOutput } from './shoulder.mjs'
import { station } from './station.mjs'
import { readSettings } from '../../../src/core/settings'
import { ridgeTexture } from '../../../src/planet/earthBakeHorizon'
import sheet from './sunset.css?inline'

// The caller withdraws the displayed picture before entry and re-stages
// the original chase eye on exit. No mission, commands or clock are lent.
export function openSunset({ host, scene, view, picture, onClose }) {
  const { life, frame, earth, cut, pass, renderer, hdr } = scene
  const solar = pass.root.solar
  life.signal.throwIfAborted()
  const doc = host.ownerDocument
  const win = doc.defaultView
  const ui = doc.createElement('div')
  ui.className = 'sunset-watch'
  ui.innerHTML = `
    <div role="timer">Preparing sunset preview…</div>
    <div role="group" aria-label="Sunset preview">
      <button type="button" disabled>Play</button>
      <input type="range" aria-label="Time in sunset preview" disabled>
      <button type="button">Back to ship</button>
    </div>`
  const label = ui.firstElementChild
  const [play, back] = ui.querySelectorAll('button')
  const slider = ui.querySelector('input')
  // The orbit receiver removes the old page's styles at handover.
  // Attach these scoped rules only while the preview owns the view.
  const style = doc.createElement('style')
  style.textContent = sheet
  ui.append(style)
  host.append(ui)
  const start = win.performance.now()
  let site, display, request, last, ridge
  let disposed = false
  let playing = !(
    readSettings().reducedMotion || win.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  let offset = 0

  function dispose() {
    if (disposed) return
    disposed = true
    life.signal.removeEventListener('abort', dispose)
    win.removeEventListener('keydown', escape, true)
    win.cancelAnimationFrame(request)
    ui.remove()
    display?.dispose()
    solar.preview.value = 0
    ridge?.map.dispose()
    if (!life.signal.aborted) {
      view.cancel()
      frame.time = picture.time
      scene.light(picture.time)
    }
  }
  function close() {
    if (disposed) return
    dispose()
    onClose()
  }
  function escape(e) {
    if (e.key !== 'Escape' || e.isComposing || e.repeat) return
    e.preventDefault()
    e.stopPropagation()
    close()
  }

  // Keep the same physical eye and lens in Earth-fixed axes. The future
  // optical epoch belongs only to the atmosphere, terrain and star field.
  function draw() {
    const { camera, observer, primary } = frame
    frame.time = picture.time + offset
    scene.light(frame.time)
    observer.position.copy(site.point).applyQuaternion(scene.rotation)
    observer.velocity.copy(earth.pole).cross(observer.position).multiplyScalar(earth.spinRate)
    scene.eye.copy(primary.position).add(observer.position)
    camera.quaternion.copy(scene.rotation).multiply(site.q)
    camera.updateMatrixWorld()
    frame.allowance = terrainGrant(grant)
    if (cut.update(frame) !== 'ready' || !cut.stats().dry) throw Error('Station unavailable')
    scene.refresh()
    const sky = scene.live.stats()
    if (!sky.ready || sky.error) throw Error('Sky unavailable')
    pass.prepare(renderer, scene.far, frame)
    scene.render(scene.main, hdr)
    cut.submitted()
    display.render()
  }
  function schedule() {
    if (request === undefined && !disposed) request = win.requestAnimationFrame(tick)
  }
  function tick(now) {
    request = undefined
    if (disposed || doc.hidden) return
    try {
      if (!display) {
        site ??= station(scene, picture)
        if (now - start > 30000) throw Error('Sunset view timed out')
        if (view.stage(picture, site.pose) !== 'ready') return schedule()
        const receipt = view.present()
        if (receipt?.tick !== picture.tick || receipt.time !== picture.time)
          throw Error('Stale station')
        ridge = ridgeTexture(site, scene.ground, frame.camera.aspect)
        solar.preview.value = 1
        display = new RenderPipeline(renderer, previewOutput(hdr, frame.camera, ridge, solar))
        display.outputColorTransform = false
        slider.min = String(Math.max(0, Math.floor(site.setting - 900)))
        slider.max = String(Math.ceil(site.setting + 1200))
        offset = Math.max(0, site.setting - 510)
        play.disabled = slider.disabled = false
      }
      if (playing && last !== undefined) offset += (now - last) * 0.03
      if (offset >= Number(slider.max)) {
        offset = Number(slider.max)
        playing = false
      }
      draw()
      last = now
      slider.value = String(Math.round(offset))
      const seconds = Math.round(offset)
      const two = (n) => String(n).padStart(2, '0')
      const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(two)
        .join(':')
      slider.setAttribute('aria-valuetext', '+' + time + ' from landing')
      label.textContent = 'Sunset preview · +' + time + ' · 36 m'
      play.textContent = playing
        ? 'Pause 30×'
        : offset >= Number(slider.max)
          ? 'Replay'
          : 'Play 30×'
      if (playing) schedule()
    } catch {
      label.textContent = 'Sunset unavailable. Return to your ship.'
      play.disabled = slider.disabled = true
    }
  }
  play.onclick = () => {
    if (offset >= Number(slider.max)) offset = Number(slider.min)
    playing = !playing
    last = undefined
    schedule()
  }
  slider.oninput = () => {
    playing = false
    offset = slider.valueAsNumber
    schedule()
  }
  back.onclick = close
  win.addEventListener('keydown', escape, true)
  life.signal.addEventListener('abort', dispose, { once: true })
  back.focus({ preventScroll: true })
  schedule()
  return { dispose }
}
