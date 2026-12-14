// Run on Node 24. CPU fixture only, including real map decode and Three disposal.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { gunzipSync } from 'node:zlib'
import { DataTexture, RedFormat } from 'three/webgpu'
import { createAssets, createEntities, createEvents } from './index.ts'

function measure(name, iterations, run) {
  const samples = []
  for (let batch = 0; batch < 12; batch++) {
    const start = performance.now()
    for (let i = 0; i < iterations; i++) run()
    if (batch >= 3) samples.push(((performance.now() - start) * 1e6) / iterations)
  }
  samples.sort((a, b) => a - b)
  log({ name, iterations, medianNs: samples[4], samples })
}

async function run() {
  let loads = 0
  let disposals = 0
  const maps = createAssets(
    1,
    async (path, signal) => {
      loads++
      const data = gunzipSync(await readFile(path, { signal }))
      assert.equal(data.length, 4096 * 2048)
      const texture = new DataTexture(data, 4096, 2048, RedFormat)
      texture.addEventListener('dispose', () => disposals++)
      return texture
    },
    (texture) => texture.dispose(),
  )
  const path = 'public/worlds/earth/lights-4096.bin'
  const start = performance.now()
  const [globe, effects] = await Promise.all([maps.acquire(path), maps.acquire(path)])
  log({ decodeAndShareMs: performance.now() - start, bytes: globe.value.image.data.length })
  assert.equal(loads, 1)
  assert.equal(globe.value, effects.value)
  globe.release()
  assert.equal(disposals, 0)

  // Local contact flashes near the equator at Greenwich. Scale contrast by
  // the night map at the patch centre. No mutable flight or ephemeris copies.
  const contrast = 1 + effects.value.image.data[1024 * 4096 + 2048] / 255
  const bus = createEvents()
  const flashes = createEntities(
    4096,
    () => ({ x: 0, radius: 0, speed: 0 }),
    (row) => {
      row.x = row.radius = row.speed = 0
    },
  )
  const contact = { bodyId: 'earth', localPosition: { x: 3, y: 0, z: 0 }, speed: 0.5 }
  let latest
  bus.contact.on(({ localPosition, speed }) => {
    const id = flashes.spawn()
    if (id === undefined) return
    latest = id
    const row = flashes.get(id)
    row.x = localPosition.x
    row.speed = speed * contrast
  })
  let expired = 0
  function advance(row) {
    row.radius += row.speed / 60
    if (row.radius > 1) {
      expired++
      return 'remove'
    }
  }
  bus.contact.emit(contact)
  measure('contact emit + spawn + swap removal', 100000, () => {
    const previous = latest
    bus.contact.emit(contact)
    flashes.remove(previous)
  })
  assert.equal(flashes.stats().size, 1)
  for (let i = 1; i < 4096; i++) bus.contact.emit(contact)
  let sum = 0
  function sample(row) {
    sum += row.x + row.speed
  }
  measure('4096 live component reads', 1000, () => flashes.each(sample))
  assert.ok(sum >= 4096 * 12000 * 3.5)
  measure('60 Hz flash update with expiry and replenishment', 1000, () => {
    flashes.each(advance)
    for (let i = 0; i < expired; i++) bus.contact.emit(contact)
    expired = 0
  })
  for (let i = 0; i < 121; i++) flashes.each(advance)
  assert.equal(expired, 4096)
  assert.equal(flashes.stats().size, 0)
  assert.equal(flashes.stats().overflow, 0)
  bus.dispose()
  flashes.dispose()
  effects.release()
  maps.dispose()
  assert.equal(disposals, 1)
  log({ loads, disposals, maps: maps.stats(), events: bus.stats(), flashes: flashes.stats() })
}

await run()
