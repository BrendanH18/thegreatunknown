import { expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { createRandom } from '../core'
import { createVoyage } from '../universe'
import { starsJob } from '../universe/stars.worker'
import { createEphemeris } from '../physics'
import { bands, createAnomaly, observe } from './anomaly'

const sigma = 5.670374419e-8
async function sandbox(seed: number) {
  const v = await createVoyage(
    'sandbox',
    seed,
    createRandom(seed),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    new AbortController().signal,
  )
  // No network for the framing tests. The browser proof uses the full sky.
  return { ...v, sample: async () => [] }
}

for (const kind of ['ocean', 'ring', 'rogue'] as const)
  it(kind + ' retains survey authority and energy across the body frame', async () => {
    const v = await sandbox(kind === 'ring' ? 1 : 0)
    const life = new AbortController()
    try {
      const m = await observe(v, kind, life.signal)
      const { body, f, system } = m
      expect(f.kind).toBe(kind)
      const snapshot = JSON.stringify(system)
      expect(await v.body(f.id, life.signal)).toEqual(kind === 'ocean' ? body : null)
      if (f.kind === 'rogue') {
        const s = m.at(0)
        expect(s.flux).toBe(0)
        expect(s.sun.length()).toBe(0)
        expect(s.centre.toArray()).toEqual([f.position.x, f.position.y, f.position.z])
        expect(sigma * (f.surfaceK ** 4 - 81)).toBeCloseTo(f.geothermal, 12)
        expect(() => m.at(1)).toThrow(/epoch/)
      } else {
        const star = system.bodies[0]!,
          tree = createEphemeris(system)
        const year = 2 * Math.PI * Math.sqrt(f.a ** 3 / (star.mu + body.mu))
        const first = m.at(0).sun.clone()
        for (let i = 0; i <= 32; i++) {
          const time = (year * i) / 32
          const { sun, rotation, flux, melt } = m.at(time)
          tree.sample(time)
          const r = new Vector3().copy(tree.frame(body.id).position)
          expect(
            sun.clone().applyQuaternion(rotation).distanceTo(r.clone().normalize().negate()),
          ).toBeLessThan(1e-12)
          expect(
            Math.abs((sigma * star.temperature ** 4 * (star.radius / r.length()) ** 2) / flux - 1),
          ).toBeLessThan(0.001)
          if (f.kind === 'ocean') {
            expect(sun.angleTo(first)).toBeLessThan(0.01)
            expect(melt).toBeGreaterThanOrEqual(f.hot.meltCos)
            expect(melt).toBeLessThanOrEqual(f.cold.meltCos)
            expect(
              ((0.7 * flux * (0.75 / 4 + 0.25 * melt) + f.tidal) / (0.61 * sigma)) ** 0.25,
            ).toBeCloseTo(273.15, 9)
          } else {
            expect(
              new Vector3(0, 0, 1).applyQuaternion(rotation).distanceTo(body.pole),
            ).toBeLessThan(1e-12)
            expect(f.inner).toBeCloseTo(1.35 * body.radius, 5)
            expect(f.outer).toBeLessThan(Math.min(f.roche, f.limit))
          }
        }
      }
      const view = createAnomaly(m, life.signal)
      const camera = new PerspectiveCamera()
      const update = () => view.update(0, new Vector3(0, 0, body.radius * 2), camera)
      update()
      const { irradianceRGB, instrument } = view.stats()
      expect(instrument).toBe(false)
      if (kind === 'rogue') {
        expect(irradianceRGB).toEqual([0, 0, 0])
        view.update(0, new Vector3(0, 0, body.radius * 2), camera, 'altimeter')
        expect(view.stats().instrument).toBe(true)
        update()
        expect(view.stats().instrument).toBe(false)
      } else {
        expect(irradianceRGB).toEqual(
          bands(system.bodies[0]!.temperature)
            .multiplyScalar(m.at(0).flux / 1361)
            .toArray(),
        )
        expect(() => view.update(0, new Vector3(), camera, 'altimeter')).toThrow(/rogue/)
      }
      expect(() => view.update(0, new Vector3(), camera)).toThrow(/eye/)
      life.abort()
      expect(update).toThrow(/Retired/)
      expect(() => createAnomaly(m, life.signal)).toThrow()
      view.dispose()
      expect(view.stats().geometryBytes).toBe(0)
      expect(JSON.stringify(system)).toBe(snapshot)
    } finally {
      v.dispose()
    }
  })

it('rejects wrong seed and aborts a pending survey without retiring the voyage', async () => {
  const v = await sandbox(1)
  const a = new AbortController()
  try {
    await expect(observe(v, 'ocean', a.signal)).rejects.toThrow(/seed/)
    const request = observe({ ...v, cell: () => new Promise(() => {}) }, 'ring', a.signal)
    a.abort()
    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
    expect((await v.cell(44, -2, 1)).length).toBeGreaterThan(0)
  } finally {
    v.dispose()
  }
})

it('keeps the visible deficit of cool stars', () => {
  expect(bands(5772).toArray()).toEqual([1, 1, 1])
  const { x, y, z } = bands(2927)
  expect(x).toBeLessThan(0.4)
  expect(x).toBeGreaterThan(y)
  expect(y).toBeGreaterThan(z)
  expect(bands(34.1).length()).toBeLessThan(1e-100)
})
