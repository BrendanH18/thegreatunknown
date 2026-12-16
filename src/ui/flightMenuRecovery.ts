import type { Action, MenuSample } from '../core/contracts'

// Only the owner can positively identify a damaged slot. A failed inspection
// alone is never sufficient. A damaged body may still have a readable header.
function identity(s: MenuSample) {
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff) return
  const matches = s.slots.filter((slot) => slot.mode === s.mode)
  const header = matches[0]
  if (matches.length > 1 || header?.revision === 0) return
  return {
    mode: s.mode,
    seed: s.seed,
    canSave: s.canSave,
    canTravel: s.canTravel,
    header: header && { ...header },
  }
}
export function recoveryTarget(s: MenuSample) {
  return s.canRecover ? identity(s) : undefined
}
export type RecoveryTarget = NonNullable<ReturnType<typeof recoveryTarget>>

export function matchesFlight(target: RecoveryTarget, s: MenuSample) {
  const current = identity(s)
  const a = target.header,
    b = current?.header
  return (
    !!current &&
    target.mode === current.mode &&
    target.seed === current.seed &&
    // A busy owner can temporarily disable every action during preparation.
    (s.busy ||
      (s.canRecover === true &&
        target.canSave === current.canSave &&
        target.canTravel === current.canTravel)) &&
    !!a === !!b &&
    a?.revision === b?.revision &&
    a?.seed === b?.seed &&
    a?.time === b?.time
  )
}

export function reviewable(target: RecoveryTarget, s: MenuSample) {
  const offer = s.recovery
  if (
    !s.busy &&
    offer &&
    offer.mode === target.mode &&
    matchesFlight(target, s) &&
    typeof offer.fingerprint === 'string' &&
    /^[0-9a-f]{64}$/i.test(offer.fingerprint) &&
    Number.isSafeInteger(offer.bytes) &&
    offer.bytes > 0
  )
    return { ...offer }
}

export function recoveryDialog(
  menu: HTMLDialogElement,
  target: RecoveryTarget,
  offer: NonNullable<MenuSample['recovery']>,
  flight: string,
  finish: (action: Action) => void,
) {
  // Create fresh controls for each offer. A late click on a retired button
  // cannot commit a subsequent review, even for identical bytes.
  const dialog = document.createElement('dialog')
  dialog.className = 'recovery'
  dialog.setAttribute('role', 'alertdialog')
  dialog.ariaLabel = 'Recover unreadable save?'
  dialog.innerHTML = `<h3>Recover unreadable save?</h3>
    <div class="identity"><strong></strong><span></span></div>
    <div class="digest">SHA-256<code class="fingerprint"></code></div>
    <p>Your active flight will replace this save. The unreadable data will stay on this device in a separate copy. Export first for your own backup.</p>
    <div class="line"><button class="cancel" autofocus>Cancel</button>
    <button class="exportRecovery">Export damaged save</button>
    <button class="primary accept">Preserve and replace</button></div>`
  const current = 'Active flight · ' + flight
  const size = 'Unreadable save · ' + offer.bytes + ' bytes'
  dialog.querySelector('strong')!.textContent = current
  dialog.querySelector('span')!.textContent = size
  dialog.querySelector('code')!.textContent = offer.fingerprint
  dialog.ariaDescription = [
    current,
    size,
    'SHA-256 ' + offer.fingerprint,
    dialog.querySelector('p')!.textContent,
  ].join(' · ')
  const cancel = () => finish({ type: 'panel', panel: 'menu' })
  const back = dialog.querySelector<HTMLButtonElement>('.cancel')!
  const backup = dialog.querySelector<HTMLButtonElement>('.exportRecovery')!
  const confirm = dialog.querySelector<HTMLButtonElement>('.accept')!
  back.onclick = cancel
  backup.onclick = () => finish({ type: 'backupVoyage', mode: offer.mode })
  confirm.onclick = (e) => {
    if (e.detail <= 1)
      finish({ type: 'recoverVoyage', mode: offer.mode, fingerprint: offer.fingerprint })
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    cancel()
  }
  menu.append(dialog)
  dialog.showModal()
  back.focus()
  return {
    dialog,
    cancel,
    valid(s: MenuSample) {
      const next = reviewable(target, s)
      return next?.fingerprint === offer.fingerprint && next.bytes === offer.bytes
    },
    dispose() {
      back.onclick = backup.onclick = confirm.onclick = dialog.oncancel = null
      dialog.close()
      dialog.remove()
    },
  }
}
