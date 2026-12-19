// Both builds can finish a search inside the input handler. Capture
// before that handler, then record the first enabled control at the
// mutation checkpoint. Polling sees the recorded time, never the clock.
export async function clickUntil(page, control, destination, touch = false) {
  await control.evaluate((node, destination) => {
    const w = globalThis
    const button = w.document.querySelector(destination)
    if (!button) throw Error('Missing action control')
    w.controlReadyMs = null
    node.addEventListener(
      'click',
      (event) => {
        if (!event.isTrusted) throw Error('Untrusted click')
        const start = w.performance.now()
        const observer = new w.MutationObserver(() => {
          if (!button.matches(':enabled') || !button.isConnected) return
          w.controlReadyMs = w.performance.now() - start
          observer.disconnect()
        })
        observer.observe(button, { attributes: true, attributeFilter: ['disabled'] })
      },
      { once: true, capture: true },
    )
  }, destination)
  if (touch) await control.tap()
  else await control.click()
  const result = await page.waitForFunction(() => globalThis.controlReadyMs !== null)
  await result.dispose()
  return page.evaluate(() => globalThis.controlReadyMs)
}
