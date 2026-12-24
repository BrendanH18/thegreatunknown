// Run with node tests/m8-sky/startup.ts OUTPUT after building dist.
// Fresh Chromium per navigation. Profile worker traffic separately so
// callbacks in the profiler cannot influence the reported cold starts.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { sample } from '../m7-flight/optics.ts'

const output = process.argv[2]
assert(output, 'Give a fresh output directory')
await mkdir(output)
const server = await preview({ preview: { host: '127.0.0.1', port: 4177 } })

interface WorkerTrace {
  url: string
  born: number
  sent: number[]
  received: number[]
  cells: string[]
  stopped?: number
}

interface Probe {
  workers: WorkerTrace[]
  long: number[][]
}

function instrument() {
  const workers: WorkerTrace[] = []
  const long: number[][] = []
  Object.assign(window, { probe: { workers, long } })
  new PerformanceObserver((list) => {
    for (const task of list.getEntries()) long.push([task.startTime, task.duration])
  }).observe({ type: 'longtask' })
  window.Worker = class extends Worker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      const row: WorkerTrace = {
        url: String(url),
        born: performance.now(),
        sent: [],
        received: [],
        cells: [],
      }
      workers.push(row)
      this.addEventListener('message', () => row.received.push(performance.now()))
      const post = this.postMessage.bind(this)
      this.postMessage = (
        message: unknown,
        transfer?: Transferable[] | StructuredSerializeOptions,
      ) => {
        row.sent.push(performance.now())
        if (row.url.includes('/stars.worker-')) {
          const { key, params } = message as { key: string; params: Float64Array }
          if (key.startsWith('sky/1/')) {
            const keys = key.slice('sky/1/'.length).split('/')
            if (keys.length > 2 || params.length !== 4 * keys.length) throw Error('Bad sky packet')
            for (const [i, cell] of keys.entries()) {
              if (cell !== params.subarray(i * 4, i * 4 + 3).join(',')) throw Error('Wrong cell')
              row.cells.push(cell)
            }
          } else row.cells.push(key)
        }
        if (Array.isArray(transfer)) post(message, transfer)
        else post(message, transfer)
      }
      this.terminate = () => {
        row.stopped = performance.now()
        super.terminate()
      }
    }
  }
}

async function cold(label: string) {
  const touch = label === 'touch'
  const profile = label === 'profile'
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const path = output + '/' + label
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: touch,
    hasTouch: touch,
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    if (profile) await page.addInitScript(instrument)
    await page.goto('http://127.0.0.1:4177/play?mode=sol')
    await page.locator('body[data-flight=active]').waitFor({ timeout: 60000 })
    const facts = await page.evaluate(() => {
      const mark = (name: string) => performance.getEntriesByName(name)[0] as PerformanceMark
      const canvas = document.querySelector<HTMLCanvasElement>('#space')!
      return {
        sha: document.documentElement.dataset.build,
        isolated: crossOriginIsolated,
        backend: canvas.dataset.backend,
        size: [canvas.width, canvas.height],
        sky: mark('sky-submitted')?.detail,
        submitted: mark('sky-submitted')?.startTime,
        ready: mark('flight-ready')?.startTime,
        resources: performance.getEntriesByType('resource').map((entry) => entry.toJSON()),
        profile: Reflect.get(window, 'probe') as Probe | undefined,
      }
    })
    await writeFile(path + '.json', JSON.stringify(facts, null, 2))
    const { resources, profile: trace, ...summary } = facts
    console.log(label, summary)
    if (profile) {
      const stars = trace?.workers.find((row) => row.url.includes('/stars.worker-'))
      const catalogue = resources.find((row) => row.name.endsWith('/catalogue/hyg-4.4.bin'))
      assert(stars && catalogue?.transferSize > 0)
      assert.equal(stars.cells.length, 1404)
      assert.equal(new Set(stars.cells).size, 1404)
      assert.equal(stars.sent.length, 713)
      assert.equal(stars.received.length, stars.sent.length)
      assert(stars.received.at(-1)! < facts.submitted)
      console.log({
        catalogueEnd: catalogue.responseEnd,
        firstJob: stars.sent[0],
        lastReply: stars.received.at(-1),
        jobs: stars.sent.length,
        cells: stars.cells.length,
        longTasks: trace?.long,
      })
    }
    assert(facts.isolated && facts.sha && facts.backend)
    assert.deepEqual(facts.sky, { system: 'sun', count: 7152, ready: false })
    assert(facts.submitted > 0 && facts.submitted <= facts.ready)
    const frame = await page.screenshot({ path: path + '.png' })
    await sample(page, frame)
    const flights = page.getByRole('button', { name: 'Flights', exact: true })
    if (touch) await flights.tap()
    else await flights.click()
    await page.getByRole('button', { name: 'New & saved flights' }).waitFor()
    assert.deepEqual(errors, [])
    if (profile) {
      const retired = await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
        return (Reflect.get(window, 'probe') as Probe).workers
      })
      await writeFile(path + '-retired.json', JSON.stringify(retired))
      assert(retired.length && retired.every((row) => row.stopped))
    }
  } catch (error) {
    await page.screenshot({ path: path + '-failure.png' })
    await writeFile(path + '-errors.json', JSON.stringify(errors))
    throw error
  } finally {
    await browser.close()
  }
}

try {
  for (const label of ['profile', 'desktop1', 'desktop2', 'desktop3', 'touch']) await cold(label)
} finally {
  await server.close()
}
