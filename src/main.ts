declare const __BUILD_SHA__: string

const query = new URLSearchParams(location.search)
const startup = document.querySelector<HTMLElement>('#startup')!
const status = document.querySelector<HTMLElement>('#status')!
const retry = document.querySelector<HTMLButtonElement>('#retry')!
retry.addEventListener('click', () => location.reload())

function failed(reason: unknown) {
  console.warn('Flight startup failed', reason)
  startup.hidden = false
  retry.hidden = false
  let message =
    'Flight interrupted. Check the connection and enable WebGPU or WebGL2. Restart to return to orbit.'
  if (reason instanceof Error) {
    if (reason.name === 'HDRTargetUnsupportedError')
      message =
        'This device cannot render high dynamic range colour. Try WebGPU or WebGL2 with 16-bit float colour support.'
    else if (reason.message === 'Texture size below the available Earth maps')
      message = 'Earth needs a device that supports textures at least 4096 pixels wide.'
    else if (reason.message === 'Earth textures unavailable')
      message = 'Earth imagery could not load. Check your connection and restart flight.'
    else if (reason.message === 'Simulation stopped')
      message = 'The flight simulation stopped. Restart to return to a fresh orbit.'
  }
  status.textContent = message
  retry.focus({ preventScroll: true })
}

if (location.pathname === '/account') {
  void import('./cloud/account').then(({ showAccount }) => showAccount()).catch(failed)
} else if (location.search === '?sound=check') {
  document.body.replaceChildren(startup)
  status.textContent = 'Loading sound check…'
  void import('./audio/ownerCheck')
    .then(({ openCheck }) => openCheck(__BUILD_SHA__))
    .catch(() => {
      status.textContent = 'Sound check unavailable. Check your connection and try again.'
      retry.textContent = 'Retry sound check'
      retry.hidden = false
    })
} else if (query.has('graphics')) {
  void import('./flight/graphics').catch(failed)
} else {
  void launch().catch(failed)
}

async function launch() {
  if (location.pathname === '/play' && query.get('intro') === '1' && !query.has('selftest')) {
    const { briefGuest } = await import('./cloud/account')
    await briefGuest()
    query.delete('intro')
    history.replaceState(
      history.state,
      '',
      '/play' + (query.size ? '?' + query : '') + location.hash,
    )
  }
  document.body.classList.add('flying')
  document.documentElement.dataset.build = __BUILD_SHA__
  const { start } = await import('./flight/boot')
  await start(__BUILD_SHA__, query.has('selftest'), failed)
}
