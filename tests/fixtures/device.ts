import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import type { FrameSample, MountDeviceTest, Session } from '../../src/core/contracts'
import { previewHeaders } from '../../tools/server-policy'

// Serve a production bundle solely inside Playwright. No HMR, fixture entry in
// the game, privileged test API or exception to the actual preview CSP.
const resources = new Map<string, string | Buffer>()
export async function bundle() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, lib: { entry: 'src/diagnostics/index.ts', formats: ['es'] } },
  })
  const output = Array.isArray(result) ? result[0] : result
  if (!output || !('output' in output)) throw Error('Missing device bundle')
  for (const item of output.output) {
    if (item.type === 'chunk') resources.set('/device.js', item.code)
    else if (item.fileName.endsWith('.css')) resources.set('/device.css', Buffer.from(item.source))
  }
  resources.set(
    '/',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/device.css"><body style="background:#070b11"><main style="pointer-events:none"></main>',
  )
}

type Fixture = 'normal' | 'real' | 'slow' | 'unstable' | 'busy' | 'hitch' | 'hold' | 'traverse'
export async function open(page: Page, fixture: Fixture = 'normal') {
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url())
    const body = resources.get(pathname)
    if (origin !== 'https://device.test' || !body) return route.abort()
    const contentType =
      pathname === '/' ? 'text/html' : pathname.endsWith('js') ? 'text/javascript' : 'text/css'
    return route.fulfill({ body, contentType, headers: previewHeaders })
  })
  await page.goto('https://device.test/')
  await page.evaluate(async (fixture) => {
    const log = document.body.dataset
    document.addEventListener('securitypolicyviolation', (e) => {
      log.violation = e.violatedDirective
    })
    const path = '/device.js'
    const { mountDeviceTest }: { mountDeviceTest: MountDeviceTest<HTMLElement> } = await import(
      path
    )
    let callback: ((sample: FrameSample) => void) | undefined
    let active = false
    let timer = 0,
      ended = 0,
      paused = false,
      t = 0,
      frames = 0
    let firstDrain = 0
    // Test-only timings in the fixture clock. Deliver the records at
    // disconnect so the real observer flush and half-open window are tested.
    if (fixture === 'traverse')
      Object.defineProperty(window, 'PerformanceObserver', {
        value: class {
          static supportedEntryTypes = ['longtask']
          observe() {}
          disconnect() {}
          takeRecords() {
            return [
              { startTime: 1450, duration: ended === 2 ? 75 : 50 },
              { startTime: firstDrain, duration: 700 },
            ]
          }
        },
      })
    const sample = (i: number): FrameSample => ({
      frame: i,
      timestampMs: (i * 1000) / 60,
      width: 2560,
      height: 1440,
      backend: 'webgl2',
      valid: true,
      phase: 'measure',
      routeComplete: false,
      loopIndex: 0,
      tickIndex: i,
      droppedSeconds: 0,
      terrainLevel: -1,
      terrainMaxLevel: -1,
      terrainCrossing: false,
      terrainDirection: 0,
      simulationMs: 2,
      submissionMs: 1,
      synchronousMs: 4,
      gpuFrame: -1,
      gpuDisjoint: false,
      gpuMs: -1,
      heapBytes: -1,
    })
    if (fixture !== 'real')
      window.requestAnimationFrame = (cb) => {
        queueMicrotask(() => {
          if (fixture === 'busy') callback?.(sample(0))
          t += fixture === 'slow' || (fixture === 'unstable' && ++frames % 5 === 0) ? 40 : 10
          cb(t)
        })
        return 1
      }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) log.flightEscape = 'true'
    })
    const panel = mountDeviceTest(document.querySelector('main')!, {
      sha: 'a'.repeat(40),
      scenarioVersion: 2,
      startupMs: 6100,
      startupBytes: 2000,
      cold: false,
      read: () => ({ settings: { preset: 'high', scale: 1 }, flight: { paused } }) as Session,
      metrics: () => sample(0),
      dispatch(action) {
        if (action.type === 'pause') paused = !paused
      },
      onFrame(fn) {
        callback = fn
        return () => {
          callback = undefined
        }
      },
      async begin(mode) {
        active = true
        log.begin = mode
        if (!callback || (mode === 'terrain' && fixture !== 'hitch' && fixture !== 'traverse'))
          throw Error('private')
        if (mode === 'heap') return new Promise<void>(() => {})
        let i = 0
        if (mode === 'native') {
          timer = window.setInterval(
            () => callback?.({ ...sample(i++), width: 390, height: 844 }),
            20,
          )
          return
        }
        timer = window.setTimeout(() => {
          if (mode === 'terrain' && fixture === 'traverse') {
            let ms = 1000
            for (; i <= 388; i++) {
              if (i === 387) firstDrain = ms
              callback?.({
                ...sample(i),
                timestampMs: ms,
                phase: i < 387 ? 'measure' : 'drain',
                tickIndex: 0,
                terrainLevel: i >= 70 && i < 320 ? 18 : -1,
                terrainMaxLevel: 18,
                terrainDirection: i === 70 ? 1 : i === 320 ? -1 : 0,
                terrainCrossing: i === 70 || i === 320,
                routeComplete: i >= 386,
                synchronousMs: i >= 387 ? 900 : i === 386 && ended === 2 ? 90 : 4,
              })
              if (i === 66 && ended === 1) ms += 400
              else if (i === 386 && ended === 2) ms += 60
              else ms += i === 387 ? 950 : 15
            }
            return
          }
          if (mode === 'terrain') {
            for (const ms of [0, 15, 155]) {
              callback?.({
                ...sample(i),
                timestampMs: ms,
                tickIndex: 0,
                terrainLevel: i ? 18 : -1,
                terrainMaxLevel: 18,
                terrainDirection: i === 1 ? 1 : 0,
                terrainCrossing: i === 1,
                valid: i < 2,
                droppedSeconds: i === 2 ? 1 / 60 : 0,
              })
              i++
            }
            return
          }
          // GPU timestamps lag by two frames, including warmup and drain sources.
          function draw() {
            callback?.({
              ...sample(i),
              tickIndex: i,
              phase: i < 900 ? 'warmup' : i > 4500 ? 'drain' : 'measure',
              routeComplete: i === 4500,
              gpuFrame: i < 2 || i > 4502 ? -1 : i - 2,
              gpuMs: i < 2 || i > 4502 ? -1 : 8,
            })
          }
          for (; i <= 4500; i++) {
            draw()
            if (fixture === 'hold' && ended === 1 && i === 930) {
              timer = window.setInterval(() => {
                i++
                draw()
              }, 16)
              return
            }
          }
          log.drain = String(performance.now())
          timer = window.setInterval(() => {
            draw()
            i++
          }, 16)
        })
      },
      end() {
        if (!active) return
        active = false
        clearInterval(timer)
        if (log.drain) log.drainMs = String(performance.now() - Number(log.drain))
        log.ends = String(++ended)
      },
    })
    // Check the announcement order even when the test completes synchronously.
    const status = document.querySelector('strong')!
    new MutationObserver((records) => {
      if (status.getAttribute('aria-live') !== 'polite') return
      const on = records.findLastIndex((r) => r.attributeName === 'aria-live')
      if (on >= 0) log.announced = String(records.slice(on + 1).some((r) => r.type === 'childList'))
    }).observe(status, { attributes: true, childList: true })
    document.addEventListener('dispose', panel.dispose)
  }, fixture)
  await page.selectOption('.device', 'boat')
  await page.selectOption('.os', 'linux')
  await page.selectOption('.browser', test.info().project.name)
  await page.fill('.version', page.context().browser()!.version())
  await page.getByLabel('I confirm').check()
  await page.getByLabel('Normal power').check()
}

export async function download(page: Page, index = 0) {
  const save = page.waitForEvent('download')
  await page.locator('.results a').nth(index).click()
  const file = await save
  const path = test.info().outputPath(file.suggestedFilename())
  await file.saveAs(path)
  await expect(page.locator('body')).not.toHaveAttribute('data-violation', /.+/)
  return readFile(path)
}
