import type { Dispatch, Session, Settings } from '../core/contracts'
import { editor } from './bindings'
import { horizon } from './glass'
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
  ['subtitles', 'Speech subtitles'],
] as const

// Static markup only. Flight messages and key labels are written as text.
const markup = `
  <header>
    <h2>${horizon} Settings</h2>
    <nav aria-label="Settings sections">
      <button aria-pressed="true" autofocus>Preferences</button>
      <button aria-pressed="false">Key bindings</button>
    </nav>
    <button class="done">Done</button>
  </header>
  <div class="preferences">
    <div class="quality" role="radiogroup" aria-label="Graphics preset">
      <span>Graphics preset</span>
      <div>${presets.map((p) => `<label><input type="radio" name="preset" value="${p}">${p}</label>`).join('')}</div>
    </div>
    ${ranges
      .map(
        ([field, label, min, max, step]) => `<label class="${field}">
      ${label}<input name="${field}" type="range" min="${min}" max="${max}" step="${step}">
      <b aria-hidden="true"></b></label>`,
      )
      .join('')}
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
  <aside role="status"></aside>
`

export function createSettings(root: HTMLElement, dispatch: Dispatch) {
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
  const general = find('nav button')
  const keyboard = find('nav button:last-child')

  function showKeys(show: boolean) {
    keys.clear()
    preferences.hidden = show
    bindings.hidden = !show
    keyboard.setAttribute('aria-pressed', String(show))
    general.setAttribute('aria-pressed', String(!show))
  }
  general.onclick = () => showKeys(false)
  keyboard.onclick = () => showKeys(true)
  const done = () => dispatch({ type: 'panel', panel: 'flight' })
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
      dialog.classList.toggle('still', settings.reducedMotion)
      dialog.classList.toggle('safe', settings.palette === 'colorblind')
      if (status.textContent !== message) status.textContent = message
      for (const apply of sync) apply(settings)
      keys.update(settings.bindings)
      if (!dialog.open) dialog.showModal()
    },
    dispose() {
      dialog.close()
      dialog.remove()
    },
  }
}
