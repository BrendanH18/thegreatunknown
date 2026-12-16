import { Group, PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createRandom } from '../core'
import type { Body, JobPool, Session } from '../core/contracts'
import { createTerrainQueue } from '../core/terrainQueue'
import { detailBytes } from '../planet/ground/material'
import { tileLength } from '../planet/ground/tile'
import { createTerrainView, terrainBudget } from '../planet/ground/view'
import { sample } from './precision/route'
import { createViewport } from './viewport'

function setup() {
  const { session, pose } = sample(10)
  const { flight } = session
  const earth = flight.primary
  const body = { ...earth.body, id: 'moon' }
  const primary = { ...earth, body, frame: { ...earth.frame, id: body.id } }
  const parent = { ...pose.frame, parent: primary.frame }
  const position = new Vector3().copy(pose.position)
  const camera = { ...pose, frame: parent, position }
  const settings = { ...session.settings, preset: 'low' as const }
  const ship = { ...flight.ship, velocity: new Vector3(10, 20, 30) }
  const scene = new Scene()
  const replies: ((data: Float64Array) => void)[] = []
  const lane = (): JobPool => ({
    submit: vi.fn(() => new Promise<Float64Array>((resolve) => replies.push(resolve))),
    stats: () => ({}),
    dispose: vi.fn(),
  })
  const pool = lane(),
    other = lane(),
    queue = createTerrainQueue([pool, other])
  const initTexture = vi.fn()
  const gpu = { initTexture } as unknown as WebGPURenderer
  const prior = { geometryBytes: 0, textureBytes: 0, targetBytes: 0, frameUploadBytes: 0 }
  const visual = () => ({
    root: new Group(),
    stats: () => ({ status: 'ready' }),
    update: vi.fn(),
    dispose: vi.fn(),
  })
  const globes: ReturnType<typeof visual>[] = []
  const factory = (b: Body) => {
    const v = visual()
    if (b === body) globes.push(v)
    return v
  }
  const speed = new Vector3()
  const renderer = createViewport(
    scene,
    new PerspectiveCamera(),
    factory,
    undefined,
    undefined,
    gpu,
    undefined,
    {
      body,
      seed: 1106,
      generation: 8,
      random: createRandom(1106),
      pool,
      queue,
      terrainBudget,
      detailBytes,
      ground: { height: () => 0 },
      incumbent: () => prior,
      createTerrainView(...args) {
        const v = createTerrainView(...args)
        return {
          ...v,
          update(s) {
            speed.copy(s.observer.velocity)
            v.update(s)
          },
        }
      },
    },
  )
  function draw(time = 0, current: Session['flight']['primary'] = primary, ack = true) {
    const sources = [flight.sources[0]!, primary]
    const submit = renderer.update(
      { ...session, settings, flight: { ...flight, primary: current, ship, sources, time } },
      camera,
      360,
    )
    if (submit && ack) renderer.submitted()
    return renderer.stats()
  }
  return {
    renderer,
    draw,
    position,
    speed,
    prior,
    pool,
    other,
    queue,
    replies,
    globes,
    primary,
    initTexture,
    scene,
  }
}

test('two writers drain after primary replacement, even with the same id and a cold observer', async () => {
  const { draw, renderer, pool, other, globes, primary, replies, position, speed, queue } = setup()
  expect(draw()).toMatchObject({
    surfaceWorkers: 2,
    surfaceGeneration: 8,
    surfaceHold: true,
    surfaceReliefHold: true,
    collisionEligible: false,
    surfaceReservedBytes: terrainBudget.gpu,
  })
  expect(pool.submit).toHaveBeenCalledOnce()
  expect(other.submit).toHaveBeenCalledOnce()
  position.x += 3
  expect(draw(0.5, primary, false)).toMatchObject({ surfaceSubmitted: false })
  expect(speed.toArray()).toEqual([16, 20, 30])
  expect(globes[0]!.update).toHaveBeenCalledTimes(2)
  expect(draw(1)).toMatchObject({ surfaceMissedDraws: 1 })
  queue.suspend(true)
  expect(draw(2)).toMatchObject({ surfaceReason: 'suspended', surfaceSubmitted: false })
  queue.suspend(false)
  expect(draw(3, { ...primary, body: { ...primary.body } })).toMatchObject({
    surfaceReason: 'primary',
    surfaceReservedBytes: 0,
    surfaceDetached: 2,
    surfaceOutstandingBytes: 2 * (tileLength * 8 + 80),
    surfaceReady: false,
  })
  expect(globes[0]!.dispose).toHaveBeenCalledOnce()
  for (const reply of replies) reply(new Float64Array(tileLength))
  await Promise.resolve()
  expect(renderer.stats()).toMatchObject({
    surfaceDiscarded: 2,
    surfaceCpuReserveBytes: 0,
    surfaceDecodedBytes: 0,
  })
  expect(draw(4)).toMatchObject({ surfaceVisits: 2, surfaceWorkers: 2 })
  renderer.dispose()
  renderer.dispose()
  expect(pool.dispose).not.toHaveBeenCalled()
  expect(other.dispose).not.toHaveBeenCalled()
  expect(renderer.stats()).toMatchObject({
    resourceBytes: 0,
    surfaceDisposed: true,
    surfaceHold: true,
  })
  expect(renderer.stats().surfaceOutstandingBytes).toBeGreaterThan(0)
})

test('the incumbent and writes constrain admission and retries preserve the admitted globe', () => {
  const { draw, prior, renderer, globes, initTexture } = setup()
  prior.geometryBytes = 18 * 1024 * 1024
  const refused = draw()
  expect(refused).toMatchObject({
    surfaceReason: 'capacity',
    surfaceVisits: 0,
    surfaceReady: false,
    surfaceReservedBytes: 0,
  })
  expect(globes[0]!.root.visible).toBe(true)
  prior.geometryBytes = 0
  prior.frameUploadBytes = 800000
  const staged = draw()
  expect(staged).toMatchObject({
    surfaceVisits: 1,
    surfaceUploadBytes: 0,
    frameUploadBytes: 800000,
    surfaceMissedFrames: 1,
  })
  expect(initTexture).not.toHaveBeenCalled()
  prior.frameUploadBytes = 0
  const accepted = draw()
  expect(accepted).toMatchObject({
    surfaceVisits: 1,
    surfaceUploadBytes: detailBytes,
    frameUploadBytes: detailBytes,
  })
  expect(accepted.geometryBytes + accepted.textureBytes).toBe(
    refused.geometryBytes + refused.textureBytes - 18 * 1024 * 1024 + terrainBudget.gpu,
  )
  prior.targetBytes = 48 * 1024 * 1024
  expect(draw()).toMatchObject({
    surfaceReason: 'pressure',
    surfaceHold: true,
    surfaceSubmitted: false,
  })
  expect(globes).toHaveLength(1)
  expect(globes[0]!.dispose).not.toHaveBeenCalled()
  renderer.dispose()
  expect(globes[0]!.dispose).toHaveBeenCalledOnce()
})
