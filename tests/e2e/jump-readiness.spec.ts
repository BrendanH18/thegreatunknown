import { expect, test, type Page } from '@playwright/test'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })

async function capture(page: Page, name: string) {
  if (process.env.TGU_ATLAS_PROOF)
    await page.screenshot({
      path: 'artifacts/ops/atlas-route/' + test.info().project.name + '-' + name + '.png',
    })
}

async function start(page: Page) {
  test.setTimeout(180_000)
  page.on('pageerror', (error) => {
    throw error
  })
  await open(page)
  await expect(page.locator('#space')).toBeFocused()
}

async function earnDrive(page: Page) {
  await button(page, /^Scan/).click()
  await expect(button(page, /^Collect/)).toBeEnabled(ready)
  await button(page, /^Collect/).click()
  await button(page, 'Flights').click()
  await button(page, 'Upgrades').click()
  await button(page, 'Review jump drive').click()
  await button(page, 'Buy upgrade').click()
  await expect(page.locator('.funds')).toHaveText('2 data · 1 resource')
  await button(page, 'Return to flight').click()
  await expect(page.locator('#space')).toBeFocused()
}

test('a paid jump survives a reload before the arrival finishes saving', async ({ page }) => {
  await start(page)
  await interruptedJump(page)
})

test('a paid jump survives repeated slow archive opens', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('slow-opens')) return
    const open = IDBFactory.prototype.open
    let delayed = 0
    IDBFactory.prototype.open = function (name, version) {
      const request = open.call(this, name, version)
      // Leave the independent, unversioned reads at reveal untouched.
      // The archive also gets an error event when probing an absent store.
      if (name === 'thegreatunknown-archive' && version === 1) {
        for (const type of ['success', 'error'] as const)
          request.addEventListener(type, (event) => {
            event.stopImmediatePropagation()
            setTimeout(() => {
              sessionStorage.setItem('slow-opens', String(++delayed))
              const handler = type === 'success' ? request.onsuccess : request.onerror
              handler?.call(request, event)
            }, 3500)
          })
      }
      return request
    }
  })
  await start(page)
  await interruptedJump(page)
  expect(await page.evaluate(() => Number(sessionStorage.getItem('slow-opens')))).toBeGreaterThan(2)
})

test('a paid jump survives a failed launch check and recovery database open', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('failed-check')) return
    const factory = indexedDB
    const open = factory.open
    factory.open = function (name, version) {
      if (name !== 'thegreatunknown-archive') return open.call(this, name, version)
      // Only the initial recovery probe fails. Later reads work again.
      factory.open = open
      sessionStorage.setItem('failed-check', 'true')
      throw new DOMException('Slow archive', 'TimeoutError')
    }
    // In an empty browser the warm open is the first to create the store.
    // Fail that open too, then let the ordinary departure saves succeed.
    const proto = IDBDatabase.prototype
    const create = proto.createObjectStore
    proto.createObjectStore = function (name, options) {
      if (this.name !== 'thegreatunknown-archive') return create.call(this, name, options)
      proto.createObjectStore = create
      sessionStorage.setItem('failed-open', 'true')
      throw new DOMException('Recovery open failed', 'UnknownError')
    }
  })
  await start(page)
  await interruptedJump(page)
  expect(
    await page.evaluate(() =>
      ['failed-check', 'failed-open'].map((key) => sessionStorage.getItem(key)),
    ),
  ).toEqual(['true', 'true'])
})

async function interruptedJump(page: Page) {
  const read = () => flightStorage(page, 'sol')
  await earnDrive(page)
  await page.keyboard.press('g')
  await page.locator('.results button[data-id="hyg/16496"]').click(ready)
  await button(page, 'Review jump').click()
  await expect
    .poll(async () => (await read())?.slot, ready)
    .toMatchObject({
      system: 'sun',
      surveys: 1,
      fuel: 18000,
    })

  // At the first observable reveal another tab can queue a writer and
  // block later transactions until navigation discards them. Queue a read
  // at that exact boundary. Only hold verification after the canvas swaps.
  const reveal = await page.evaluateHandle(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('thegreatunknown-archive')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const departure = document.querySelector('#space')!
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    crypto.subtle.digest = (algorithm, data) =>
      departure.isConnected ? digest(algorithm, data) : new Promise<ArrayBuffer>(() => {})
    const copy = new Promise<IDBValidKey | undefined>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (departure.isConnected) return
        observer.disconnect()
        const get = db.transaction('slots').objectStore('slots').getKey(['autosave', 1])
        get.onsuccess = () => resolve(get.result)
        get.onerror = () => reject(get.error)
        db.close()
      })
      observer.observe(document.body, { attributes: true, childList: true, subtree: true })
    })
    return { copy }
  })
  await button(page, 'Confirm jump').click()
  await expect(page.locator('.tgu:visible .mass')).toHaveText('17500 kg', ready)
  expect(await reveal.evaluate(({ copy }) => copy)).toEqual(['autosave', 1])
  const arrival = { system: 'hyg/16496', surveys: 1, fuel: 17500 }
  const interrupted = await read()
  expect(interrupted?.slot.system).toBe('sun')
  expect(interrupted?.auto).toMatchObject(arrival)

  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect(page.locator('.mass')).toHaveText('17500 kg')
  await expect.poll(read, ready).toMatchObject({ slot: arrival, auto: null })
}

