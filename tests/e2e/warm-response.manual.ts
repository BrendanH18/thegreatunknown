import { expect, test } from '@playwright/test'

// Keep the normal audio and renderer. Request a real planner as soon as
// the root accepts input. Two animation frames give it a paint opportunity.
// This includes browser automation latency and cannot measure scanout.
test('responds to the first trusted command in cold ordinary flight', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.isTrusted && event.code === 'KeyM') performance.mark('first-planner-key')
      },
      { capture: true, once: true },
    )
    const observer = new MutationObserver(() => {
      if (!document.querySelector('dialog input[name="prograde"]')) return
      observer.disconnect()
      performance.mark('first-planner-input')
      requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('planner-paint')))
    })
    observer.observe(document, { childList: true, subtree: true })
  })
  await page.goto('/play?mode=sol', { waitUntil: 'commit' })
  await page.waitForFunction(() => document.body?.dataset.flight === 'active', null, {
    polling: 10,
    timeout: 30000,
  })
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await expect(chart).toBeVisible({ timeout: 15000 })
  await page.waitForFunction(() => performance.getEntriesByName('planner-paint').length === 1)
  const metrics = await page.evaluate(() => {
    const mark = (name: string) => Math.round(performance.getEntriesByName(name)[0]!.startTime)
    return {
      sha: document.documentElement.dataset.build,
      backend: document.querySelector<HTMLElement>('#space')!.dataset.backend,
      ready: mark('flight-ready'),
      key: mark('first-planner-key'),
      editor: mark('first-planner-input'),
      afterFrames: mark('planner-paint'),
    }
  })
  console.log(JSON.stringify({ project: info.project.name, ...metrics }))
  expect(metrics.backend).toBe(info.project.name === 'gpu' ? 'webgpu' : 'webgl2')
  expect(metrics.key).toBeGreaterThanOrEqual(metrics.ready)
  expect(metrics.editor).toBeGreaterThanOrEqual(metrics.key)
  expect(metrics.afterFrames).toBeGreaterThanOrEqual(metrics.editor)
  await page.screenshot({ path: info.outputPath('first-command.png') })
  await page.keyboard.press('Escape')
  await expect(chart).toBeHidden()
  await expect(page.locator('.thrust')).toHaveText('0%')
  await expect(page.locator('.fuel')).toContainText('18000')
  expect(errors).toEqual([])
})
