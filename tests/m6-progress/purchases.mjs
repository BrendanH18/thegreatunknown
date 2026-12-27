// Run against the integrated production build, with a fresh OUT directory.
import console from 'node:console'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { expect } from '@playwright/test'
import { latestFlightVersion } from '../../src/core/cloudProtocol.ts'
import { autosaved } from '../e2e/flightAutosave.ts'
import { flightStorage } from '../e2e/flightStorage.ts'
import { out, probe } from '../fixtures/preview.mjs'

const ready = { timeout: 60000 }
const cases = {
  engine: { mode: 'sol', data: 1, resources: 1, missing: '1 data' },
  shield: { mode: 'unknown', data: 3, resources: 0, missing: '1 resource' },
  scanner: { mode: 'unknown', data: 0, resources: 1 },
}

async function run(browser, item) {
  const { mode, data, resources, missing } = cases[item]
  const phone = item === 'shield'
  const slot = mode === 'sol' ? 'Exploration · Earth' : 'Exploration · The Great Unknown'
  const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, hasTouch: phone })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const tap = (target) => (phone ? target.tap() : target.click())
  const press = (name) => tap(button(name))
  const shot = (name) => page.screenshot({ path: join(out, item + '-' + name + '.png') })
  const journal = page.locator('.flight-journal')
  const funds = journal.locator('.funds')
  const drive = journal.locator('section').filter({ hasText: 'Jump drive' }).getByRole('button')
  const menu = page.locator('.flight-menu')
  const guide = menu.locator('.survey-guide')
  const dialog = journal.locator('dialog[open]')
  async function open(name = 'New & saved flights') {
    await press('Flights')
    await press(name)
  }
  async function back() {
    await press('Return to flight')
    await expect(page.locator('#space')).toBeFocused(ready)
  }
  async function review(name, detail) {
    await press('Review ' + name)
    await expect(dialog).toContainText(detail)
    const size = await dialog.evaluate((d) => ({
      x: d.scrollWidth - d.clientWidth,
      y: d.scrollHeight - d.clientHeight,
    }))
    expect(size).toEqual({ x: 0, y: 0 })
    if (mode === 'unknown') await expect(dialog).not.toContainText(/Moon|Earth/)
    console.log(item, await dialog.innerText())
    // Chromium's native tap feedback briefly overlays the new dialog.
    if (phone) await page.waitForTimeout(400)
    await shot(name.replaceAll(' ', '-'))
  }
  async function exportFlight() {
    await open()
    if (missing) {
      const need = item === 'engine' ? '1 more data' : '1 resource'
      await expect(guide.locator('[data-guide=unmet]')).toContainText('Drive needs ' + need)
      if (mode === 'sol') await expect(guide).toContainText('Check range to Moon')
      else {
        await expect(guide).toContainText('Review drive trade-in')
        await expect(guide).not.toContainText(/Moon|Earth/)
      }
    } else {
      await expect(guide.locator('[data-guide=title]')).toHaveText('Browse stars')
    }
    const { revision } = await autosaved(page, mode)
    const download = page.waitForEvent('download')
    await press('Export ' + slot)
    const file = join(out, item + '-' + revision + '.json')
    await (await download).saveAs(file)
    const { header, record } = JSON.parse(await readFile(file, 'utf8'))
    expect(header).toMatchObject({ mode, revision })
    expect(record.version).toBe(latestFlightVersion)
    expect(record.surface).toBeNull()
    expect(record.expedition).toEqual({ walker: null, samples: [] })
    const { snapshot, events } = record.voyage
    const { journal: j, ship } = snapshot
    expect(record.shieldKg).toBe(24)
    expect(ship.fuel).toBe(18000)
    const upgrades = {
      engine: 0,
      shield: 0,
      jump: item === 'scanner' ? 1 : 0,
      scanner: 0,
      [item]: 1,
    }
    expect(j).toMatchObject({ mode, data, resources, upgrades, sampled: [ship.frameId] })
    expect(j.discoveries).toHaveLength(1)
    expect(events.map((e) => e.kind)).toEqual(['primary', 'discovery'])
    if (item === 'engine') expect(ship.deltaV).toBeCloseTo(465 * 9.80665 * Math.log(4), 8)
    expect(snapshot.targetId).toBe(ship.frameId)
    return { journal: j, events, targetId: snapshot.targetId }
  }
  try {
    await page.goto('http://127.0.0.1:4176/play?mode=sol')
    const canvas = page.locator('#space')
    await expect(canvas).toHaveAttribute('data-backend', 'webgl2', ready)
    console.log(item, await page.locator('html').getAttribute('data-build'), viewport)
    if (await button('Skip lesson').isVisible()) await press('Skip lesson')
    if (mode === 'unknown') {
      await open()
      await press('New flight')
      await page.getByLabel('Seed', { exact: true }).fill('42')
      await tap(menu.locator('.launch[data-mode=unknown]'))
      await press('Start flight')
      await expect(menu).toBeHidden(ready)
    }
    const target = mode === 'sol' ? 'Earth' : 'World 1'
    await expect(button('Select target')).toHaveAccessibleDescription(target, ready)
    await shot('flight')
    await press(/^Scan/)
    await expect(button(/^Collect/)).toBeEnabled(ready)
    await open('Upgrades')
    await expect(funds).toHaveText('4 data · 0 resources')
    await expect(drive).toHaveText('Need 1 resource')
    await expect(drive).toBeDisabled()
    await back()
    await press(/^Collect/)
    await expect(button(/^Inspect/)).toBeEnabled()
    await open()
    await expect(guide.locator('[data-guide=title]')).toHaveText('Review Jump drive 1', ready)
    await press('Survey guide')
    await expect(guide).toContainText('2 data + 1 resource')
    await shot('guide')
    await back()
    await open('Upgrades')
    await expect(funds).toHaveText('4 data · 2 resources')
    await review('main engine', '465 s specific impulse')
    if (mode === 'sol') await expect(dialog).toContainText('Manual burns still work.')
    await expect(dialog).toContainText('Short of Jump drive 1 by 1 data')
    await press('Cancel')
    await expect(funds).toHaveText('4 data · 2 resources')
    if (item === 'shield') await review('heat shield', 'Short of Jump drive 1 by 1 resource')
    if (item === 'engine') await press('Review main engine')
    if (item === 'scanner') await review('scanner', '2000 km range · 2 s per scan')
    await press('Buy upgrade')
    if (item === 'shield') {
      await expect(drive).toHaveText('Review trade-in')
      await tap(drive)
      await expect(dialog).toContainText('Trade in your level 1 heat shield.')
      await expect(dialog).toContainText('Credit · 1 data · 2 resources')
      await shot('trade-in')
      await press('Cancel')
      await expect(funds).toHaveText('3 data · 0 resources')
    } else if (missing) {
      await expect(drive).toHaveText('Need ' + missing)
      await expect(drive).toBeDisabled()
    } else {
      await expect(funds).toHaveText('2 data · 2 resources')
      await review('jump drive', '500 kg per jump · 60 s cooldown')
      await press('Buy upgrade')
    }
    const balance = await funds.innerText()
    await shot('paid')
    await back()
    const saved = await exportFlight()
    await page.reload()
    await expect(canvas).toHaveAttribute('data-backend', 'webgl2', ready)
    await open()
    await press('Load ' + slot)
    await press('Load flight')
    await expect(menu).toBeHidden(ready)
    await expect(button(/^Inspect/)).toBeEnabled(ready)
    await open('Upgrades')
    await expect(funds).toHaveText(balance)
    await back()
    // Commit a new selection on the restored ship, then return to the
    // surveyed world. The next export must include the restored purchases.
    await press('Select target')
    await press('No target')
    await expect.poll(async () => (await flightStorage(page, mode))?.slot.target, ready).toBeNull()
    await press('Select target')
    await press(target)
    await expect(button('Select target')).toHaveAccessibleDescription(target)
    expect(await exportFlight()).toEqual(saved)
    expect(errors).toEqual([])
    console.log(item, 'restored', saved)
  } catch (error) {
    console.log(item, errors, await page.locator('body').innerText())
    await shot('failure')
    throw error
  } finally {
    await page.close()
  }
}

await probe(4176, async (browser) => {
  for (const item of env.ITEM ? [env.ITEM] : Object.keys(cases)) await run(browser, item)
})
