import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import type { FlightRecord, SlotHeader } from '../../src/core/contracts'
import { targets, type Key } from '../../src/observatory/contracts'
import { autosaved, loadableSlot } from '../e2e/flightAutosave'
import { pan, sample } from './optics'
import { evidence } from './receipt'

const ready = { timeout: 60000 }
const captions: Record<Key, RegExp> = {
  hole: /Doppler beaming.*enhanced colour/i,
  nebula: /modelled filaments.*Hα and Hβ in enhanced colour/i,
  pulsar: /arrival refused/i,
  ocean: /ice|melt/i,
  ring: /Roche/i,
  rogue: /altimet/i,
  jupiter: /Earth diameters.*rotation/i,
  sun: /filtered light.*\d+ K/i,
}

const alternate: Partial<Record<Key, [string, RegExp]>> = {
  nebula: ['Dust map', /extinction/i],
  pulsar: ['Highlight field lines', /dipole.*arrival refused/i],
  rogue: ['Visible light', /no sunlight/i],
  jupiter: ['Track storm', /Red Spot/i],
  sun: ['Corona', /masked/i],
}

test('cancel an acquisition, tour eight remote models and fly the original ship', async ({
  page,
  browser,
}, info) => {
  const { record, capture, opticalRequests, settle, save, errors } = evidence(page, info)
  const touch = !!info.project.use.hasTouch
  const backend = touch ? 'webgl2' : 'webgpu'
  const press = (target: Locator) => (touch ? target.tap() : target.click())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = (name: string) => press(button(name))
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const canvas = deck.locator('canvas')
  const flight = page.locator('#space')
  const sound = page.locator('.flight-sound')
  const factor = page.locator('.factor')
  const fuel = page.locator('.mass')

  async function flights(section: string) {
    await choose('Flights')
    await choose(section)
  }

  async function returned(paused: boolean) {
    await expect(deck).toHaveCount(0)
    await expect(flight).toBeFocused()
    await expect(fuel).toHaveText('18000 kg')
    await expect(factor).toHaveText(paused ? 'Paused' : '1×')
    await expect(button('Select target')).toHaveAccessibleDescription('Earth')
  }

  async function checkpoint(stage: 'before' | 'after') {
    await flights('New & saved flights')
    const { revision, version } = await (stage === 'before' ? autosaved : loadableSlot)(page, 'sol')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      choose('Export Exploration · Earth'),
    ])
    const path = info.outputPath('sol-' + stage + '.json')
    await download.saveAs(path)
    const { header, record: saved }: { header: SlotHeader; record: FlightRecord } = JSON.parse(
      await readFile(path, 'utf8'),
    )
    const { snapshot } = saved.voyage
    expect(saved.version).toBe(version)
    expect(header).toEqual({ mode: 'sol', seed: 1, revision, time: snapshot.time })
    expect(snapshot.targetId).toBe('earth')
    expect(snapshot.ship.fuel).toBe(18000)
    record('export', { header, kg: snapshot.ship.fuel })
    await choose('Return to flight')
    await returned(true)
    return { header, saved }
  }

  async function interrupt() {
    // Only defer the real transfer. Closing must work without a response.
    let release!: () => void
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(
      '**/v1.r32f',
      async (route) => {
        await hold
        await route.continue()
      },
      { times: 1 },
    )
    try {
      await choose('Flights')
      await expect(button('Observatory')).toBeVisible()
      expect(opticalRequests()).toEqual([])
      record('before opening', { opticalRequests: 0 })
      const [table] = await Promise.all([
        page.waitForRequest('**/v1.r32f', ready),
        choose('Observatory'),
      ])
      await expect(deck).toHaveAttribute('data-phase', 'loading')
      await page.screenshot({ path: info.outputPath('acquiring.png') })
      if (touch) await choose('Close observatory')
      else await page.keyboard.press('Escape')
      await returned(false)
      release()
      await expect.poll(() => table.failure()?.errorText).toMatch(/ABORTED/)
      record('cancelled', table.failure())
    } finally {
      release()
      await page.unrouteAll({ behavior: 'wait' })
    }
  }

  async function download(name: string, source: Locator, control: Locator) {
    await expect(control).toBeVisible(ready)
    await expect(control).toBeEnabled(ready)
    const [file] = await Promise.all([page.waitForEvent('download'), press(control)])
    const path = info.outputPath(name + '.png')
    await file.saveAs(path)
    const png = await readFile(path)
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    const photo = await sample(page, png)
    expect(photo).toMatchObject(
      await source.evaluate((c: HTMLCanvasElement) => ({
        width: c.width,
        height: c.height,
      })),
    )
    record(name, { ...photo, bytes: png.length })
  }

  async function photograph() {
    await flights('Photograph')
    await choose('Capture')
    await download('photograph', flight, button('Download PNG'))
    await choose('Close')
    await returned(false)
  }

  async function aim(centre: string) {
    await choose('Capture PNG')
    await download('hole-clean', canvas, deck.getByRole('link', { name: 'Download PNG' }))
    await choose('Dismiss capture')
    await pan(page, touch)
    const moved = await capture('pan')
    expect(moved).not.toBe(centre)
    if (touch) await choose('Zoom in')
    else await page.keyboard.press('=')
    await expect(deck.locator('.zoom')).toHaveText('1.41×')
    if (touch) await choose('Reset view')
    else await page.keyboard.press('0')
    await expect(deck.locator('.zoom')).toHaveText('1.00×')
    expect(await capture('reset')).toBe(centre)
    await choose('Dark sky')
    await expect(button('Dark sky')).toHaveAttribute('aria-pressed', 'true')
    await expect(deck.locator('.caption')).toHaveText(/unlit.*lensed/i)
    expect(await capture('dark-sky')).not.toBe(centre)
    if (touch) await choose('Hide controls')
    else await page.keyboard.press('h')
    await expect(button('Show controls')).toBeVisible()
    await capture('dark-sky-folded')
    await choose('Show controls')
  }

  async function tour() {
    for (const { key, name, seed } of targets) {
      const start = Date.now()
      if (key === 'hole') await flights('Observatory')
      else await choose(name)
      await expect(deck).toHaveAttribute('data-target', key, ready)
      await expect(deck).toHaveAttribute('data-phase', /ready|error/, ready)
      const status = await deck.locator('.copy').innerText()
      record('select ' + key, {
        status,
        ms: Date.now() - start,
        backend: await canvas.getAttribute('data-backend'),
      })
      expect(await deck.getAttribute('data-phase'), status).toBe('ready')
      await expect(button(name)).toHaveAttribute('aria-pressed', 'true')
      await expect(deck.getByRole('heading', { name, exact: true })).toBeVisible()
      expect(status).toMatch(/Remote model/i)
      expect(status).toMatch(new RegExp('Sandbox seed ' + seed + '\\b', 'i'))
      expect(/\bSol\b/i.test(status)).toBe(key === 'sun' || key === 'jupiter')
      await expect(deck.locator('.caption')).toHaveText(captions[key])
      await expect(canvas).toBeVisible()
      await expect(canvas).toHaveAttribute('data-backend', backend)
      await expect(deck.locator('.zoom')).toHaveText('1.00×')
      if (key !== 'nebula' && key !== 'rogue') {
        if (!touch) await choose('Pause motion')
        await expect(button('Play motion')).toHaveAttribute('aria-pressed', 'false')
      }
      const centre = await capture(key)
      if (key === 'hole') await aim(centre)
      const mode = alternate[key]
      if (mode) {
        const [label, caption] = mode
        await choose(label)
        await expect(button(label)).toHaveAttribute('aria-pressed', 'true')
        await expect(deck.locator('.caption')).toHaveText(caption)
        expect(await capture(key + '-alternate')).not.toBe(centre)
      }
    }
    if (touch) await choose('Close observatory')
    else await page.keyboard.press('Escape')
    await returned(true)
  }

  let failure: string | undefined
  try {
    await page.goto('/play')
    await page.getByRole('button', { name: 'Fly on my own' }).click()
    expect(page.url()).toBe(new URL('/play', info.project.use.baseURL).href)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(flight).toHaveAttribute('data-backend', backend)
    const build = await page.locator('html').getAttribute('data-build')
    expect(build).toMatch(/^[a-f0-9]{40}$/)
    const system = await browser.newBrowserCDPSession()
    const { gpu } = await system.send('SystemInfo.getInfo')
    await system.detach()
    const view = await flight.evaluate((node: HTMLCanvasElement) => {
      const budget = performance.getEntriesByName('scene-budget').at(-1) as PerformanceMark
      return {
        backend: node.dataset.backend,
        preset: budget?.detail?.views.at(-1)?.preset,
        dpr: devicePixelRatio,
        width: node.width,
        height: node.height,
      }
    })
    record('build', {
      root: page.url(),
      build,
      view,
      viewport: page.viewportSize(),
      touch,
      browser: browser.version(),
      devices: gpu.devices,
      renderer: gpu.auxAttributes?.glRenderer,
    })
    await expect(sound).toHaveAttribute('data-phase', 'fresh')
    await capture('opening')
    if (touch) {
      await choose('Settings')
      const reduced = page.getByRole('switch', { name: 'Reduce motion' })
      if (!(await reduced.isChecked())) await press(reduced)
      await expect(reduced).toBeChecked()
      await choose('Done')
    }
    await photograph()
    await interrupt()
    await expect(sound).toHaveAttribute('data-phase', 'fresh')
    await choose('Enable sound')
    await expect(sound).toHaveAttribute('data-phase', 'enabled')
    await choose('Mute')
    await expect(sound).toHaveAttribute('data-phase', 'silent')
    record('sound', 'off until consent, enabled, muted')
    await choose('Pause')
    await expect(factor).toHaveText('Paused')
    const before = await checkpoint('before')
    await tour()
    const after = await checkpoint('after')
    expect(after).toEqual(before)
    await expect(sound).toHaveAttribute('data-phase', 'silent')
    await choose('Resume')
    await expect(factor).toHaveText('1×')
    if (touch) await press(page.locator('.cycleView'))
    else await page.keyboard.press('v')
    await expect(page.locator('.cycleView span')).toHaveText('cockpit')
    await capture('returned')
    const optical = opticalRequests()
    expect(optical.filter((row) => row.failure)).toEqual([
      expect.objectContaining({ path: '/v1.r32f', failure: 'net::ERR_ABORTED' }),
    ])
    for (const path of ['/v1.r32f', '/lens.bin']) {
      expect(optical.some((row) => row.path === path && row.status === 200)).toBe(true)
    }
    await settle()
    expect(errors).toEqual([])
    record('complete', await fuel.innerText())
  } catch (reason) {
    failure = String(reason)
    throw reason
  } finally {
    await save(failure)
  }
})
