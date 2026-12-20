import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ACESFilmicToneMapping,
  Data3DTexture,
  Mesh,
  NoToneMapping,
  type OrthographicCamera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import { createRandom } from '../../src/core/random'
import { sampled } from '../../src/render/admission'
import { targets, type ObservationContext, type Target } from '../../src/observatory/contracts'
import { open as pulsar } from '../../src/observatory/pulsar'
import { open as sol } from '../../src/observatory/sol'
import { createObservationIndex } from '../../src/universe/observationIndex'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

afterEach(() => vi.unstubAllGlobals())

const initial = { seconds: 0, alternate: false, x: 0, y: 0, zoom: 1 }

async function observe(target: Target) {
  const controller = new AbortController()
  const { signal } = controller
  const bytes = readFileSync('public/catalogue/hyg-4.4.bin')
  vi.stubGlobal('fetch', async () => new Response(Uint8Array.from(bytes)))
  const voyage = await createVoyage(
    'sandbox',
    0,
    createRandom(0),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    signal,
  )
  const index = createObservationIndex(voyage, 0, signal)
  const proof =
    target.key === 'pulsar'
      ? await index.select((await index.page({ kind: 'exact', id: target.id })).rows[0]!, 0)
      : null
  const render = vi.fn<(scene: Scene, camera: OrthographicCamera) => void>()
  const renderer = {
    render,
    domElement: { width: 390, height: 844 },
    toneMapping: NoToneMapping,
    toneMappingExposure: 3,
  }
  const context: ObservationContext = {
    target,
    proof,
    voyage,
    renderer: renderer as unknown as WebGPURenderer,
    settings: { preset: 'medium', palette: 'standard', reducedMotion: true },
    signal,
    check() {
      signal.throwIfAborted()
      if (proof && !index.isCurrent(proof)) throw Error('Expired proof')
    },
  }
  return { controller, context, renderer, index }
}

for (const target of [targets[2], targets[6], targets[7]]) {
  it(`draws ${target.name} from Sandbox 0, restores exposure on failure and releases once`, async () => {
    const { controller, context, renderer } = await observe(target)
    const open = target.key === 'pulsar' ? pulsar : sol
    try {
      const instrument = await open(context)
      expect(instrument.moving).toBe(true)
      const releases: Array<ReturnType<typeof vi.fn>> = []
      renderer.render.mockImplementationOnce((scene, camera) => {
        expect(renderer.toneMapping).toBe(ACESFilmicToneMapping)
        expect(renderer.toneMappingExposure).toBe(1)
        expect((camera.right - camera.left) / (camera.top - camera.bottom)).toBeCloseTo(390 / 844)
        scene.traverse((object) => {
          if (object instanceof Mesh) {
            const fields = target.key === 'pulsar' ? [] : sampled(object.material)
            for (const map of fields) {
              expect(map).toBeInstanceOf(Data3DTexture)
              if (map instanceof Data3DTexture) expect(map.image.data?.byteLength).toBe(16384)
            }
            for (const resource of [object.geometry, object.material, ...fields]) {
              const released = vi.fn()
              resource.addEventListener('dispose', released)
              releases.push(released)
            }
          }
        })
      })
      instrument.draw(initial)
      const [scene, camera] = renderer.render.mock.calls[0]!
      const width = camera.right - camera.left
      instrument.draw({ ...initial, seconds: 5, alternate: true, x: 0.5, zoom: 2 })
      expect(camera.right - camera.left).toBeCloseTo(width / 2)
      expect(camera.right + camera.left).toBeGreaterThan(0)
      renderer.render.mockImplementationOnce(() => {
        throw Error('Device failed')
      })
      expect(() => instrument.draw(initial)).toThrow('Device failed')
      expect(renderer.toneMapping).toBe(NoToneMapping)
      expect(renderer.toneMappingExposure).toBe(3)
      controller.abort()
      instrument.dispose()
      expect(releases).toHaveLength(target.key === 'jupiter' ? 5 : target.key === 'sun' ? 3 : 2)
      for (const released of releases) expect(released).toHaveBeenCalledOnce()
      expect(scene.children).toHaveLength(0)
      expect(() => instrument.draw(initial)).toThrow()
      await expect(open(context)).rejects.toThrow()
    } finally {
      controller.abort()
    }
  })
}

it('uses the verified, refused selection only while its index still owns it', async () => {
  const { context, controller, index } = await observe(targets[2])
  try {
    const { proof } = context
    if (!proof || !('route' in proof)) throw Error('Missing pulsar proof')
    expect(proof.route.blocked).toBe('Swept beam crosses arrival band')
    expect(proof.route.arrival).toBeNull()
    expect(proof.route.observation).toBeNull()
    const model = await pulsar(context)
    const ms = (2000 * Math.PI) / proof.route.system.bodies[0]!.spinRate
    expect(model.caption).toContain(ms.toFixed(1) + ' ms per turn · shown in 16 s')
    expect(model.caption).toContain('arrival refused')
    await expect(pulsar({ ...context, proof: null })).rejects.toThrow()
    await expect(sol({ ...context, target: targets[7] })).rejects.toThrow()
    await index.page({ kind: 'exact', id: targets[0].id })
    expect(() => model.draw(initial)).toThrow('Expired proof')
    await expect(pulsar(context)).rejects.toThrow('Expired proof')
  } finally {
    controller.abort()
  }
})
