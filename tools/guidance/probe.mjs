/* global window, document */
import { chromium, webkit, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import { log } from 'node:console'

const out = 'artifacts/w8/guidance'
await mkdir(out, { recursive: true })
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', hmr: false } })
await server.listen()
async function run(browser, mobile, palette) {
  const id = [browser.browserType().name(), mobile ? 'touch' : 'wide', palette].join('-')
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 568 } : { width: 2560, height: 1080 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    log(e.stack)
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = async (name) => {
    if (mobile) await button(name).tap()
    else {
      await expect(button(name)).toBeEnabled()
      await button(name).press('Enter')
    }
  }
  const capture = async (name) => {
    await page.screenshot({ path: out + '/' + id + '-' + name + '.png' })
    const layout = await page.evaluate(() => {
      const clipped = [
        ...document.querySelectorAll('dialog,aside,.editor,section,.guidance'),
      ].filter((e) => e.scrollWidth > e.clientWidth + 1)
      const blocked = [...document.querySelectorAll('.tgu button,.tgu select')].filter((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.width && !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        )
      })
      const readings = [...document.querySelectorAll('.guidance div')].filter((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.width &&
          (r.top < document.querySelector('nav').getBoundingClientRect().bottom ||
            r.bottom > document.querySelector('section:not([hidden])')?.getBoundingClientRect().top)
        )
      })
      return [...clipped, ...blocked, ...readings].map((e) => e.className || e.textContent)
    })
    expect(layout).toEqual([])
  }
  const forecast = page.locator('.forecast')
  const publish = (fail = false) => page.evaluate((fail) => window.fixture.forecast(fail), fail)
  const advance = (phase, n = 0) =>
    page.evaluate(([p, n]) => window.fixture.advance(p, n), [phase, n])
  const velocity = page.locator('[name=prograde]')
  const execute = button('Execute next burn')
  const abort = button('Abort burn')
  const open = async () => {
    if (mobile) {
      await press('Open map')
      await page.getByRole('button', { name: /^Orbit/ }).tap()
    } else await page.keyboard.press('m')
    await expect(forecast).toContainText('Computing')
    await expect(execute).toBeDisabled()
  }
  const add = async (speed) => {
    await velocity.fill(String(speed))
    await press('Add burn')
    await expect(forecast).toContainText('Computing')
  }
  const start = async () => {
    await publish()
    await expect(execute).toBeEnabled()
    await expect(page.locator('.model')).toContainText('ideal impulses')
    await press('Execute next burn')
    await expect(abort).toBeVisible()
    await expect(page.locator('.phase')).toContainText('aligning')
  }
  const outcome = async (reason) => {
    await expect(abort).toBeHidden()
    await expect(page.locator('.objective')).toBeVisible()
    await expect(page.locator('.objective')).toContainText('Burn ' + reason)
    await expect(page.locator('.objective')).toContainText('m/s remaining')
  }
  try {
    await page.goto(server.resolvedUrls.local[0] + 'tools/guidance/')
    await page.waitForFunction(() => !!window.fixture)
    await page.evaluate((p) => (window.fixture.session.settings.palette = p), palette)
    await open()
    await capture('pending')
    await add(-600)
    await publish()
    await expect(forecast).toContainText('Surface contact')
    await press('+ New')
    await page.locator('[name=time]').fill('5000')
    await add(5)
    await publish()
    await expect(forecast).toContainText('1 of 2 burns covered')
    await expect(execute).toBeDisabled()
    await page.getByLabel('Planned burn').selectOption('0')
    await velocity.fill('80')
    await expect(button('Update burn')).toBeEnabled()
    await page.locator('.editor').evaluate((e) => (e.scrollTop = 0))
    await capture('partial')
    await press('Update burn')
    await expect(forecast).toContainText('Computing')
    await publish()
    await expect(forecast).toContainText('2 of 2 burns covered')
    await expect(execute).toBeEnabled()
    await velocity.fill('125')
    await expect(execute).toBeDisabled()
    await press('Update burn')
    await publish(true)
    await expect(forecast).toContainText('Invalid impulse basis')
    await expect(forecast).toBeInViewport()
    await capture('error')
    await expect(execute).toBeDisabled()
    await press('Clear all burns')
    await expect(page.locator('.apply')).toHaveText('Add burn')
    await add(80)
    await start()
    await capture('align')
    await advance('waiting')
    await expect(page.locator('.phase')).toContainText('waiting')
    await expect(page.locator('.pointing')).toHaveText('0.00°')
    await expect(page.locator('.remaining')).toHaveText('80.00 m/s')
    await expect(page.locator('.duration')).toHaveText('7.9 s')
    await expect(page.locator('.ignition')).toHaveText(/^[1-9].* s$/)
    await advance('burning', 120)
    await expect(page.locator('.remaining')).toHaveText(/^59\./)
    await expect(page.locator('.guidance [role=status]')).toHaveText('Guidance · burning')
    await capture('burn')
    if (!mobile) {
      await page.keyboard.press('Tab')
      await expect(abort).toBeFocused()
      await page.keyboard.press('Enter')
    } else {
      await press('Pause')
      await expect(page.locator('.phase')).toContainText('Paused')
      await press('Controls')
      await expect(page.locator('.detail')).toContainText('throttle')
      await capture('controls')
      await page.setViewportSize({ width: 568, height: 320 })
      await capture('landscape')
      await press('Abort burn')
      await outcome('aborted')
      await capture('landscape-abort')
      await page.setViewportSize({ width: 320, height: 568 })
      await capture('controls-abort')
      await press('Controls')
    }
    await outcome('aborted')
    await capture('abort')
    for (const reason of ['interrupted', 'fuel', 'complete']) {
      await open()
      await add(80)
      await start()
      if (reason === 'interrupted') {
        await press('Controls')
        await press('Pitch ↑' + (mobile ? '' : ' W'))
        await outcome(reason)
        await press('Controls')
        if (!mobile) await page.keyboard.press('Escape')
      } else {
        if (reason === 'fuel')
          await page.evaluate(() => (window.fixture.session.flight.ship.fuel = 0))
        await advance('complete')
      }
      await outcome(reason)
    }
    await capture('complete')
    const { actions, timings } = await page.evaluate(() => {
      const { actions, timings } = window.fixture
      return { actions, timings }
    })
    expect(actions.filter((a) => a.type === 'abortBurn')).toHaveLength(1)
    expect(actions.filter((a) => a.type === 'execute')).toHaveLength(4)
    expect(errors).toEqual([])
    timings.sort((a, b) => a - b)
    log(
      id,
      'active HUD sample ms',
      JSON.stringify({
        count: timings.length,
        median: timings[Math.floor(timings.length / 2)],
        max: timings.at(-1),
      }),
    )
  } catch (e) {
    await page.screenshot({ path: out + '/' + id + '-failure.png' })
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    try {
      for (const mobile of [true, false])
        for (const palette of ['standard', 'colorblind']) await run(browser, mobile, palette)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
