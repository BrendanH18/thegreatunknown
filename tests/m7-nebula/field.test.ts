import { afterEach, expect, it, vi } from 'vitest'
import { Vector3 } from 'three/webgpu'
import type { Job } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { targets } from '../../src/observatory/contracts'
import { station, starlight } from '../../src/observatory/nebulaField'
import { createNebulaWindow } from '../../src/universe/nebulaWindow'
import { raster, type Field } from '../../src/universe/nebulaWindowField'
import { loadNebulae } from '../../src/universe/nebulae'
import { createObservationIndex } from '../../src/universe/observationIndex'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

// Vitest supplies no module workers. Use the production field integrator and
// cell generator here and exercise the actual worker transports in journey.mjs.
class Raster {
  onmessage?: (e: { data: Float32Array }) => void
  postMessage(field: Field) {
    queueMicrotask(() => this.onmessage?.({ data: raster(field) }))
  }
  terminate() {}
}
afterEach(() => vi.unstubAllGlobals())

async function select(signal: AbortSignal) {
  vi.stubGlobal('Worker', Raster)
  const jobs = { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose() {} }
  const voyage = await createVoyage('sandbox', 0, createRandom(0), jobs, signal)
  const index = createObservationIndex(voyage, 0, signal)
  const { rows } = await index.page({ kind: 'exact', id: targets[1].id })
  const proof = await index.select(rows[0]!, 0)
  if (!('cloud' in proof)) throw Error('Expected emission nebula')
  const { cloud } = proof
  const frame = station(cloud)
  return { voyage, cloud, frame, window: createNebulaWindow(voyage) }
}

it('frames the authentic ionizing star from inside its shell and keeps the dark ridge in front of distant stars', async () => {
  const life = new AbortController()
  const { voyage, cloud, frame, window } = await select(life.signal)
  try {
    const { eye, host } = frame
    expect(eye.distanceTo(cloud.centre)).toBeLessThan(cloud.radius)
    expect(host.clone().applyQuaternion(frame.orientation.clone().invert()).z).toBeLessThan(-0.9)
    const packet = await window.request(eye)
    expect(packet.sources).toContainEqual(cloud)
    const sightlines = (await loadNebulae(voyage, eye)).view(eye)
    const ridge = new Vector3().subVectors(cloud.dust[6]!.position, eye).normalize()
    const clear = { ...sightlines.trace(host) }
    const dark = sightlines.trace(ridge)
    expect(dark.tauV).toBeGreaterThan(1)
    expect(clear.tauV).toBeLessThan(0.01)
    expect(clear.alpha / clear.beta).toBeCloseTo(2.86, 2)
    expect(dark.alpha / dark.beta).toBeGreaterThan(clear.alpha / clear.beta)
    const cell = await voyage.cell(-4, 29, -4)
    const star = cell.find((s) => s.id === cloud.sourceId)!
    const behind = {
      ...star,
      id: 'test',
      position: eye.clone().addScaledVector(ridge, packet.range),
    }
    const { rays } = starlight(packet, [star, behind], cloud)
    expect(new Vector3().fromArray(rays).distanceTo(host)).toBeLessThan(1e-6)
    const clearFlux =
      10 ** (-0.4 * star.absoluteMagnitude) * (3.085677581491367e17 / packet.range) ** 2
    expect(rays[7]! / clearFlux).toBeCloseTo(dark.transmissionV, 5)
    expect(() => starlight(packet, [behind], cloud)).toThrow('Missing ionizing star')
  } finally {
    window.dispose()
    life.abort()
  }
})

it('withdraws an interrupted packet and reproduces both hydrogen lines and the dust columns on retry', async () => {
  const life = new AbortController()
  const { window, frame, cloud } = await select(life.signal)
  try {
    const canceled = new AbortController()
    const old = window.request(frame.eye, canceled.signal)
    canceled.abort()
    const retry = window.request(frame.eye)
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    const packet = await retry
    const again = await window.request(frame.eye)
    expect(again.data.every((v, i) => v === packet.data[i])).toBe(true)
    expect(again.sources).toEqual(packet.sources)
    // Hα, Hβ, visual extinction and transmission towards one point in the sky.
    const texel = (d: Vector3) => {
      const x = Math.floor((0.5 + Math.atan2(d.y, d.x) / (2 * Math.PI)) * packet.width)
      const y = Math.floor((0.5 + Math.asin(d.z) / Math.PI) * packet.height)
      return packet.data.subarray(4 * (y * packet.width + x)) as ArrayLike<number>
    }
    const clear = texel(frame.host)
    const ridge = texel(new Vector3().subVectors(cloud.dust[6]!.position, frame.eye).normalize())
    expect(clear[0]! / clear[1]!).toBeCloseTo(2.86, 1)
    expect(clear[2]).toBeLessThan(0.01)
    expect(ridge[2]).toBeGreaterThan(1)
    expect(ridge[3]).toBeCloseTo(Math.exp(-ridge[2]!), 5)
    expect(window.stats()).toMatchObject({ completed: 2, interrupted: 1, reads: 0, active: false })
  } finally {
    window.dispose()
    life.abort()
  }
  expect(window.stats()).toMatchObject({ disposed: true, worker: false, cells: 0 })
})
