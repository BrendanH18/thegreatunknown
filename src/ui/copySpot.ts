import styles from './copySpot.module.css'

export function attachSpotCopy(button: HTMLButtonElement, getLink: () => string) {
  const status = document.createElement('div')
  status.className = styles.toast!
  status.role = 'status'
  let manual: HTMLDialogElement | undefined
  let generation = 0
  let timeout = 0

  function clear() {
    generation++
    window.clearTimeout(timeout)
    status.textContent = ''
    status.remove()
    manual?.close()
    manual?.remove()
    manual = undefined
  }

  function fallback(url: string) {
    // A separate modal keeps text selection and Escape out of the flight controls.
    const dialog = document.createElement('dialog')
    dialog.className = styles.manual!
    dialog.ariaLabel = 'Copy link manually'
    dialog.innerHTML = `<label>Copy the selected link manually
      <textarea readonly rows="3" spellcheck="false"></textarea></label>
      <button type="button">Done</button>`
    const input = dialog.querySelector('textarea')!
    input.value = url
    function dismiss() {
      if (manual !== dialog) return
      clear()
      button.focus()
    }
    dialog.querySelector('button')!.onclick = dismiss
    dialog.oncancel = (event) => {
      event.preventDefault()
      dismiss()
    }
    manual = dialog
    document.body.append(dialog)
    dialog.showModal()
    input.focus()
    input.select()
  }

  async function copy() {
    const parent = button.closest('dialog')
    if (!parent?.open || !button.isConnected) return
    clear()
    const attempt = generation
    const url = getLink()
    const current = () => attempt === generation && parent.open && button.isConnected
    parent.append(status)
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      if (current()) fallback(url)
      return
    }
    if (!current()) return
    status.textContent = 'Link copied'
    timeout = window.setTimeout(clear, 2000)
  }

  button.addEventListener('click', copy)
  return {
    clear,
    dispose() {
      button.removeEventListener('click', copy)
      clear()
    },
  }
}
