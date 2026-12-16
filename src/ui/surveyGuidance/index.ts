import css from './guide.css?inline'

// Read-only advice from the current flight. Never retain its journal.
export interface SurveyHint {
  readonly title: string
  readonly reason: string
  readonly unmet: readonly string[]
  readonly targetId?: string
}

/** Mount once per paused menu. The caller supplies the last observed step
 * and any pilot note, and withdraws obsolete offers by passing null. */
export function createSurveyGuidance(host: HTMLElement, returnTo: HTMLElement) {
  const doc = host.ownerDocument
  const root = doc.createElement('aside')
  root.className = 'survey-guide'
  root.ariaLabel = 'Survey guide'
  root.hidden = true
  root.innerHTML = `
    <div class="sg-bar">
      <button type="button" data-guide="toggle" aria-label="Survey guide" aria-expanded="false">
        <span>Survey guide</span><strong data-guide="title" dir="auto"></strong>
      </button>
      <div data-guide="note" role="status" dir="auto"></div>
      <button type="button" data-guide="dismiss" aria-label="Dismiss survey guide">Dismiss</button>
    </div>
    <div class="sg-body" hidden>
      <div data-guide="reason" dir="auto"></div>
      <div class="sg-needs">Still needed<ul data-guide="unmet"></ul></div>
      <div class="sg-id">Target ID · <bdi data-guide="target"></bdi></div>
    </div>`
  const style = doc.createElement('style')
  style.textContent = css
  root.prepend(style)
  const get = (id: string) => root.querySelector<HTMLElement>('[data-guide="' + id + '"]')!
  const toggle = get('toggle')
  const dismiss = get('dismiss')
  dismiss.ariaDescription = 'Hide this guide until you leave Flights.'
  const body = root.querySelector<HTMLElement>('.sg-body')!
  const title = get('title'),
    note = get('note'),
    reason = get('reason'),
    unmet = get('unmet'),
    target = get('target')
  let dismissed = false
  let disposed = false
  function expand(open: boolean) {
    body.hidden = !open
    toggle.ariaExpanded = String(open)
  }
  function text(element: Element, value: string) {
    if (element.textContent !== value) element.textContent = value
  }
  function visible(element: HTMLElement, show: boolean) {
    if (element.hidden === show) element.hidden = !show
  }
  function clear() {
    if (root.hidden) return
    if (root.contains(doc.activeElement)) returnTo.focus()
    root.hidden = true
    expand(false)
    toggle.ariaDescription = null
    for (const el of [title, reason, note, target]) text(el, '')
    unmet.replaceChildren()
  }
  function update(hint: SurveyHint | null, pilotNote = '') {
    if (disposed || dismissed) return
    if (!hint && !pilotNote) {
      clear()
      return
    }
    // A refusal can outlive its offer. Clear the old details even if
    // the note stays visible, with no implicit reopening on the next offer.
    if (!hint && !toggle.hidden) {
      if (doc.activeElement === toggle) dismiss.focus()
      expand(false)
    }
    visible(toggle, !!hint)
    toggle.ariaDescription = hint?.title ?? null
    text(title, hint?.title ?? '')
    text(reason, hint?.reason ?? '')
    text(note, pilotNote)
    visible(note, !!pilotNote)
    text(target, hint?.targetId ?? '')
    visible(target.parentElement!, !!hint?.targetId)
    const needs = hint?.unmet ?? []
    visible(unmet.parentElement!, !!needs.length)
    while (unmet.childElementCount > needs.length) unmet.lastElementChild!.remove()
    for (let i = 0; i < needs.length; i++) {
      let row = unmet.children.item(i)
      if (!row) {
        row = doc.createElement('li')
        row.setAttribute('dir', 'auto')
        unmet.append(row)
      }
      text(row, needs[i]!)
    }
    visible(root, true)
  }
  toggle.onclick = () => {
    if (!root.hidden && !toggle.hidden) expand(!!body.hidden)
  }
  dismiss.onclick = () => {
    if (root.hidden) return
    dismissed = true
    clear()
  }
  // Escape steps back through the disclosure before leaving the paused menu.
  root.onkeydown = (event) => {
    if (event.key !== 'Escape' || event.isComposing || body.hidden) return
    event.preventDefault()
    event.stopPropagation()
    expand(false)
    toggle.focus()
  }
  function dispose() {
    disposed = true
    root.onkeydown = null
    toggle.onclick = dismiss.onclick = null
    clear()
    root.remove()
  }
  host.append(root)
  return {
    update,
    dispose,
    get state() {
      if (disposed) return 'disposed'
      if (dismissed) return 'dismissed'
      if (root.hidden) return 'empty'
      if (toggle.hidden) return 'note'
      return body.hidden ? 'folded' : 'open'
    },
  }
}
