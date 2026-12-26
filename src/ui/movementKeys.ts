import type { Binding, Bindings, Settings } from '../core/contracts'
import { defaultSettings } from '../core/settings'
import { key } from './readings'

export const clamp = (value: number) => Math.min(1, Math.max(-1, value))
export const modal = 'dialog[open], [aria-modal=true]:not(dialog,[hidden],[aria-hidden=true])'

// Every finger, key and switch holds one direction until its own release.
export function contacts(apply: () => void) {
  const held = new Map<number | string, string>()
  return {
    held,
    down(code: string) {
      if (!held.size) return 0
      for (const key of held.values()) if (key === code) return 1
      return 0
    },
    release(id: number | string) {
      if (held.delete(id)) apply()
    },
  }
}

/** Every way a held button can let go. Each deck decides how a press starts. */
export function holdable(
  button: HTMLButtonElement,
  release: (id: number | string) => void,
  press: (key: string) => void,
) {
  button.onpointerup =
    button.onpointercancel =
    button.onlostpointercapture =
      (e) => release(e.pointerId)
  button.oncontextmenu = (e) => e.preventDefault()
  button.onkeydown = (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (!e.repeat) press(e.key)
  }
  button.onblur = () => {
    release(' ')
    release('Enter')
  }
}

/** Let go whenever the page stops receiving input. Returns whether it has focus. */
export function guardFocus(
  signal: AbortSignal,
  clear: () => void,
  release: (id: string) => void,
  padChanged: (event: GamepadEvent) => void,
) {
  const capture = { signal, capture: true }
  let focused = document.hasFocus()
  function keyup(e: KeyboardEvent) {
    release(e.code)
    release(e.key)
  }
  function blur() {
    focused = false
    clear()
  }
  function focus() {
    focused = true
  }
  window.addEventListener('keyup', keyup, capture)
  window.addEventListener('blur', blur, { signal })
  window.addEventListener('focus', focus, { signal })
  window.addEventListener('pagehide', clear, { signal })
  window.addEventListener('contextmenu', clear, capture)
  document.addEventListener('visibilitychange', clear, { signal })
  window.addEventListener('gamepadconnected', padChanged, { signal })
  window.addEventListener('gamepaddisconnected', padChanged, { signal })
  return () => focused
}

// Walking and docking reuse the six attitude keys. Pointer contacts retain
// their direction even when the pilot changes keyboard layout in Settings.
export function movementKeys(
  controls: readonly (readonly [Binding, string, ...string[]])[],
  buttons: HTMLButtonElement[],
  settings: Pick<Settings, 'bindings'> = defaultSettings(),
) {
  const commands = new Map<string, Binding>()
  let previous: Bindings | undefined
  function refresh() {
    const { bindings } = settings
    if (bindings === previous) return
    previous = bindings
    commands.clear()
    controls.forEach(([action, label], i) => {
      const button = buttons[i]!
      const name = key(bindings, action, '')
      const code = bindings[action]
      if (code) commands.set(code, action)
      button.lastElementChild!.textContent = name
      button.title = label + ' (' + name + ')'
      button.setAttribute('aria-keyshortcuts', name)
    })
  }
  refresh()
  return { refresh, commands }
}
