import { expect, it, vi } from 'vitest'
import {
  ACESFilmicToneMapping,
  Mesh,
  NoToneMapping,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import { createRandom } from '../../src/core'
import { targets, type ObservationContext, type Target } from '../../src/observatory/contracts'
import { open } from '../../src/observatory/worlds'
import { createVoyage } from '../../src/universe'
import { createObservationIndex } from '../../src/universe/observationIndex'
import { starsJob } from '../../src/universe/stars.worker'

const home = { x: 0, y: 0, zoom: 1, alternate: false, seconds: 0 }

async function survey(target: Target) {
  const life = new AbortController()
  const { signal } = life
  const { id, seed } = target
  const voyage = await createVoyage(
    'sandbox',
    seed,
    createRandom(seed),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    signal,
  )
  const index = createObservationIndex(voyage, seed, signal)
  const page = await index.page({ kind: 'exact', id })
  const proof = await index.select(page.rows[0]!, 0)
  const render = vi.fn<(scene: Scene, camera: PerspectiveCamera) => void>()
  const renderer = {
    render,
    domElement: { width: 1280, height: 800 },
    toneMapping: NoToneMapping,
    toneMappingExposure: 0.37,
  } as unknown as WebGPURenderer
  const context: ObservationContext = {
    target,
    proof,
    // Only the live browser run streams the catalogue.
    voyage: { ...voyage, sample: async () => [] },
    signal,
    renderer,
    settings: { reducedMotion: false, palette: 'standard', preset: 'high' },
    check() {
      signal.throwIfAborted()
      if (!index.isCurrent(proof)) throw Error('Stale observation')
    },
  }
  return { context, render, life, index }
}

for (const target of [targets[3], targets[4], targets[5]]) {
  it(target.name + ' uses its exact survey and releases the scene on retarget', async () => {
    const { context, render, life } = await survey(target)
    const { renderer, proof } = context
    try {
      expect(proof).toMatchObject({
        display: 'anomaly',
        finding: { id: target.id, kind: target.key, seed: target.seed },
        progression: false,
        arrival: null,
      })
      const instrument = await open(context)
      expect(!!instrument.moving).toBe(target.key !== 'rogue')
      if (target.key === 'rogue') {
        expect(instrument.caption).toMatch(/altimeter/)
        expect(instrument.alternateCaption).toContain('34 K')
      }
      if (target.key === 'ring') expect(instrument.caption).toContain('90%')
      instrument.draw(home)
      const [scene, camera] = render.mock.calls[0]!
      const released = vi.fn()
      for (const object of scene.children) {
        expect(object).toBeInstanceOf(Mesh)
        if (object instanceof Mesh) {
          object.geometry.addEventListener('dispose', released)
          object.material.addEventListener('dispose', released)
        }
      }
      expect(scene.children).toHaveLength(3)
      const projection = camera.projectionMatrix.clone()
      const orientation = camera.quaternion.clone()
      instrument.draw({ ...home, x: 0.25, y: 0.25, zoom: 2, seconds: 5, alternate: true })
      expect(camera.projectionMatrix.elements[0]).toBeCloseTo(2 * projection.elements[0])
      expect(camera.projectionMatrix.elements[8]).toBeGreaterThan(projection.elements[8])
      expect(camera.projectionMatrix.elements[9]).toBeGreaterThan(projection.elements[9])
      if (target.key === 'ocean') expect(camera.quaternion.equals(orientation)).toBe(false)
      instrument.draw(home)
      expect(camera.projectionMatrix.equals(projection)).toBe(true)
      expect(camera.quaternion.equals(orientation)).toBe(true)
      render.mockImplementationOnce(() => {
        expect(renderer.toneMapping).toBe(ACESFilmicToneMapping)
        throw Error('Interrupted draw')
      })
      expect(() => instrument.draw(home)).toThrow('Interrupted draw')
      expect(renderer.toneMapping).toBe(NoToneMapping)
      expect(renderer.toneMappingExposure).toBe(0.37)
      life.abort()
      instrument.dispose()
      expect(released).toHaveBeenCalledTimes(6)
      expect(scene.children).toHaveLength(0)
      expect(() => instrument.draw(home)).toThrow()
    } finally {
      life.abort()
    }
  })
}

it('rejects the wrong world and a selection replaced during the sky read', async () => {
  const { context, index, life, render } = await survey(targets[3])
  try {
    await expect(open({ ...context, target: targets[5] })).rejects.toThrow(/verified world/)
    context.voyage.sample = async () => {
      await index.page({ kind: 'exact', id: targets[5].id })
      return []
    }
    await expect(open(context)).rejects.toThrow('Stale observation')
    expect(render).not.toHaveBeenCalled()
  } finally {
    life.abort()
  }
})
