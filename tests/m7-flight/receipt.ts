import { writeFile } from 'node:fs/promises'
import { expect, type Page, type Request, type TestInfo } from '@playwright/test'
import { opticalAsset, sample } from './optics'

export function evidence(page: Page, info: TestInfo) {
  const start = Date.now()
  const elapsed = () => Date.now() - start
  const errors: string[] = []
  const steps: unknown[] = []
  const requests = new Map<
    Request,
    {
      path: string
      atMs: number
      endMs?: number
      status?: number
      failure?: string
      bodyBytes?: number
    }
  >()
  const measurements: Promise<void>[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http'))
      requests.set(request, { path: url.pathname, atMs: elapsed() })
  })
  page.on('response', (response) => {
    const row = requests.get(response.request())
    if (!row) return
    row.status = response.status()
    if (row.status >= 400) errors.push(row.path + ' ' + row.status)
  })
  page.on('requestfailed', (request) => {
    const row = requests.get(request)
    if (!row) return
    row.failure = request.failure()?.errorText ?? 'unknown'
    row.endMs = elapsed()
  })
  page.on('requestfinished', (request) => {
    const row = requests.get(request)
    if (!row) return
    row.endMs = elapsed()
    measurements.push(
      request
        .sizes()
        .then((sizes) => {
          row.bodyBytes = sizes.responseBodySize
        })
        .catch(() => {
          errors.push('Missing transfer measurement for ' + row.path)
        }),
    )
  })
  function record(stage: string, data: unknown) {
    const elapsedMs = elapsed()
    steps.push({ stage, elapsedMs, data })
    console.log(info.project.name, stage, elapsedMs)
  }
  async function capture(stage: string) {
    const image = await page.screenshot({ path: info.outputPath(stage + '.png') })
    const pixels = await sample(page, image)
    record(stage, pixels)
    return pixels.centre
  }
  function opticalRequests() {
    return Array.from(requests.values()).filter((r) => opticalAsset.test(r.path))
  }
  async function settle() {
    // Later requests stay out of the receipt.
    page.removeAllListeners('request')
    const unfinished = () =>
      Array.from(requests.values())
        .filter((r) => r.endMs === undefined)
        .map((r) => r.path)
    await expect.poll(unfinished, { timeout: 15000 }).toEqual([])
    await Promise.all(measurements)
  }
  async function save(failure?: string) {
    // A failed journey still writes its receipt with requests unfinished.
    await Promise.all(measurements)
    const network = Array.from(requests.values())
    const responseBodyBytes = network.reduce((sum, r) => sum + (r.bodyBytes ?? 0), 0)
    const receipt = { steps, errors, network, responseBodyBytes, failure }
    await writeFile(info.outputPath('receipt.json'), JSON.stringify(receipt, null, 2))
  }
  return { record, capture, opticalRequests, settle, save, errors }
}
