import type { Dispatch, Hold } from '../core/contracts'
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
    <h2></h2><span class="scrollHint" hidden></span><button>Cancel</button>
  </div><p class="takeover" id="hold-takeover" hidden></p><div class="choices"></div>`
  const title = dialog.querySelector('h2')!
  const cancel = dialog.querySelector('button')!
  const takeover = dialog.querySelector<HTMLElement>('.takeover')!
  const hint = dialog.querySelector<HTMLElement>('.scrollHint')!
  const list = dialog.querySelector<HTMLElement>('.choices')!
  const guidance = hud.querySelector<HTMLElement>('.guidance')!

  // Overlay scrollbars can disappear even when the last row is out of view.
  function scrollHint() {
    const above = list.scrollTop > 1
    const below = list.scrollTop + list.clientHeight < list.scrollHeight - 1
    const message = below ? (above ? '↑ More ↓' : 'More ↓') : above ? 'More ↑' : ''
    if (hint.textContent !== message) {
      hint.hidden = !message
      hint.textContent = message
    }
  }
  const overflow = new ResizeObserver(() => {
    // Rotation can move the keyboard choice into a different row. Keep it
    // visible without snapping a touch scroll back to the initial choice.
    list.querySelector('button:focus-visible')?.scrollIntoView({ block: 'nearest' })
    scrollHint()
  })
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
  cancel.onclick = close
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
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('button:enabled'))
    const index = buttons.findIndex((button) => button === event.target)
    const count = buttons.length
    let next = -1
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = count - 1
    else if (event.key === 'ArrowDown') next = (index + 1) % count
    else if (event.key === 'ArrowUp') next = index <= 0 ? count - 1 : index - 1
    else if (
      dialog.dataset.kind === 'flights' &&
      index >= 0 &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      // Keep Up, Down and Tab in reading order. Cross to the nearest row
      // only when the flight groups actually fit side by side.
      const current = buttons[index]!
      const direction = event.key === 'ArrowLeft' ? -1 : 1
      let distance = Infinity
      for (const [i, button] of buttons.entries()) {
        if ((button.offsetLeft - current.offsetLeft) * direction <= 0) continue
        const delta = Math.abs(button.offsetTop - current.offsetTop)
        if (delta < distance) {
          distance = delta
          next = i
        }
      }
    } else if (event.key.length === 1 && event.key !== ' ') {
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
    if (next === 0) list.scrollTop = 0
    else if (next === count - 1) list.scrollTop = list.scrollHeight
  }

  function show(
    kind: 'charts' | 'flights' | 'targets' | 'holds',
    current: string,
    attitude: Hold,
    command?: 'abortBurn' | 'disengage',
  ) {
    const label = {
      charts: 'Maps',
      flights: 'Flights',
      targets: 'Select target',
      holds: 'Heading holds',
    }[kind]
    dialog.dataset.kind = kind
    dialog.setAttribute('aria-label', label)
    title.textContent = label
    // Guidance borrows the ship's target hold for its own steering vector.
    // No pilot hold is active, and the next Enter must not take over.
    const guided = kind === 'holds' && !!command
    takeover.hidden = !guided
    if (guided) {
      takeover.textContent =
        command === 'disengage'
          ? 'Choosing a hold disengages Autopilot.'
          : 'Choosing a hold cancels the burn.'
      dialog.setAttribute('aria-describedby', takeover.id)
    } else dialog.removeAttribute('aria-describedby')
    list.replaceChildren()
    function add(name: string, choose: () => void, parent = list) {
      const button = document.createElement('button')
      button.textContent = name
      button.onclick = () => {
        if (!dialog.open || !list.contains(button)) return
        close()
        choose()
      }
      parent.append(button)
      return button
    }
    if (kind === 'flights') {
      // A station, a walk or a reduced HUD can omit a whole group.
      function group(label: string) {
        const section = document.createElement('div')
        const heading = document.createElement('h3')
        heading.id = 'flight-picker-' + label.toLowerCase().replace(' ', '-')
        heading.textContent = label
        section.setAttribute('role', 'group')
        section.setAttribute('aria-labelledby', heading.id)
        section.append(heading)
        return (name: string, choose: () => void) => {
          if (!section.parentElement) list.append(section)
          return add(name, choose, section)
        }
      }
      const pilot = group('Pilot')
      pilot('New & saved flights', () => dispatch({ type: 'panel', panel: 'menu' }))
      if (hud.querySelector('.account'))
        pilot('Account & saves', () => dispatch({ type: 'panel', panel: 'account' })).setAttribute(
          'aria-haspopup',
          'dialog',
        )

      const progress = group('Progress')
      if (station && landing)
        progress('Missions', () => dispatch({ type: 'panel', panel: 'missions' })).setAttribute(
          'aria-haspopup',
          'dialog',
        )
      progress('Flight journal', () => dispatch({ type: 'panel', panel: 'codex' }))
      progress('Upgrades', () => dispatch({ type: 'panel', panel: 'upgrades' }))

      const deck = group('Flight deck')
      if (landing && !hud.classList.contains('stationOpen') && !hud.classList.contains('walking'))
        deck(
          !hud.classList.contains('landingOpen')
            ? 'Landing controls'
            : hud.classList.contains('paused')
              ? 'Resume landing controls'
              : 'Close landing controls',
          landing,
        )
      if (station && !hud.classList.contains('stationOpen')) deck('Space stations', station)

      const explore = group('Explore')
      if (photo) explore('Photograph', photo).setAttribute('aria-haspopup', 'dialog')
      if (observatory) explore('Observatory', observatory).setAttribute('aria-haspopup', 'dialog')
      if (earthReturn && targets.some(({ id }) => id === 'sun')) {
        const entry = explore('Earth Return', () => earthReturn?.(dispatch))
        entry.id = 'earth-return'
        entry.setAttribute('aria-controls', 'return-transfer')
      }
    } else if (kind === 'holds') {
      for (const [hold, label] of [
        ['manual', 'Manual · free rotation'],
        ['damp', 'Stop rotation (Damp)'],
        ['prograde', 'Prograde · along velocity'],
        ['retrograde', 'Retrograde · against velocity'],
        ['target', 'Face target'],
      ] as const) {
        const button = add(label, () => dispatch({ type: 'hold', hold }))
        if (!guided && hold === attitude) button.setAttribute('aria-current', 'true')
        if (hold === 'target' && !current) button.disabled = true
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
    const selected = guided
      ? cancel
      : (list.querySelector<HTMLButtonElement>('[aria-current]') ?? list.querySelector('button')!)
    selected.focus()
    selected.scrollIntoView({ block: 'nearest' })
    scrollHint()
    overflow.observe(list)
  }
  return { targets, shortcuts, show, close, dialog }
}
