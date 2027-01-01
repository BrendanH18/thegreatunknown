import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

// A reader ahead of the exit write can keep WebKit from committing that
// write before teardown. Use an independent connection and real requests.
function readDuringReload() {
  let archive: IDBOpenDBRequest
  window.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      const action = event.target.closest('.scan')?.querySelector('span')?.textContent
      if (action === 'Scan') {
        archive = indexedDB.open('thegreatunknown-archive')
        archive.onupgradeneeded = () => archive.transaction!.abort()
      }
      if (action !== 'Collect') return
      // The click and reload both finish synchronously before this reader
      // starts. Bound the requests in case navigation is cancelled.
      queueMicrotask(() => {
        const tx = archive.result.transaction('slots')
        const store = tx.objectStore('slots')
        let remaining = 500
        function read() {
          if (remaining-- > 0) store.getKey('sol').onsuccess = read
        }
        read()
        sessionStorage.setItem('countdown-reader', 'pending')
        tx.oncomplete = () => sessionStorage.setItem('countdown-reader', 'finished')
      })
    },
    true,
  )
}

// Collect can appear while the burn plan is still saving. Every save
// posts the same null message. Subscribe only once this single writer
// queues the Earth survey, before it can notify us or retire its copy.
function collectOnSurveyReceipt(changeWarp: boolean) {
  const channel = 'thegreatunknown.flight.sol'
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (value, key) {
    const request = put.call(this, value, key)
    if (this.name !== 'slots' || key !== 'sol') return request
    const { record } = JSON.parse(new TextDecoder().decode(value.bytes)) as { record: FlightRecord }
    if (!record.voyage.snapshot.journal.discoveries.length) return request
    IDBObjectStore.prototype.put = put
    if (changeWarp) {
      // Change the live flight after capture but before IndexedDB can
      // confirm it. Return to 1× without advancing the countdown.
      queueMicrotask(() => {
        for (const code of ['BracketRight', 'BracketLeft']) {
          const event = new KeyboardEvent('keydown', { code, cancelable: true })
          window.dispatchEvent(event)
          window.dispatchEvent(new KeyboardEvent('keyup', { code }))
          if (!event.defaultPrevented) return
        }
        sessionStorage.setItem('changed-warp', 'yes')
      })
    }

    // Exercise an unrelated notification before the survey commits.
    const earlier = new BroadcastChannel(channel)
    earlier.postMessage(null)
    earlier.close()
    const saved = new BroadcastChannel(channel)
    saved.onmessage = () => {
      const control = document.querySelector<HTMLButtonElement>('.scan')
      if (control?.querySelector('span')?.textContent !== 'Collect' || control.disabled) return
      saved.close()
      // Keep both actions in the receipt task, with no intervening read.
      control.click()
      location.reload()
    }
    return request
  }
  window.lunarClock.schedule(5 * 60, '.scan span', 'Collect')
}

