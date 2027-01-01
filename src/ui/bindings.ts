import { defaultSettings } from '../core'
import type { Binding, Bindings, Dispatch } from '../core/contracts'
import { key } from './readings'

const labels: Record<Binding, string> = {
  pitchUp: 'Pitch up',
  pitchDown: 'Pitch down',
  yawLeft: 'Yaw left',
  yawRight: 'Yaw right',
  rollLeft: 'Roll left',
  rollRight: 'Roll right',
  strafeLeft: 'Slide left',
  strafeRight: 'Slide right',
  liftUp: 'Lift up',
  liftDown: 'Lift down',
  forward: 'Forward',
  backward: 'Backward',
  thrust: 'Main thrust',
  cut: 'Cut thrust',
  holdManual: 'Manual',
  holdDamp: 'Stop rotation',
  holdPrograde: 'Prograde',
  holdRetrograde: 'Retrograde',
  holdTarget: 'Face target',
  execute: 'Execute burn',
  scan: 'Scan',
  collect: 'Collect',
  orbit: 'Orbit map',
  system: 'System map',
  galaxy: 'Galaxy map',
  autopilot: 'Autopilot',
  view: 'Change view',
  recenter: 'Recentre camera',
  slower: 'Slower',
  faster: 'Faster',
  settings: 'Settings',
  pause: 'Pause',
  capture: 'Photograph',
  debug: 'Debug',
}
const actions = Object.keys(labels) as Binding[]
const defaults = defaultSettings().bindings
const keyName = (layout: Bindings, action: Binding) => layout[action]!.replace(/^(Key|Digit)/, '')

export function swap(bindings: Bindings, first: Binding, second: Binding): Bindings {
  return {
    ...defaults,
    ...bindings,
    [first]: bindings[second] ?? defaults[second]!,
    [second]: bindings[first] ?? defaults[first]!,
  }
}

export function editor(container: HTMLElement, dispatch: Dispatch) {
  const prompt = container.querySelector('span')!
  const buttonsBar = container.querySelectorAll('button')
  const reset = buttonsBar[0]!
  const cancel = buttonsBar[1]!
  const confirm = buttonsBar[2]!
  const list = container.querySelector('section')!
  let layout: Bindings = {}
  let first: Binding | undefined
  let pending: Bindings | undefined

  const buttons = new Map<Binding, HTMLButtonElement>()
  for (const action of actions) {
    const button = document.createElement('button')
    button.append(labels[action], document.createElement('kbd'))
    button.onclick = () => choose(action)
    buttons.set(action, button)
    list.append(button)
  }

  function edit(message: string, patch?: Bindings) {
    pending = patch
    list.inert = !!pending
    reset.hidden = true
    confirm.hidden = !pending
    cancel.hidden = false
    confirm.textContent = first ? 'Swap' : 'Reset'
    prompt.textContent = message
    prompt.focus()
  }

  function choose(action: Binding) {
    if (!first) {
      first = action
      buttons.get(first)!.setAttribute('aria-pressed', 'true')
      edit(`${labels[first]} · ${keyName(layout, first)} — Press a key or choose another action.`)
    } else if (action === first) {
      edit('Already assigned. Choose a different key.')
    } else {
      const next = swap(layout, first, action)
      edit(
        `${labels[first]} → ${keyName(next, first)} · ${labels[action]} → ${keyName(next, action)}` +
          // Escape always closes the planner, the only place to execute.
          (next.execute === 'Escape' ? '. Escape closes Orbit. Use its Execute button.' : ''),
        next,
      )
    }
  }

  function clear(restore = false) {
    const source = first ? buttons.get(first)! : reset
    source.removeAttribute('aria-pressed')
    pending = first = undefined
    reset.hidden = list.inert = false
    cancel.hidden = confirm.hidden = true
    prompt.textContent = 'Pick an action to swap keys.'
    if (restore) source.focus()
  }
  reset.onclick = () => edit(`Restore all ${actions.length} default keys?`, { ...defaults })
  cancel.onclick = () => clear(true)
  confirm.onclick = () => {
    const bindings = pending!
    clear(true)
    dispatch({ type: 'settings', patch: { bindings } })
  }

  return {
    clear,
    cancel() {
      if (!first && !pending) return false
      clear(true)
      return true
    },
    capture(event: KeyboardEvent) {
      if (
        !first ||
        pending ||
        event.key === 'Tab' ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return
      // After Tab, Space and Enter activate the focused button as usual.
      if (event.target !== prompt && (event.key === ' ' || event.key === 'Enter')) return
      event.preventDefault()
      if (event.repeat || event.key === 'Shift') return
      const owner = actions.find((name) => layout[name] === event.code)
      if (owner && !event.shiftKey) choose(owner)
      else edit('Unavailable. Only the keys below work, without modifiers. Escape cancels.')
    },
    update(bindings: Bindings) {
      let changed = false
      for (const a of actions) if (layout[a] !== (bindings[a] ?? defaults[a])) changed = true
      if (!changed) return
      layout = { ...defaults, ...bindings }
      clear()
      for (const action of actions) {
        const button = buttons.get(action)!
        button.lastElementChild!.textContent = key(layout, action, '')
        button.ariaLabel = labels[action] + ', ' + keyName(layout, action)
      }
    },
  }
}
