import type { Dispatch } from '../core/contracts'
import { earthReturn } from './menuReturn'

// Local HUD actions must not dispatch panel=flight and erase the flight log.
export function focusFlight() {
  const canvas = document.querySelector<HTMLCanvasElement>('#space')
  if (canvas) canvas.focus({ preventScroll: true })
  else if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
}

export function menus(
  hud: HTMLElement,
  dispatch: Dispatch,
  photo?: () => void,
  observatory?: () => void,
  landing?: () => void,
  station?: () => void,
) {
  const targets = [{ id: '', name: 'No target' }]
  const shortcuts = { orbit: '', system: '', galaxy: '', autopilot: '' }
  const dialog = document.createElement('dialog')
  dialog.className = 'picker'
  dialog.innerHTML = `<div class="heading">
    <small></small><span class="scrollHint" hidden>More ↓</span><button>Cancel</button>
  </div><div class="choices"></div>`
  const title = dialog.querySelector('small')!
  const hint = dialog.querySelector<HTMLElement>('.scrollHint')!
  const list = dialog.querySelector<HTMLElement>('.choices')!
  const guidance = hud.querySelector<HTMLElement>('.guidance')!

  // Overlay scrollbars can disappear even when the last row is out of view.
  function scrollHint() {
    hint.hidden = list.scrollTop + list.clientHeight >= list.scrollHeight - 1
  }
  const overflow = new ResizeObserver(scrollHint)
  list.addEventListener('scroll', scrollHint, { passive: true })

  function close() {
    if (!dialog.open) return
    overflow.disconnect()
    dialog.close()
    if (dialog.contains(guidance)) hud.prepend(guidance)
    list.replaceChildren()
    dialog.remove()
    focusFlight()
  }
  dialog.querySelector('button')!.onclick = close
  dialog.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  dialog.onclick = (event) => {
    if (event.target === dialog) close()
  }
  dialog.onkeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const buttons = Array.from(list.querySelectorAll('button'))
    const index = buttons.findIndex((button) => button === event.target)
    const count = buttons.length
    let next = -1
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = count - 1
    else if (event.key === 'ArrowDown') next = (index + 1) % count
    else if (event.key === 'ArrowUp') next = index <= 0 ? count - 1 : index - 1
    else if (event.key.length === 1 && event.key !== ' ') {
      for (let i = 1; i <= count; i++) {
        const candidate = (index + i) % count
        if (buttons[candidate]!.textContent.toLowerCase().startsWith(event.key.toLowerCase())) {
          next = candidate
          break
        }
      }
    }
    if (next < 0) return
    event.preventDefault()
    buttons[next]!.focus()
  }

  function show(kind: 'charts' | 'flights' | 'targets', current: string) {
    const label = { charts: 'Maps', flights: 'Flights', targets: 'Select target' }[kind]
    dialog.classList.toggle('charts', kind !== 'targets')
    dialog.setAttribute('aria-label', label)
    title.textContent = label
    list.replaceChildren()
    function add(name: string, choose: () => void) {
      const button = document.createElement('button')
      button.textContent = name
      button.onclick = () => {
        if (!dialog.open || !list.contains(button)) return
        close()
        choose()
      }
      list.append(button)
      return button
    }
    if (kind === 'flights') {
      add('New & saved flights', () => dispatch({ type: 'panel', panel: 'menu' }))
      if (station && landing)
        add('Missions', () => dispatch({ type: 'panel', panel: 'missions' })).setAttribute(
          'aria-haspopup',
          'dialog',
        )
      if (landing && !hud.classList.contains('stationOpen') && !hud.classList.contains('walking'))
        add(
          !hud.classList.contains('landingOpen')
            ? 'Landing controls'
            : hud.classList.contains('paused')
              ? 'Resume landing controls'
              : 'Close landing controls',
          landing,
        )
      if (station && !hud.classList.contains('stationOpen')) add('Space stations', station)
      if (hud.querySelector('.account'))
        add('Account & saves', () => dispatch({ type: 'panel', panel: 'account' })).setAttribute(
          'aria-haspopup',
          'dialog',
        )
      add('Flight journal', () => dispatch({ type: 'panel', panel: 'codex' }))
      add('Upgrades', () => dispatch({ type: 'panel', panel: 'upgrades' }))
      if (photo) add('Photograph', photo).setAttribute('aria-haspopup', 'dialog')
      if (observatory) add('Observatory', observatory).setAttribute('aria-haspopup', 'dialog')
      if (earthReturn && targets.some(({ id }) => id === 'sun')) {
        const entry = add('Earth Return', () => earthReturn?.(dispatch))
        entry.id = 'earth-return'
        entry.setAttribute('aria-controls', 'return-transfer')
      }
    } else if (kind === 'charts') {
      for (const panel of ['orbit', 'system', 'galaxy', 'autopilot'] as const) {
        const name = panel[0]!.toUpperCase() + panel.slice(1)
        const button = add(name, () => dispatch({ type: 'panel', panel }))
        const cap = document.createElement('kbd')
        cap.textContent = shortcuts[panel]
        button.append(cap)
      }
    } else {
      for (const { id, name } of targets) {
        const button = add(name, () => dispatch({ type: 'target', id: id || null }))
        if (id === current) button.setAttribute('aria-current', 'true')
      }
    }
    // Keep the live guidance readings and Abort control available inside the modal.
    if (!guidance.hidden) dialog.prepend(guidance)
    hud.append(dialog)
    dialog.showModal()
    const selected =
      list.querySelector<HTMLButtonElement>('[aria-current]') ?? list.querySelector('button')!
    selected.focus()
    selected.scrollIntoView({ block: 'nearest' })
    scrollHint()
    overflow.observe(list)
  }
  return { targets, shortcuts, show, close, dialog }
}
