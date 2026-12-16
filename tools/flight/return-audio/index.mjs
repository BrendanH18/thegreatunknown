/* global AbortController, AudioContext, document, window */
import { createFlightSound, smooth } from '../../../src/audio/flight'
import { createRandom } from '../../../src/core/random'
import { readSettings } from '../../../src/core/settings'
import { advancing } from '../pilot-release/mission'
import sheet from './panel.css?inline'

// The pilot hears the same hull in every camera. In vacuum only the ship
// conducts vibration. First pad load is a short knock, not a landing verdict.
function cabin(ctx) {
  const master = ctx.createGain()
  const level = smooth(master.gain)
  const sound = createFlightSound(ctx, createRandom(596).fork('return/hull'), master)
  master.connect(ctx.destination)
  return {
    level,
    update(p, paid, contact, volume) {
      const now = ctx.currentTime
      if (!p) {
        level(0, now, 0.006)
        sound.mute(now)
        return
      }
      const { bodyId, density, dynamicPa } = p.air
      const q = bodyId === 'earth' && density > 0 && dynamicPa > 0 ? dynamicPa : 0
      sound.drive(p.controls, q, true, paid, false, now)
      level(volume, now, 0.018)
      if (!contact) return
      const tone = ctx.createOscillator()
      const pulse = ctx.createGain()
      tone.connect(pulse).connect(master)
      tone.frequency.setValueAtTime(124, now)
      tone.frequency.exponentialRampToValueAtTime(49, now + 0.11)
      pulse.gain.setValueAtTime(0, now)
      pulse.gain.linearRampToValueAtTime(0.095, now + 0.006)
      pulse.gain.linearRampToValueAtTime(0, now + 0.14)
      tone.start(now)
      tone.stop(now + 0.15)
    },
    dispose() {
      master.disconnect()
      sound.dispose()
    },
  }
}

export function returnAudio(host, signal) {
  const events = new AbortController()
  const options = { signal: events.signal }
  host.innerHTML = `<style>${sheet}</style>
    <button type="button" aria-expanded="false" aria-controls="return-sound">Sound</button>
    <div id="return-sound" hidden>
      <span role="status">Sound off</span>
      <label>Volume <input type="range" min="0" max="100" /></label>
      <button type="button">Enable sound</button>
      <button type="button">Fly silent</button>
    </div>`
  const [toggle, enable, off] = host.querySelectorAll('button')
  const panel = host.querySelector('#return-sound')
  const status = panel.querySelector('span')
  const slider = panel.querySelector('input')
  let volume = readSettings().volume
  slider.value = String(Math.round(volume * 100))
  enable.disabled = !volume
  let device, mix, deadline, tick, fuel
  let touched = false
  const foreground = () => host.isConnected && document.hasFocus() && !document.hidden
  function expand(open) {
    panel.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
  }
  function state(text) {
    status.textContent = text
    toggle.textContent = mix ? 'Sound on' : device ? 'Starting' : 'Sound'
    enable.disabled = !!device || !volume
    off.textContent = mix ? 'Mute' : device ? 'Cancel' : 'Fly silent'
  }
  function retire(text = 'Flying silently') {
    window.clearTimeout(deadline)
    if (device) {
      device.onstatechange = null
      mix?.dispose()
      if (device.state !== 'closed') void device.close().catch(() => {})
      device = mix = undefined
    }
    state(text)
  }
  function failed() {
    retire('Sound unavailable')
  }
  function background() {
    expand(false)
    if (device) retire('Sound interrupted')
  }
  function dispose() {
    if (events.signal.aborted) return
    events.abort()
    retire()
    host.replaceChildren()
  }
  toggle.addEventListener('click', () => expand(panel.hidden), options)
  host.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !panel.hidden) {
        e.preventDefault()
        e.stopPropagation()
        expand(false)
        toggle.focus()
      }
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault()
    },
    options,
  )
  document.addEventListener('pointerdown', (e) => {
    if (!host.contains(e.target)) expand(false)
  }, options)
  document.addEventListener('focusin', (e) => {
    if (!host.contains(e.target)) expand(false)
  }, options)
  slider.addEventListener('input', () => {
    volume = slider.valueAsNumber / 100
    if (!volume) return retire('Volume is zero')
    if (!device) state('Sound off')
    if (mix) mix.level(volume, device.currentTime, 0.012)
  }, options)
  off.addEventListener('click', () => {
    retire()
    expand(false)
    toggle.focus()
  }, options)
  enable.addEventListener('click', async (e) => {
    if (!e.isTrusted || e.detail > 1 || panel.hidden || !volume || device || !foreground()) return
    let current
    try {
      current = device = new AudioContext({ latencyHint: 'interactive' })
      state('Starting sound…')
      off.focus({ preventScroll: true })
      deadline = window.setTimeout(failed, 5000)
      await current.resume()
      if (device !== current) return
      window.clearTimeout(deadline)
      if (!foreground() || current.state !== 'running') return failed()
      current.onstatechange = () => {
        if (current === device && current.state !== 'running') background()
      }
      mix = cabin(current)
      state('Sound enabled')
    } catch {
      if (device === current) failed()
    }
  }, options)
  window.addEventListener('pagehide', background, options)
  window.addEventListener('blur', background, options)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) background()
  }, options)
  if (signal.aborted) dispose()
  else signal.addEventListener('abort', dispose, options)

  function show(page) {
    if (events.signal.aborted) return
    if (page.done) return dispose()
    const p = page.picture
    // Follow publications even while silent. A camera change, a delayed
    // unlock or an armed command cannot replay a touchdown or start a burn.
    const fresh = p.tick > tick
    const paid = fresh && p.fuel < fuel
    const contact = !touched && p.contact?.stats.firstLoad >= 0
    touched ||= contact
    tick = p.tick
    fuel = p.fuel
    if (!mix) return
    if (!foreground() || device.state !== 'running') return background()
    try {
      if (!advancing(page) || page.mode === 'arming' || page.mode === 'released')
        mix.update(null)
      else if (fresh) mix.update(p, paid, contact, volume)
    } catch {
      failed()
    }
  }
  return { show, dispose }
}
