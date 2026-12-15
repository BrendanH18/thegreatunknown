// Runs in the page. Keep the evidence with the frame that produced it even
// when a slow Playwright command returns after the four-second flight log.
export function observeBurn() {
  const arm = 'Burn armed · steer to cancel'
  const abort = 'Burn aborted by pilot · 24.000 m/s remaining'
  const hud = document.querySelector<HTMLElement>('#hud .tgu')!
  const find = (selector: string) => hud.querySelector<HTMLElement>(selector)!
  const mission = find('.mission')
  const objective = find('.mission .objective')
  const guidance = find('.guidance')
  const fuel = find('.fuel')

  function visible(node: HTMLElement) {
    const r = node.getBoundingClientRect()
    return (
      document.visibilityState === 'visible' &&
      node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      r.width > 0 &&
      r.height > 0 &&
      r.left >= 0 &&
      r.top >= 0 &&
      r.right <= innerWidth &&
      r.bottom <= innerHeight
    )
  }

  function notice() {
    if (!visible(objective) || !objective.closest('.feedback')) return ''
    const style = getComputedStyle(objective)
    if (
      style.color.endsWith(', 0)') ||
      style.clipPath !== 'none' ||
      getComputedStyle(mission).clipPath !== 'none'
    )
      return ''
    // The HUD passes pointer events through to the flight canvas. A modal
    // or another control over the lettering must not count as a sighting.
    const range = document.createRange()
    range.selectNodeContents(objective)
    const box = objective.getBoundingClientRect()
    const lines = [...range.getClientRects()]
    if (
      !lines.length ||
      lines.some(
        (r) =>
          !r.width ||
          !r.height ||
          r.left < box.left - 1 ||
          r.right > box.right + 1 ||
          r.top < box.top - 1 ||
          r.bottom > box.bottom + 1 ||
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id !== 'space',
      )
    )
      return ''
    return objective.textContent
  }

  function read(event: string) {
    const { x, y, width, height } = objective.getBoundingClientRect()
    const countdown = find('.ignition')
    return {
      event,
      ms: performance.now(),
      text: notice(),
      box: [x, y, width, height],
      fuel: visible(fuel) ? fuel.textContent.replace(/\s+/g, ' ') : null,
      guidance: visible(guidance),
      phase: visible(find('.phase')) ? find('.phase').textContent : '',
      seconds: visible(countdown)
        ? Number(countdown.textContent.match(/^(\d+\.\d) s$/)?.[1])
        : null,
      left: visible(find('.remaining')) ? find('.remaining').textContent : '',
      canAbort: visible(find('.abort')) && find('.abort').matches(':enabled'),
    }
  }
  type Sample = ReturnType<typeof read>
  const frames: Sample[] = []
  const proof = { frames, armed: false, cancelled: false, error: '' }
  let executed = false
  let pilot = false
  let first: Sample | undefined
  let previous = ''
  const fail = (reason: string) => (proof.error ||= reason)
  const active = (s: Sample) =>
    s.guidance &&
    s.canAbort &&
    s.left === '24.00 m/s' &&
    (s.phase === 'Guidance · aligning' || s.phase === 'Guidance · waiting') &&
    s.seconds !== null &&
    s.seconds > 0 &&
    s.seconds <= 65

  function beforeExecute() {
    if (!guidance.hidden || objective.textContent === arm || objective.textContent === abort)
      fail('Unexpected guidance or notice before Execute')
  }
  window.addEventListener(
    'click',
    (event) => {
      if (
        !event.isTrusted ||
        !(event.target instanceof Element) ||
        !event.target.closest('dialog[open] button.execute')
      )
        return
      beforeExecute()
      frames.push(read('Execute'))
      executed = true
    },
    true,
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (!event.isTrusted || event.code !== 'KeyW' || event.repeat) return
      const sample = read('KeyW')
      frames.push(sample)
      if (!proof.armed || !active(sample) || pilot || objective.textContent === abort)
        fail('Pilot input outside active guidance')
      pilot = true
      previous = ''
    },
    true,
  )

  // Require the same visible notice across a rendering boundary. A DOM
  // write, even one seen in rAF and undone before paint, is insufficient.
  new MutationObserver(() => {
    previous = ''
  }).observe(mission, {
    attributes: true,
    childList: true,
    subtree: true,
    characterData: true,
  })
  function frame() {
    const s = read('frame')
    frames.push(s)
    if (!executed) beforeExecute()
    else if (!pilot) {
      if (s.text === abort) fail('Abort before pilot input')
      if (s.text === arm && !s.guidance) fail('Armed notice without guidance')
      if (s.guidance || first) {
        if (!active(s)) fail('Missing or firing guidance before pilot input')
        if (!first) {
          first = s
          // Steering uses the same tank after activation. Check the first
          // reading, then require all 24 m/s still outstanding up to KeyW.
          // Main's narrow HUD exposes fuel only in the Controls tray.
          const trayOnly = matchMedia('(max-width: 470px)').matches && !fuel.querySelector('.mass')
          if (
            s.fuel !== frames[0]!.fuel ||
            (s.fuel === null ? !trayOnly : s.fuel !== 'Fuel 18000 kg')
          )
            fail('Fuel changed on arm')
        }
        if (
          previous === arm &&
          s.text === arm &&
          s.seconds !== null &&
          first.seconds !== null &&
          s.seconds < first.seconds
        )
          proof.armed = true
      }
    } else if (s.text === abort && previous === abort && guidance.hidden) proof.cancelled = true
    previous = s.text
    if (!proof.error && !proof.cancelled) requestAnimationFrame(frame)
  }
  frame()
  return proof
}
