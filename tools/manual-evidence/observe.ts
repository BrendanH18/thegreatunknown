import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { permitted } from './checks'

export async function isolate(page: Page, info: TestInfo) {
  const origin = 'http://127.0.0.1:4173'
  expect(info.project.use.baseURL).toBe(origin)
  const context = page.context()
  const violations: string[] = []
  const files: Promise<void>[] = []
  let gestures = 0
  context.on('page', () => violations.push('unexpected page'))
  page.on('pageerror', (error) => violations.push(error.message))
  page.on('download', (file) => {
    const path = info.outputPath(`download-${files.length + 1}.json`)
    if (files.length >= gestures) violations.push('unexpected download')
    files.push(
      file.saveAs(path).catch(() => {
        violations.push('download failed')
      }),
    )
  })
  await context.route('**/*', (route) => {
    const request = route.request()
    if (permitted(request.method(), request.url(), origin)) return route.continue()
    violations.push(request.method() + ' ' + new URL(request.url()).pathname)
    return route.abort()
  })
  await context.routeWebSocket('**/*', (socket) => {
    violations.push('socket')
    return socket.close()
  })
  await page.addInitScript(() => {
    function block(key: string) {
      const denied = () => {
        document.documentElement.dataset.forbidden = key
        throw Error('Persistent storage forbidden')
      }
      return { get: denied, set: denied }
    }
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'cookieStore'])
      Object.defineProperty(window, key, block(key))
    Object.defineProperty(document, 'cookie', block('cookie'))
    Object.defineProperty(navigator, 'storage', block('storage'))
  })
  return {
    async download() {
      const link = page.locator('.results a')
      const url = await link.getAttribute('href')
      expect(url).toMatch(/^blob:http:\/\/127\.0\.0\.1:4173\//)
      expect(files).toHaveLength(gestures)
      gestures++
      const [file] = await Promise.all([page.waitForEvent('download'), link.click()])
      expect(file.suggestedFilename()).toBe('flight-native-1.json')
      await files[gestures - 1]
      return readFile(info.outputPath(`download-${gestures}.json`))
    },
    async verify() {
      await Promise.all(files)
      const storage = await page.locator('html').getAttribute('data-forbidden')
      assert.equal(storage, null, 'storage access: ' + storage)
      await expect(page.locator('body')).not.toHaveAttribute('data-violation', /.+/)
      expect(page.url()).toBe(origin + '/?selftest')
      assert.deepEqual(violations, [])
      expect(files).toHaveLength(gestures)
    },
  }
}

// Capture browser callbacks alongside lab status. The export remains the
// authority for adapter frame count, confirmation and timing availability.
export async function observe(page: Page, info: TestInfo, sha: string, name: string) {
  const handle = await page.evaluateHandle(() => {
    const status = document.querySelector('.flight-test strong')!
    let phase = 'calibration'
    const frames: number[][] = []
    const events: { at: number; frame: number; phase: string; status: string }[] = []
    function note() {
      events.push({
        at: performance.now(),
        frame: frames.length,
        phase,
        status: status.textContent!,
      })
    }
    const observer = new MutationObserver(note)
    observer.observe(status, { childList: true })
    let id = requestAnimationFrame(function sample(stamp) {
      frames.push([stamp, performance.now()])
      if (frames.length < 30000) id = requestAnimationFrame(sample)
    })
    note()
    return {
      mark(stage: string) {
        phase = stage
        note()
      },
      stop() {
        cancelAnimationFrame(id)
        observer.disconnect()
        note()
        return { frames, events }
      },
    }
  })
  return {
    mark: (stage: string) => handle.evaluate((trace, value) => trace.mark(value), stage),
    async save() {
      const trace = await handle.evaluate((t) => t.stop())
      await handle.dispose()
      await writeFile(info.outputPath(name + '-trace.json'), JSON.stringify({ sha, ...trace }))
      expect(trace.frames.length).toBeLessThan(30000)
    },
  }
}
