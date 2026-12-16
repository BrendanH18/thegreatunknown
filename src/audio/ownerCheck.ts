import { checkSession } from './ownerCheckSession'
import { mountSoundCheck } from './soundCheck'
import './ownerCheck.css'

export function openCheck(sha: string) {
  const root = document.createElement('main')
  root.className = 'owner-check'
  root.innerHTML = `
    <h1>The Great Unknown</h1>
    <div></div>
    <section aria-label="Check details">
      <button type="button">Reset check</button>
      <p>Listening is optional. Use Silent control or repeat the preview to compare runs.</p>
      <p>Reset stops playback and clears results. Download JSON first to keep a copy.</p>
      <label>Build ID
        <textarea readonly rows="2" spellcheck="false"></textarea>
      </label>
    </section>`
  const build = root.querySelector('textarea')!
  build.value = sha
  // WebKit can collapse the selection during its default click handling.
  build.onfocus = build.onclick = () => {
    requestAnimationFrame(() => {
      if (document.activeElement === build) build.select()
    })
  }
  const host = root.querySelector('div')!
  const session = checkSession()
  let dispose: (() => void) | undefined
  function mount() {
    dispose ??= mountSoundCheck(host, session)
  }
  function stop() {
    dispose?.()
    dispose = undefined
  }
  root.querySelector<HTMLButtonElement>('section > button')!.onclick = () => {
    stop()
    mount()
  }
  // A history restoration must start just as quietly as a fresh visit.
  mount()
  window.addEventListener('pagehide', stop)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) mount()
  })
  document.title = 'Sound check · The Great Unknown'
  document.documentElement.dataset.build = sha
  document.body.replaceChildren(root)
}
