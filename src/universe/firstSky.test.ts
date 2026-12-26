import { afterEach, it, expect, vi } from 'vitest'
import { Scene, PerspectiveCamera, Vector3 } from 'three/webgpu'
import type { Voyage } from '../core/contracts'
import { createFirstSky } from './firstSky'
import { solarSystem } from './sol'
import { setBytes } from '../render/deepSkySet'

// Two emitters for ownership tests. The browser probe uses the complete
// observed catalogue, workers, depth selection and submitted draws.
const sol = solarSystem().star
const ran = { ...sol, id: 'hyg/16496', position: { x: 1e17, y: 1e16, z: 0 } }
const catalogue = [
  sol,
  ran,
  ...Array.from({ length: 4047 }, (_, i) => ({ ...sol, id: 'hyg/' + (i + 1), temperature: 0 })),
]
const home = new Vector3(1e11, 0, 0)
const away = new Vector3().copy(ran.position).add(home)
afterEach(() => vi.unstubAllGlobals())

function setup() {
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: { data: Float32Array }) => void
      postMessage() {
        const data = new Float32Array(512 * 256 * 4)
        for (let i = 3; i < data.length; i += 4) data[i] = 1
        queueMicrotask(() => this.onmessage?.({ data }))
      }
      terminate() {}
    },
  )
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    life = new AbortController()
  const sample = vi.fn<Voyage['sample']>(async () => [ran])
  const read = vi.fn(async () => catalogue)
  // This borrower has no powers to jump, write a journal or advance flight time.
  const voyage = {
    authority: { generatorVersion: 1, seed: 0 },
    cell: async () => [],
    catalogue: read,
    sample,
  } as unknown as Voyage
  const sky = createFirstSky(scene, voyage, life.signal)
  const step = (eye = home, id = 'sun') => sky.update(eye, id, camera, 360, 0)
  const ready = () =>
    vi.waitFor(() => expect(sky.stats().prepared).toBe(true), { interval: 15, timeout: 8000 })
  async function publish(eye = home, id = 'sun') {
    if (sky.stats().stage < 0) await ready()
    for (let i = 0; i < 4; i++) {
      expect(step(eye, id)).toBe(false)
      expect(sky.stats().stage).toBe(i)
      const uploads = scene.children.filter((m) => m.visible)
      expect(uploads.map((m) => m.name)).toEqual(['Prewarm sky'])
      Reflect.apply(uploads[0]!.onAfterRender, uploads[0], [])
    }
    expect(step(eye, id)).toBe(true)
  }
  return { scene, life, sky, step, sample, read, ready, publish }
}

it('keeps the original image until a matching arrival and requires four new submissions', async () => {
  const { scene, sky, step, ready, sample, read, publish, life } = setup()
  expect(sky.review(away, ran.id)).toBeUndefined()
  step()
  await publish()
  const old = scene.children.slice()
  const shown = () => scene.children.filter((m) => m.visible).map((m) => m.name)
  expect(shown()).toEqual(['Galactic continuum and hydrogen', 'Extincted stars'])
  const p = away.clone()
  const close = sky.review(p, ran.id)!
  p.setScalar(0)
  await ready()
  expect(step()).toBe(true)
  expect(scene.children).toEqual(old)
  expect(shown()).toHaveLength(2)
  expect(sky.stats()).toMatchObject({
    primary: 'sun',
    review: ran.id,
    publications: 1,
    textureBytes: setBytes,
    uploadBytes: 0,
  })
  expect(step(away, ran.id)).toBe(false)
  close()
  expect(old.every((m) => m.parent === null)).toBe(true)
  await publish(away, ran.id)
  expect(sample).toHaveBeenCalledTimes(2)
  expect(read).toHaveBeenCalledOnce()
  expect(sky.stats()).toMatchObject({ adopted: 1, primary: ran.id, publications: 2, review: null })
  life.abort()
  expect(scene.children).toHaveLength(0)
  expect(sky.stats()).toMatchObject({ ready: false, cpuArrayBudgetBytes: 0 })
})

it('drops a late reply even after returning to the same choice and ignores obsolete closes', async () => {
  const { sky, step, publish, sample, life } = setup()
  step()
  await publish()
  let release!: () => void
  sample.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve([])
      }),
  )
  const first = sky.review(away, ran.id)!
  await vi.waitFor(() => expect(release).toBeDefined())
  const stale = sky.review(away, 'other')!
  const last = sky.review(away, ran.id)!
  first()
  stale()
  expect(sample.mock.calls[1]![2]!.aborted).toBe(true)
  expect(step(away, ran.id)).toBe(false)
  last()
  release()
  await publish(away, ran.id)
  expect(sample).toHaveBeenCalledTimes(3)
  expect(sky.stats()).toMatchObject({ discarded: 2, adopted: 1, publications: 2, failed: 0 })
  life.abort()
})

it('rejects coordinate mismatches, drift, hide and loss during submission', async () => {
  const { sky, step, publish, ready, scene, life } = setup()
  step()
  await publish()
  sky.review(away, ran.id)
  await ready()
  const shifted = away.clone()
  shifted.x += 4096
  expect(step(shifted, ran.id)).toBe(false)
  expect(sky.stats()).toMatchObject({ adopted: 0, discarded: 1, pending: true })
  await publish(shifted, ran.id)
  expect(sky.review(home, 'sun')).toBeDefined()
  expect(sky.stats()).toMatchObject({ review: 'sun', discarded: 1 })
  shifted.y += sky.stats().refreshRadius * 0.6
  expect(step(shifted, ran.id)).toBe(true)
  expect(sky.stats()).toMatchObject({ review: null, discarded: 2 })
  sky.hide()
  expect(scene.children).toHaveLength(0)
  step()
  await ready()
  step()
  expect(sky.stats().stage).toBe(0)
  expect(scene.children.filter((m) => m.visible).map((m) => m.name)).toEqual(['Prewarm sky'])
  life.abort()
  expect(scene.children).toHaveLength(0)
  expect(step()).toBe(false)
})

it('keeps an incumbent through failed evidence and clears on a nonfinite observer', async () => {
  const { step, sky, publish, sample, scene, life } = setup()
  step()
  await publish()
  sample.mockRejectedValueOnce(Error('lost sample'))
  sky.review(away, ran.id)
  await vi.waitFor(() => expect(sky.stats().failed).toBe(1))
  expect(step()).toBe(true)
  expect(sky.stats()).toMatchObject({ review: null, publications: 1, error: 'Error: lost sample' })
  expect(step(new Vector3(NaN, 0, 0))).toBe(false)
  expect(scene.children).toHaveLength(0)
  expect(sky.stats()).toMatchObject({ ready: false, primary: '', textureBytes: 0 })
  life.abort()
})

it('coalesces a fleeting choice, expires an unconfirmed field and refuses a different primary', async () => {
  const { step, sky, publish, life } = setup()
  step()
  await publish()
  vi.useFakeTimers()
  try {
    const close = sky.review(away, ran.id)!
    vi.advanceTimersByTime(149)
    close()
    expect(sky.stats().galaxy.revision).toBe(1)
    sky.review(away, ran.id)
    vi.advanceTimersByTime(12000)
    expect(sky.stats()).toMatchObject({ review: null, ready: true, discarded: 2 })
    sky.review(away, ran.id)
    expect(step(away, 'hyg/21368')).toBe(false)
    expect(sky.stats()).toMatchObject({ adopted: 0, discarded: 3 })
  } finally {
    vi.useRealTimers()
    life.abort()
  }
})
