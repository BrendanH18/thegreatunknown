import styles from './briefing.css?inline'

type Button = (text: string, action: () => void | Promise<void>) => HTMLButtonElement

// A new account sees the welcome step first. Guests start on the shared
// lesson choice. Backing out of either step leaves the archives alone.
export function showBriefing(
  main: HTMLElement,
  button: Button,
  fly: (guided: boolean) => void | Promise<void>,
  account?: { pilot: string; guest: () => void; leave: () => Promise<void> },
) {
  const style = document.createElement('style')
  style.textContent = styles
  main.prepend(style)
  main.classList.add('boarding')
  const title = main.querySelector('h1')!
  const home = main.querySelector<HTMLElement>('.home')!
  const back = account && button('← Back to account', welcome)
  if (back) {
    back.className = 'home'
    home.after(back)
  }
  const step = main.querySelector('small')!
  const note = main.querySelector<HTMLElement>('[role=status]')!
  const actions = main.querySelector<HTMLElement>('.options')!
  const manual = document.createElement('p')
  manual.className = 'manual'
  const save = account ? 'To keep your flight' : 'To keep your flight in this browser'
  manual.innerHTML = `${save}, open <strong>Flights → New &amp; saved flights → Save flight</strong>.`
  actions.after(manual)
  const footer = main.querySelector('footer')!
  footer.replaceChildren(footer.querySelector('nav')!)
  const scene = document.createElement('figure')
  scene.innerHTML = `<img src="/home-earth.jpg" alt="" width="2080" height="1300">
    <figcaption>Sol Campaign <span>Earth orbit · 400 km</span></figcaption>`
  main.prepend(scene)
  const body = document.createElement('div')
  body.className = 'instructions'
  title.after(body)
  title.tabIndex = -1
  const access = account && document.createElement('div')
  if (account && access) {
    access.className = 'account-access'
    access.innerHTML = '<a href="/account?manage">Manage account</a>'
    access.append(button('Sign out', account.leave))
    footer.before(access)
  }

  function heading(label: string, count: number) {
    home.hidden = !!account && count !== 1
    if (back) back.hidden = count === 1
    if (access) access.hidden = count !== 1
    manual.hidden = count !== 2
    main.classList.toggle('lesson-choice', count === 2)
    step.textContent = account ? 'First flight · ' + count + ' of 2' : 'First flight · Sol Campaign'
    document.title = label + ' · The Great Unknown'
    title.textContent = label
    actions.replaceChildren()
    note.textContent = ''
  }

  function welcome() {
    if (!account) return
    heading('Welcome aboard', 1)
    body.innerHTML = `<p>Your ship is in orbit 400 km above Earth. Learn the controls on a guided flight or explore on your own.</p>
      <p class="pilot"></p>
      <p>Use this account to save your ship, progress and discoveries across devices.</p>`
    body.querySelector('.pilot')!.textContent = 'Signed in as ' + account.pilot
    button('Use cloud saves', lesson).className = 'primary'
    button('Play as guest', account.guest).className = 'guest-link'
    title.focus({ preventScroll: true })
    main.scrollIntoView({ block: 'start' })
  }

  function lesson() {
    heading('Your first orbit', 2)
    const intro = account
      ? 'Follow the highlighted controls or use the keys shown in flight. Skip at any time.'
      : 'You’re 400 km above Earth. Follow the highlighted controls or fly on your own. Skip at any time.'
    body.innerHTML = `<p>${intro}</p>
      <ol>
        <li><strong>Survey Earth</strong>Scan Earth and gather dust for upgrades.</li>
        <li><strong>Plan a burn</strong>Preview your new orbit before using fuel.</li>
        <li><strong>Fly the plan</strong>Fire the engines, then compare your orbit with the forecast.</li>
      </ol>`
    button('Start tutorial', () => fly(true)).className = 'primary'
    button(account ? 'Skip tutorial' : 'Fly on my own', () => fly(false))
    title.focus({ preventScroll: true })
    main.scrollIntoView({ block: 'start' })
  }

  if (account) welcome()
  else lesson()
}
