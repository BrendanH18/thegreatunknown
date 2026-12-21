import type { Binding, Bindings, Settings } from '../core/contracts'
import { defaultSettings } from '../core/settings'
import { key } from './readings'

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
