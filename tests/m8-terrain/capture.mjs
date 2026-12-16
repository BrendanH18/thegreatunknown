/* global window, document, performance, console, PerformanceObserver, requestAnimationFrame */
// Run after a production build that includes the W1 v2 adapter. This is
// raw workload evidence, never an owner packet. Software frames can exceed
// the report validator's interruption limit before reaching a single tile.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const out = env.OUT
if (!out) throw Error('Set OUT to a new evidence directory')
// Reading back the canvas stalls the graphics queue. Keep visual proof
// in a separate run and never mix its intervals with the timing capture.
const stills = env.STILLS === '1'
await mkdir(out)
const server = await preview({ preview: { host: '127.0.0.1', port: 4281, strictPort: true } })
try {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-webgpu'],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 2560, height: 1440 },
      deviceScaleFactor: 1,
    })
    const errors = []
    if (stills) {
      await page.exposeFunction('recordStill', (id, url) =>
        writeFile(join(out, id + '.png'), Buffer.from(url.split(',')[1], 'base64')),
      )
    }
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
      console.log(m.type(), m.text())
    })

    // Replace only the optional report UI. Use the emitted boot, adapter,
    // flight, HUD, workers and renderer, with their own scheduler and clocks.
    await page.route('**/assets/diagnostics-*.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export function mountDeviceTest(root, adapter) { window.flight = adapter; return {dispose(){adapter.end()}} }',
      }),
    )
    await page.goto('http://127.0.0.1:4281/?selftest')
    await page.waitForFunction(() => window.flight, null, { timeout: 60000 })
    const build = await page.evaluate(() => document.documentElement.dataset.build)
    console.log(build, browser.version())

    // Interrupt one session with terrain requests outstanding. Begin the
    // whole traverse in the same document, after normal device retirement.
    for (const interrupt of [true, false]) {
      const result = await page.evaluate(
        async ({ interrupt, stills }) => {
          const adapter = window.flight
          adapter.end()
          const frames = []
          const tasks = []
          const pictures = []
          let closest = false
          let dropped = 0
          const save = (entries) => {
            for (const entry of entries)
              tasks.push({ start: entry.startTime, duration: entry.duration })
          }
          const observer = new PerformanceObserver((list, _, details) => {
            dropped += details?.droppedEntriesCount ?? 0
            save(list.getEntries())
          })
          observer.observe({ type: 'longtask' })
          const start = performance.now()
          await adapter.begin('terrain')
          const canvas = document.querySelector('canvas#space')
          if (!canvas?.checkVisibility({ visibilityProperty: true }) || document.hidden)
            throw Error('Hidden lab')
          const { settings, flight, journal } = adapter.read()
          const { mode, seed } = journal
          const inputs = {
            mode,
            seed,
            settings,
            primary: flight.primary.body.id,
            time: flight.time,
          }
          await new Promise((resolve) => {
            const off = adapter.onFrame((frame) => {
              frames.push({ ...frame })
              if (stills && !interrupt && frame.phase === 'measure') {
                const ground =
                  !closest && frame.terrainLevel === 18 && frame.terrainClearance < 10.01
                if (ground) closest = true
                if (
                  frame.frame === 0 ||
                  ground ||
                  (frame.terrainCrossing &&
                    (frame.terrainLevel === -1 || frames.at(-2)?.terrainLevel === -1))
                ) {
                  pictures.push(window.recordStill(frame.frame, canvas.toDataURL()))
                }
              }
              if (frame.frame % 20 === 0 || frame.terrainCrossing || !frame.valid)
                console.log('frame', JSON.stringify(frame))
              if (!frame.valid || frame.phase === 'drain' || (interrupt && frame.frame === 1)) {
                off()
                adapter.end()
                resolve()
              }
            })
          })
          await new Promise(requestAnimationFrame)
          save(observer.takeRecords())
          observer.disconnect()
          await Promise.all(pictures)
          return {
            stills,
            frames,
            tasks,
            dropped,
            inputs,
            elapsed: performance.now() - start,
            marks: performance.getEntriesByType('mark').map((m) => [m.name, m.detail]),
          }
        },
        { interrupt, stills },
      )
      const name = interrupt ? 'interrupted' : 'raw'
      await writeFile(
        join(out, name + '.json'),
        JSON.stringify({ build, version: browser.version(), errors, ...result }),
      )
      const { frames, inputs } = result
      console.log(name, inputs, frames.length, result.elapsed, result.marks)
      assert.equal(inputs.settings.preset, 'high')
      assert.equal(inputs.settings.scale, 1)
      assert.equal(inputs.settings.fov, 51)
      assert.equal(inputs.time, 0)
      assert.equal(inputs.primary, 'earth')
      assert.equal(inputs.mode, 'sandbox')
      assert.equal(inputs.seed, 1)
      const retired = result.marks.find(([name]) => name === 'scene-retired')?.[1]
      assert.ok(retired && Object.values(retired).every((value) => value === 0))
      assert.ok(
        frames.every((f, i) => f.valid && f.frame === i && f.width === 2560 && f.height === 1440),
      )
      if (interrupt) {
        assert.ok(!frames.at(-1).routeComplete)
        continue
      }
      const measured = frames.filter((f) => f.phase === 'measure')
      assert.equal(frames.at(-1).phase, 'drain')
      assert.equal(measured.at(-1).routeComplete, true)
      assert.equal(measured.at(-1).terrainLevel, -1)
      assert.ok(
        measured.some((f) => f.terrainLevel === 18 && Math.abs(f.terrainClearance - 10) < 0.01),
      )
      const crossings = []
      let previous = -1
      for (const f of measured) {
        const i = f.frame
        assert.equal(f.terrainPainted, f.terrainDrawn)
        assert.equal(f.terrainPainted > 0, f.terrainLevel >= 0)
        assert.equal(f.terrainCrossing, previous !== f.terrainLevel)
        assert.equal(f.terrainDirection, Math.sign(f.terrainLevel - previous))
        previous = f.terrainLevel
        if (!f.terrainCrossing) continue
        const start = frames[i - 1].timestampMs,
          end = frames[i + 2].timestampMs
        const nearby = result.tasks.filter((t) => t.start < end && t.start + t.duration > start)
        const adjacent = frames.slice(i - 1, i + 2)
        crossings.push({
          frame: i,
          level: f.terrainLevel,
          syncMs: Math.max(...adjacent.map((a) => a.synchronousMs)),
          intervals: adjacent.map((a) => frames[a.frame + 1].timestampMs - a.timestampMs),
          taskMs: result.dropped ? null : Math.max(0, ...nearby.map((t) => t.duration)),
        })
      }
      await writeFile(
        join(out, stills ? 'visual-crossings.json' : 'crossings.json'),
        JSON.stringify(crossings, null, 2),
      )
      console.log(JSON.stringify(crossings))
    }
    assert.deepEqual(errors, [])
  } catch (e) {
    console.error(e)
    throw e
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
