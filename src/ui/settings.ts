import type { FlightSoundControls } from '../audio/flightSound'
import type { Phase } from '../audio/gate'
import { soundPress } from '../audio/soundPress'
import type { Dispatch, Session, Settings } from '../core/contracts'
import { createPads } from '../core/input-pads'
import { label } from '../core/labels'
import { editor } from './bindings'
import { settingsIcon } from './glass'
import './settings.css'

const presets = ['low', 'medium', 'high', 'ultra'] as const
const ranges = [
  ['scale', 'Render scale', 0.5, 2, 0.05],
  ['fov', 'Vertical FOV', 30, 120, 1],
  ['volume', 'Volume', 0, 1, 0.01],
] as const
const switches = [
  ['palette', 'Colour-safe palette'],
  ['reducedMotion', 'Reduce motion'],
  ['subtitles', '<span>Speech subtitles<small>When dialogue is available</small></span>'],
] as const
const soundChoices: Record<Phase, [string, string]> = {
  fresh: ['Music and flight cues', 'Enable sound'],
  silent: ['Music and flight cues', 'Enable sound'],
  starting: ['Starting sound…', 'Cancel'],
  enabled: ['Sound plays when you resume flight.', 'Mute sound'],
  interrupted: ['Sound paused', 'Resume sound'],
  retry: ['Sound unavailable', 'Retry sound'],
  muted: ['Raise the volume, then enable sound.', ''],
  disposed: ['', ''],
}

// Static markup only. Flight messages and key labels are written as text.
const markup = `
  <header>
    <h2>${settingsIcon} Settings</h2>
    <nav aria-label="Settings sections">
      <button aria-pressed="true" autofocus>Preferences</button>
      <button aria-pressed="false">Key bindings</button>
      <button aria-pressed="false">Gamepad</button>
    </nav>
    <button class="done">Done</button>
  </header>
  <div class="preferences">
    <div class="quality" role="radiogroup" aria-label="Graphics preset">
      <span>Graphics preset</span>
      <div>${presets.map((p) => `<label><input type="radio" name="preset" value="${p}">${label(p)}</label>`).join('')}</div>
    </div>
    ${ranges
      .map(
        ([field, label, min, max, step]) => `<label class="${field}">
      <span>${label}${field === 'scale' ? '<small id="flight-resolution"></small>' : ''}</span>
      <input name="${field}" type="range" min="${min}" max="${max}" step="${step}">
      <b aria-hidden="true"></b></label>`,
      )
      .join('')}
    <div class="flightAudio" hidden>
      <small aria-live="polite" aria-atomic="true"></small>
      <button type="button"></button>
    </div>
    ${switches
      .map(
        ([field, label]) => `<label class="${field}">
      ${label}<input name="${field}" type="checkbox" role="switch"><i aria-hidden="true"></i></label>`,
      )
      .join('')}
  </div>
  <div class="bindings" hidden>
    <div><span role="status" tabindex="-1"></span>
      <button>Reset keys</button><button hidden>Cancel</button><button hidden></button>
    </div>
    <section aria-label="Flight keys"></section>
  </div>
  <div class="gamepad" hidden tabindex="0" role="region" aria-label="Standard gamepad">
    <strong role="status"></strong>
    <p>Press a button to connect. Release all buttons and centre the sticks before returning to flight.</p>
    <p>Pause and landing assist block heading holds. With manual landing trim, the left trigger selects Level and keeps your throttle setting. Other heading holds stay off.</p>
    <dl>
      <dt>Left stick</dt><dd>Yaw and pitch</dd>
      <dt>Right stick</dt><dd>Slide and lift</dd>
      <dt>Shoulder buttons</dt><dd>Roll left and right</dd>
      <dt>D-pad up / down</dt><dd>Forward / backward</dd>
      <dt>D-pad left / right</dt><dd>Retrograde / prograde</dd>
      <dt>Left trigger</dt><dd>Stop rotation (Damp)</dd>
      <dt>Press left stick</dt><dd>Manual rotation</dd>
      <dt>Press right stick</dt><dd>Face target</dd>
      <dt>Right trigger</dt><dd>Main thrust</dd>
      <dt>East button</dt><dd>Cut thrust</dd>
      <dt>South button</dt><dd>Scan</dd>
      <dt>Back / Select</dt><dd>Collect orbital dust</dd>
      <dt>West button</dt><dd>Change view</dd>
      <dt>North button</dt><dd>Orbit map</dd>
      <dt>Start / Menu</dt><dd>Pause / resume</dd>
    </dl>
    <p>On foot, use the left stick to walk, the right stick to turn and the right trigger for brisk pace. Use the shoulder buttons to switch targets. Press D-pad up to face the target and down to collect a sample or board.</p>
    <p>Use touch, a mouse or the keyboard for menus.</p>
  </div>
  <aside role="status"></aside>
`

