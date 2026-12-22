// Run against the built game. The browser starts with an empty, temporary profile.
import console from 'node:console'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

const out = env.OUT
if (!out) throw Error('Set OUT to a fresh evidence folder')
await mkdir(out)
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4175, strictPort: true, headers: previewHeaders },
})
try {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-webgpu'],
  })
  const page = await browser.newPage({
    viewport: { width: 1024, height: 640 },
    deviceScaleFactor: 0.75,
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = (name) => button(name).click()
  const shot = (label) => page.screenshot({ path: join(out, label + '.png') })
  const atlas = page.locator('.tgu-atlas')
  const mass = page.locator('.tgu .mass')
  const timeout = { timeout: 60000 }
  const address = 'gen/1/11,0,1/1'
  async function menu() {
    await press('Flights')
    await press('New & saved flights')
  }
  async function select(id) {
    await press('Browse stars')
    await page.getByLabel('Exact star ID').fill(id)
    await press('Look up')
    await expect(atlas.locator('.identity small')).toContainText(id, timeout)
  }
  try {
    await page.goto('http://127.0.0.1:4175/')
    const canvas = page.locator('#space')
    await expect(canvas).toHaveAttribute('data-backend', 'webgl2', timeout)
    await menu()
    await press('New flight')
    await page.getByLabel('Seed', { exact: true }).fill('0')
    await page.locator('.launch[data-mode=sandbox]').click()
    await press('Start flight')
    await expect(page.locator('.flight-menu')).toHaveCount(0, timeout)
    await expect(canvas).toBeFocused()
    const origin = await canvas.elementHandle()
    await page.keyboard.press('g')
    await select(address)
    await press('Review jump')
    await expect(atlas.locator('dialog p').filter({ hasText: address })).toContainText('166.67')
    await shot('review')
    await press('Confirm jump')
    // Escape after admission, while the replacement is still hidden.
    const pending = page.locator('body > canvas[inert]')
    await pending.waitFor({ state: 'attached' })
    await page.keyboard.press('Escape')
    await expect(pending).toHaveCount(0, timeout)
    await expect(atlas).toHaveCount(0)
    expect(await origin.evaluate((el) => el.isConnected && el.id === 'space')).toBe(true)
    await expect(mass).toHaveText('18000 kg')
    await shot('retained')
    await page.keyboard.press('g')
    await select(address)
    await press('Review jump')
    const name = await atlas.locator('.identity strong').innerText()
    await press('Confirm jump')
    // Read the transient notice before pausing. It expires even on pause.
    const arrival = 'Arrived at ' + name + ' · assisted orbit · drive cooldown 20 s'
    await expect(page.locator('.objective:visible')).toHaveText(arrival, timeout)
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await expect(atlas).toHaveCount(0)
    await expect(mass).toHaveText('17833 kg')
    expect(await origin.evaluate((el) => el.isConnected)).toBe(false)
    await shot('arrived')
    await menu()
    await press('Save flight')
    await expect(page.locator('.flight-menu .notice')).toContainText(
      'Flight saved on this device',
      timeout,
    )
    const download = page.waitForEvent('download')
    await press('Export Sandbox')
    const file = join(out, 'sandbox.json')
    await (await download).saveAs(file)
    const { snapshot, events } = JSON.parse(await readFile(file, 'utf8')).record.voyage
    expect(snapshot.system.id).toBe(address)
    expect(snapshot.ship.frameId).toBe(address + '/disk/p0')
    expect(snapshot.ship.fuel).toBe(18000 - 500 / 3)
    expect(snapshot.journal.cooldown).toBeGreaterThan(0)
    expect(snapshot.journal.cooldown).toBeLessThanOrEqual(20)
    expect(snapshot.targetId).toBeNull()
    expect(snapshot.nodes).toEqual([])
    const arrivals = events.filter((e) => e.kind === 'arrival')
    expect(arrivals.map((e) => e.systemId)).toEqual([address])
    console.log(arrivals, snapshot.ship.fuel, snapshot.journal.cooldown)
    await page.reload()
    await expect(canvas).toHaveAttribute('data-backend', 'webgl2', timeout)
    await menu()
    await press('Load Sandbox')
    const beforeLoad = await canvas.elementHandle()
    await press('Load flight')
    await page.waitForFunction((el) => !el.isConnected, beforeLoad, { ...timeout, polling: 20 })
    await page.keyboard.press('g')
    await expect(page.locator('.flight-menu')).toHaveCount(0, timeout)
    await expect(mass).toHaveText('17833 kg')
    await select('hyg/16496')
    await expect(atlas.locator('article [role=status]')).toContainText('Drive cooling')
    await expect(button('Review jump')).toBeDisabled()
    await shot('cooling')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('portrait')
    await press('Return to flight')
    await expect(canvas).toBeFocused()
    expect(errors).toEqual([])
  } catch (error) {
    console.log(errors, await page.locator('body').innerText())
    await shot('failure')
    throw error
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
