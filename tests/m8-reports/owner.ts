import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
import { mesa, useMesa, verifyMesa } from '../m8-device/software.ts'
import { importPacket, score } from '../../src/diagnostics/report.ts'

// Run against an unmodified dist on Boat only. No replacement clock,
// performance entries, renderer hooks, replay controls or synthetic owners.
const directory = process.argv[2] ?? 'artifacts/w8/m8-release'
const touch = process.argv.includes('--touch')
await mkdir(directory, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4198 } })
try {
  const engine = process.argv.includes('--webkit') ? webkit : chromium
  const mesaTouch = touch && engine === chromium && useMesa
  const args = touch
    ? ['--disable-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : [
        '--enable-unsafe-webgpu',
        '--enable-unsafe-swiftshader',
        '--use-angle=swiftshader',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
      ]
  const browser = await engine.launch(engine === webkit ? {} : mesaTouch ? mesa : { args })
  try {
    if (mesaTouch) await verifyMesa(browser)
    const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 800 }
    const page = await browser.newPage({ hasTouch: touch, isMobile: touch, viewport })
    page.setDefaultTimeout(90000)
    const origin = 'http://127.0.0.1:4198'
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (request) => {
      if (request.method() !== 'GET' || new URL(request.url()).origin !== origin)
        errors.push('Unexpected ' + request.method() + ' request')
    })
    page.on('websocket', () => errors.push('Unexpected socket'))
    await page.addInitScript(() => {
      // Observe actual creation so a first-tap stall cannot be hidden by stubbing audio.
      if (window.AudioContext)
        window.AudioContext = new Proxy(window.AudioContext, {
          construct(target, args) {
            document.documentElement.dataset.forbidden = 'AudioContext'
            return Reflect.construct(target, args)
          },
        })
      for (const key of ['localStorage', 'sessionStorage', 'indexedDB'])
        Object.defineProperty(window, key, {
          get() {
            document.documentElement.dataset.forbidden = key
            throw Error('Storage read')
          },
        })
    })
    const lab = page.locator('.flight-test')
    const hit = async (selector: string) => {
      const target = lab.locator(selector)
      if (touch) await target.tap({ timeout: 15000 })
      else await target.press('Enter', { timeout: 15000 })
    }
    async function shot(name: string) {
      await page.screenshot({ path: directory + '/' + name + '.png' })
      const bounds = await lab.evaluate((el) => {
        const visible = (node: Element) => node.getBoundingClientRect().height > 0
        const panel = el.querySelector('section')!
        const controls = [
          ...el.querySelectorAll('button, a, select, summary, label:has(input[type=checkbox])'),
        ].filter(visible)
        const toggle = el.querySelector('.toggle')!
        const overlap = (node: Element) => {
          const a = node.getBoundingClientRect()
          const b = toggle.getBoundingClientRect()
          return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
        }
        return {
          panelOverflow: panel.scrollWidth - panel.clientWidth,
          undersized: controls
            .filter((n) => n.getBoundingClientRect().height < 44)
            .map((n) => n.className),
          toggleOverlap: visible(toggle)
            ? [...document.querySelectorAll('.tgu :is(button, select, input, a)')]
                .filter((n) => visible(n) && overlap(n))
                .map((n) => n.className)
            : [],
          backend: document.querySelector<HTMLElement>('#space')?.dataset.backend,
        }
      })
      console.log(name, bounds)
      assert.ok(bounds.panelOverflow <= 0)
      assert.deepEqual(bounds.undersized, [])
      assert.deepEqual(bounds.toggleOverlap, [])
    }
    try {
      await page.goto(origin + '/?selftest')
      await lab.waitFor()
      const sha = (await page.locator('html').getAttribute('data-build'))!
      console.log({ sha, version: browser.version(), viewport, touch })
      await lab.locator('.device').selectOption('boat')
      await lab.locator('.os').selectOption('linux')
      await lab.locator('.browser').selectOption(mesaTouch ? 'chrome' : engine.name())
      await lab.locator('.version').fill(browser.version())
      await lab.locator('.attest').check()
      await lab.locator('.mode').selectOption('startup')
      await shot('setup')
      await hit('form button')
      await shot('startup')
      await hit('.next')
      await lab.locator('.mode').selectOption('native')
      await hit('form button')
      await lab.locator('.launch').waitFor()
      await shot('ready')
      await hit('.launch')
      await lab.locator('.toggle:visible').or(lab.locator('.packet a')).waitFor()
      const packet = lab.locator('.packet a')
      if (await lab.locator('.toggle').isVisible()) {
        try {
          await shot('flight')
          await hit('.toggle')
          await hit('.pause')
          await lab.getByRole('button', { name: 'Resume flight' }).waitFor({ timeout: 15000 })
          await hit('.pause')
          await shot('checklist')
          // Deliberately incomplete. Only a pilot who actually did every
          // checklist action can attest it, even in a descriptive report.
          await hit('.abort')
        } catch (error) {
          // Preserve the interruption packet before failing the owner-stop assertion.
          if (!(await packet.isVisible())) throw error
          console.log('Interrupted during checklist', String(error))
        }
      }
      await lab.locator('.packet a').waitFor()
      await shot('packet')
      const [file] = await Promise.all([page.waitForEvent('download'), hit('.packet a')])
      const path = directory + '/local.json'
      await file.saveAs(path)
      const json = await readFile(path, 'utf8')
      const passes = importPacket(json, { sha, scenarioVersion: 2 })
      assert.deepEqual(
        passes.map((p) => p.scenario),
        ['startup', 'native'],
      )
      console.log(JSON.stringify(passes.map((data) => ({ data, results: score(data) }))))
      const startup = score(passes[0]!)
      const manual = score(passes[1]!)
      assert.ok('startup' in startup && startup.startup === 'unknown')
      assert.ok('workload' in manual && manual.workload === 'unknown')
      await hit('summary')
      await lab.locator('[type=file]').setInputFiles(path)
      await lab.locator('.checked article').nth(1).waitFor()
      assert.equal(await page.locator('html').getAttribute('data-forbidden'), null)
      assert.deepEqual(errors, [])
      assert.equal(passes[1]!.scenario !== 'startup' && passes[1]!.interruption, 'owner')
    } catch (error) {
      await page.screenshot({ path: directory + '/failure.png' })
      await writeFile(
        directory + '/failure.txt',
        JSON.stringify({
          errors,
          status: await lab.textContent({ timeout: 1000 }).catch(() => null),
        }),
      )
      throw error
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