test('an Unknown pilot can budget multiple burns and review a paused, warped jump to Sol', async ({
  page,
}) => {
  await start(page)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('42')
  await button(page, /^The Great Unknown/).click()
  await button(page, 'Start flight').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await earnDrive(page)

  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const speed = chart.locator('input[name=prograde]')
  const warning = chart.locator('.jumpReserve')
  await speed.fill('1000')
  await button(page, 'Add burn').click()
  await button(page, '+ New').click()
  await speed.fill('4900')
  await expect(warning).toContainText(/500 kg.*jump.*Free refuelling at Sol stations/)
  await expect(button(page, 'Add burn')).toBeEnabled()
  await capture(page, 'unknown-burn')
  await speed.fill('100')
  await expect(warning).toBeEmpty()
  await speed.fill('4900')
  await button(page, 'Add burn').click()
  await expect(button(page, 'Execute next burn')).toHaveAccessibleDescription(/Low fuel/)
  await button(page, 'Clear all burns').click()
  await expect(warning).toBeEmpty()
  await button(page, 'Return to flight').click()
  const factor = page.locator('.factor')
  await expect(chart).toHaveCount(0)
  await page.keyboard.press('BracketRight')
  await expect(factor).toHaveText('2×')
  await page.keyboard.press('Escape')
  await expect(factor).toHaveText('Paused')
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
  const state = atlas.locator('article [role=status]')
  const selectSol = async () => {
    await page.keyboard.press('g')
    await expect(button(page, 'Sol')).toBeEnabled(ready)
    await button(page, 'Sol').click()
    await expect(atlas.locator('article .fuel')).toContainText('Cost 500 kg · Aboard 18000 kg')
  }
  await selectSol()
  await expect(state).toContainText('Review resumes flight at 1×')
  await capture(page, 'paused')
  await button(page, 'Review jump').click()
  await button(page, 'Cancel').click()
  await expect(atlas.locator('.identity strong')).toHaveText('Sol')
  await button(page, 'Return to flight').click()
  await expect(factor).toHaveText('1×')
  await expect(page.locator('.mass')).toHaveText('18000 kg')

  await page.keyboard.press('BracketRight')
  await expect(factor).toHaveText('2×')
  await selectSol()
  await expect(state).toContainText('Review sets time warp to 1×')
  await button(page, 'Review jump').click()
  await expect(page.getByRole('dialog', { name: 'Jump to Sol?' })).toContainText('Cost 500 kg')
  await button(page, 'Confirm jump').click()
  await expect(atlas).toHaveCount(0, ready)
  await expect(page.locator('.mass')).toHaveText('17500 kg', ready)
  await expect(factor).toHaveText('1×')
  await capture(page, 'arrival')
})

test('manual thrust that puts a burn over budget blocks review without resuming flight', async ({
  page,
}) => {
  await start(page)
  await earnDrive(page)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('input[name=prograde]').fill('6092')
  await button(page, 'Add burn').click()
  await expect(button(page, 'Clear all burns')).toBeVisible()
  await button(page, 'Return to flight').click()
  await expect(chart).toHaveCount(0)

  await page.keyboard.down('Space')
  const kg = async () => parseFloat(await page.locator('.mass').innerText())
  await expect.poll(kg, { timeout: 15_000 }).toBeLessThan(17_850)
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.keyboard.press('g')
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
  await atlas.locator('.results button[data-id="hyg/16496"]').click(ready)
  await expect(atlas.locator('article [role=status]')).toContainText(/Plan exceeds.*Orbit/)
  await expect(button(page, 'Review jump')).toBeDisabled()
  await capture(page, 'over-budget')
  await button(page, 'Return to flight').click()
  await expect(atlas).toHaveCount(0)
  await expect(page.locator('.factor')).toHaveText('Paused')
})

test('Fly to keeps two jump fares for Mars and clears the estimate on a refused route', async ({
  page,
}) => {
  await start(page)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('input[name=prograde]').fill('6000')
  await expect(chart.locator('.jumpReserve')).toBeEmpty()
  await button(page, 'Return to flight').click()
  await earnDrive(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press('y')
  const pilot = page.getByRole('dialog', { name: 'Autopilot' })
  const choose = (name: string) => pilot.getByRole('radio', { name, exact: true }).click()
  const warning = pilot.locator('.jumpReserve')
  const fuel = pilot.locator('#route-fuel')
  await choose('Mars')
  await expect(pilot.locator('.quote')).toHaveAttribute('data-state', 'ready', ready)
  await expect(warning).toBeEmpty()
  await expect(fuel).toContainText('1,100 kg')
  await expect(fuel).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Engage')).toHaveAccessibleDescription(/fuel after margins.*1,100 kg/)
  await expect(button(page, 'Engage')).toBeEnabled()
  await expect(button(page, 'Engage')).toBeInViewport({ ratio: 1 })
  await capture(page, 'phone-route')
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(pilot.locator('.verdict')).toBeInViewport({ ratio: 1 })
  await expect(fuel).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Engage')).toBeInViewport({ ratio: 1 })
  await capture(page, 'small-route')
  await choose('Jupiter')
  await expect(pilot.locator('.quote')).toHaveAttribute('data-state', 'refused', ready)
  await expect(fuel).toBeHidden()
  await expect(warning).toBeEmpty()
  await expect(button(page, 'Engage')).toBeDisabled()
  await choose('Moon')
  await expect(button(page, 'Engage')).toBeEnabled(ready)
  await expect(warning).toBeEmpty()
})