export function createSettings(root: HTMLElement, dispatch: Dispatch, sound?: FlightSoundControls) {
  const dialog = document.createElement('dialog')
  dialog.className = 'tgu-settings'
  dialog.setAttribute('aria-label', 'Settings')
  dialog.innerHTML = markup
  root.append(dialog)
  const find = (selector: string) => dialog.querySelector<HTMLElement>(selector)!
  const input = (name: string) => dialog.querySelector<HTMLInputElement>(`[name="${name}"]`)!
  const preferences = find('.preferences')
  const bindings = find('.bindings')
  const keys = editor(bindings, dispatch)
  const status = find('aside')
  const resolution = find('#flight-resolution')
  input('scale').setAttribute('aria-label', 'Render scale')
  input('scale').setAttribute('aria-describedby', resolution.id)
  const canvas = document.querySelector<HTMLCanvasElement>('#space')
  let width = 0
  let height = 0
  const gamepad = find('.gamepad')
  const connected = find('.gamepad strong')
  const pads = createPads()
  let timer: number | undefined
  // Sample independently while flight input is disarmed. A held trigger
  // must never count as a fresh press or arm the flight on exit.
  function inspect() {
    pads.reset()
    pads.poll()
    const state = pads.stats.padStatus
    const message =
      state === 'ready'
        ? 'Standard gamepad ready'
        : state === 'blocked'
          ? 'Pad ' + pads.stats.padBlocked
          : state === 'no pad'
            ? 'Waiting for a gamepad'
            : 'Gamepad ' + state
    if (connected.textContent !== message) connected.textContent = message
  }
  const sections = [preferences, bindings, gamepad]
  const buttons = dialog.querySelectorAll('nav button')
  buttons.forEach((button, index) => {
    button.addEventListener('click', () => {
      keys.clear()
      sections.forEach((section, i) => {
        section.hidden = i !== index
        buttons[i]!.setAttribute('aria-pressed', String(i === index))
      })
      window.clearInterval(timer)
      if (!gamepad.hidden) {
        inspect()
        timer = window.setInterval(inspect, 300)
      }
    })
  })
  let returning = false
  const events = new AbortController()
  const audio = find('.flightAudio')
  const description = audio.querySelector('small')!
  const choice = audio.querySelector('button')!
  let phase: Phase | undefined
  function showSound(next: Phase | undefined) {
    if (next === phase) return
    cancelPress()
    phase = next
    audio.hidden = !phase || phase === 'disposed'
    if (!phase) return
    const [text, action] = soundChoices[phase]
    description.textContent = text
    choice.textContent = action
    choice.hidden = !action
  }
  const canStop = () => phase === 'enabled' || phase === 'starting'
  const cancelPress = soundPress(
    [choice],
    events.signal,
    () => {
      if (!dialog.open || returning || preferences.hidden || choice.hidden) return
      if (!sound || !phase || phase !== sound.phase) return
      sound.choose(!canStop())
      showSound(sound.phase)
    },
    canStop,
  )
  // Space clicks on release. If the action changed under a held key, that
  // release may still stop sound, but never unlock it.
  let held: Phase | undefined
  choice.onkeydown = (event) => {
    if (event.key === ' ' && !event.repeat) held = phase
  }
  choice.onkeyup = (event) => {
    if (event.key === ' ' && held !== phase && !canStop()) event.preventDefault()
  }
  function done() {
    if (returning) return
    returning = true
    dispatch({ type: 'panel', panel: 'flight' })
  }
  function escape() {
    if (!keys.cancel()) done()
  }
  find('.done').onclick = done
  dialog.oncancel = (event) => {
    event.preventDefault()
    escape()
  }
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) escape()
    } else if (event.repeat && event.key === 'Enter') event.preventDefault()
    else keys.capture(event)
  }
  const patch = (change: Partial<Settings>) => dispatch({ type: 'settings', patch: change })
  const sync: ((settings: Session['settings']) => void)[] = []
  for (const preset of presets) {
    const radio = dialog.querySelector<HTMLInputElement>(`[value="${preset}"]`)!
    radio.onchange = () => patch({ preset })
    sync.push((settings) => {
      const selected = settings.preset === preset
      if (radio.checked !== selected) radio.checked = selected
    })
  }
  for (const [field] of switches) {
    const toggle = input(field)
    toggle.onchange = () =>
      patch(
        field === 'palette'
          ? { palette: toggle.checked ? 'colorblind' : 'standard' }
          : { [field]: toggle.checked },
      )
    sync.push((settings) => {
      const enabled = field === 'palette' ? settings.palette === 'colorblind' : settings[field]
      if (toggle.checked !== enabled) toggle.checked = enabled
    })
  }
  for (const [field] of ranges) {
    const slider = input(field)
    let previous = NaN
    function display(value: number) {
      const text =
        field === 'volume'
          ? Math.round(value * 100) + '%'
          : field === 'fov'
            ? Number(value.toFixed(1)) + '°'
            : value.toFixed(2) + '×'
      slider.nextElementSibling!.textContent = text
      slider.ariaValueText = text
    }
    slider.oninput = () => display(slider.valueAsNumber)
    slider.onchange = () => patch({ [field]: slider.valueAsNumber })
    sync.push((settings) => {
      if (previous === settings[field]) return
      previous = settings[field]
      slider.value = String(previous)
      display(previous)
    })
  }

  return {
    update({ settings, message }: Session) {
      if (canvas && (width !== canvas.width || height !== canvas.height)) {
        width = canvas.width
        height = canvas.height
        resolution.textContent = `${width} × ${height} px`
      }
      dialog.classList.toggle('still', settings.reducedMotion)
      dialog.classList.toggle('safe', settings.palette === 'colorblind')
      if (status.textContent !== message) status.textContent = message
      showSound(sound?.phase)
      for (const apply of sync) apply(settings)
      keys.update(settings.bindings)
      if (!dialog.open) dialog.showModal()
    },
    dispose() {
      events.abort()
      window.clearInterval(timer)
      dialog.close()
      dialog.remove()
    },
  }
}