for (const { delay, busy, receipt, changeWarp } of [
  { delay: 60 },
  { delay: 2700 },
  { delay: 2700, busy: true },
  { delay: 2700, busy: true, receipt: true },
  { delay: 2700, busy: true, receipt: true, changeWarp: true },
]) {
  const interrupted = delay === 2700
  const reload = interrupted ? 'immediate' : 'ordinary'
  const when = receipt
    ? ' on the survey save receipt' + (changeWarp ? ' after a warp change' : '')
    : busy
      ? ' with a busy archive'
      : ''
  test(`a ${delay} s countdown saves a survey and dust through ${reload} reload${when}`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const ready = { timeout: 60_000 }
    const button = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' })
    const guidance = page.getByRole('group', { name: 'Burn guidance' })
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const time = chart.locator('[name=time]')
    const speed = chart.locator('[name=prograde]')
    const storage = () => flightStorage(page, 'sol')
    await page.addInitScript(installClock)
    if (busy) await page.addInitScript(readDuringReload)
    await open(page)
    await expect(page.locator('#space')).toBeFocused(ready)
    await page.keyboard.press('m')
    await time.fill(String(delay))
    await speed.fill('10')
    await button('Add burn').click()
    await button(/execute next burn/i).click()
    await expect(guidance).toBeVisible()
    await expect(page.locator('.saveWait')).toBeHidden()
    // Keep the exact same 1× collection window even on a distant armed coast.
    if (interrupted) {
      for (let i = 0; i < 7; i++) await page.keyboard.press('[')
      await expect(page.locator('.factor')).toHaveText('1×')
    }
    if (receipt) await expect.poll(async () => (await storage())?.slot.surveys, ready).toBe(0)
    await button(/^Scan/).click()
    const elapsed = receipt ? 4 : interrupted ? 5 : 20
    if (receipt) {
      await Promise.all([
        page.waitForEvent('framenavigated', ready),
        page.evaluate(collectOnSurveyReceipt, !!changeWarp),
      ])
    } else {
      await advance(page, elapsed * 60)
      await expect(guidance).toContainText(interrupted ? /aligning|waiting/ : 'waiting')
      await expect(page.locator('.saveWait')).toBeHidden()
      await expect.poll(async () => (await storage())?.slot.surveys, ready).toBe(1)
      const collect = button(/^Collect/)
      await expect(collect).toBeEnabled()
      if (interrupted) {
        // No frame or opportunity to finish an ordinary write after collecting.
        await Promise.all([
          page.waitForEvent('framenavigated'),
          collect.evaluate((control: HTMLElement) => {
            control.click()
            location.reload()
          }),
        ])
      } else {
        await collect.click()
        await button('Flights').click()
        await button('New & saved flights').click()
        const menu = page.locator('dialog.flight-menu')
        await expect(menu).toContainText('Autosaved on this device', ready)
        await expect(menu).toContainText('Burn plan loads disarmed', ready)
        await page.reload()
      }
    }
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(guidance).toBeHidden()
    await expect(button('Select target')).toHaveAccessibleDescription('Earth')
    if (changeWarp) {
      expect(await page.evaluate(() => sessionStorage.getItem('changed-warp'))).toBe('yes')
    }
    if (busy) {
      expect(await page.evaluate(() => sessionStorage.getItem('countdown-reader'))).toBe('pending')
    }
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
    if (busy) {
      await expect
        .poll(storage, ready)
        .toMatchObject({ slot: { surveys: 1, samples: 1 }, auto: null })
    }
    await button('Flights').click()
    await button('Upgrades').click()
    await expect(page.locator('.funds')).toHaveText('4 data · 2 resources')
    await button('Return to flight').click()
    await expect(page.locator('#space')).toBeFocused(ready)
    await page.keyboard.press('m')
    await expect(time).toHaveValue(String(delay - elapsed))
    await expect(speed).toHaveValue('10')
    await expect(button(/execute next burn/i)).toBeEnabled(ready)
  })
}

test('manual ignition warns before Scan and keeps the warning through collection', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const ready = { timeout: 60_000 }
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const wait = page.locator('.saveWait')
  const scan = page.locator('.scan')
  const surveys = async () => (await flightStorage(page, 'sol'))?.slot.surveys
  await page.addInitScript(installClock)
  await open(page)
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('[name=time]').fill('40')
  await chart.locator('[name=prograde]').fill('300')
  await button('Add burn').click()
  await button(/execute next burn/i).click()
  await page.setViewportSize({ width: 320, height: 480 })
  await expect.poll(surveys, ready).toBe(0)
  await expect(wait).toBeHidden()
  await advance(page, 40 * 60, '.guidance .ignition', 'Firing')
  await expect(wait).toBeInViewport({ ratio: 1 })
  await expect(wait).toHaveText('Saves after this burn')
  await expect(wait).toHaveCSS('color', 'rgb(211, 229, 243)')
  await expect(scan).toHaveAccessibleDescription(/Saves after this burn.*Reloading/)
  await button(/^Scan/).click()
  await advance(page, 5 * 60)
  await expect(page.locator('.mission.feedback:visible')).toContainText(/Unsaved.*\+4 data/)
  await expect(wait).toBeVisible()
  await button(/^Collect/).click()
  await expect(page.locator('.mission.feedback:visible')).toContainText(/Unsaved.*\+2 resources/)
  await expect(wait).toHaveCSS('color', 'rgb(255, 202, 131)')
  await expect(scan).toHaveAccessibleDescription(/Reload loses rewards.*Saves after this burn/)
  await expect(button('Abort burn')).toBeInViewport({ ratio: 1 })
  expect(await surveys()).toBe(0)
  // Hold the first real verification after ignition. A safe ship alone
  // cannot confirm that either reward is in the archive.
  const verification = await page.evaluateHandle(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    let finish!: () => void
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const held = { started: false, finish }
    crypto.subtle.digest = async (algorithm, input) => {
      held.started = true
      await gate
      return digest(algorithm, input)
    }
    return held
  })
  await advance(page, 60 * 60, '.guidance[hidden]')
  await expect.poll(() => verification.evaluate((held) => held.started), ready).toBe(true)
  await expect(wait).toContainText('Rewards unsaved')
  await expect(scan).toHaveAccessibleDescription(/Wait to reload/)
  expect(await surveys()).toBe(0)
  await page.screenshot({ path: test.info().outputPath('pending.png') })
  await verification.evaluate((held) => held.finish())
  await expect(wait).toBeHidden()
  expect(await surveys()).toBe(1)
  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect(scan).toHaveAccessibleName(/^Inspect/)
})
