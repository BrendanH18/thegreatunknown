import { Group, PerspectiveCamera, Scene, Vector3, type WebGPURenderer } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createRandom } from '../core'
import type { Body, JobPool, Session } from '../core/contracts'
import { limits } from '../core/runtime/residency'
import { createTerrainQueue } from '../core/terrainQueue'
import { detailBytes } from '../planet/ground/material'
import { tileLength } from '../planet/ground/tile'
import { createTerrainView, terrainBudget } from '../planet/ground/view'
import { sample } from './precision/route'
import { createReservations, type GraphicsTicket } from './reservations'
import { createSky } from './sky'
import { createSurfacePass, type SurfacePass } from './surfacePass'
import { createViewport } from './viewport'

function setup(ticket?: GraphicsTicket) {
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
  const pass: SurfacePass = {
    body,
    seed: 1106,
    generation: 8,
    random: createRandom(1106),
    pool,
    queue,
    terrainBudget,
    detailBytes,
    ground: { height: () => 0 },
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
  }
  const select = vi.fn((candidate: Body) => ({ ...pass, body: candidate }))
  const renderer = createViewport(
    scene,
    new PerspectiveCamera(),
    factory,
    undefined,
    undefined,
    gpu,
    undefined,
    ticket ? select : { ...pass, incumbent: () => prior },
    ticket,
  )
  function draw(time = 0, current: Session['flight']['primary'] = primary, ack = true) {
    const sources = [flight.sources[0]!, ticket ? current : primary]
    const submit = renderer.update(
      { ...session, settings, flight: { ...flight, primary: current, ship, sources, time } },
      camera,
      360,
    )
    if (submit && ack) renderer.submitted()
    return renderer.stats()
  }
  return {
    pass,
    gpu,
    renderer,
    select,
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

test('switching between chase and cockpit adds no false arm speed', () => {
  const { pass, gpu } = setup()
  const { session, pose } = sample(10)
  const visit = createSurfacePass(pass, new Scene(), new PerspectiveCamera(), gpu)
  const position = new Vector3().copy(pose.position)
  const ship = { ...session.flight.ship, velocity: new Vector3(10, 20, 30) }
  let time = 0
  function speed(view: Session['view'], shift: number) {
    position.x += shift
    time += 0.5
    const flight = { ...session.flight, ship, time }
    visit.begin({ ...session, view, flight }, { ...pose, position })
    return visit.velocity.toArray()
  }
  expect(speed('chase', 40)).toEqual([10, 20, 30])
  expect(speed('chase', 3)).toEqual([16, 20, 30])
  expect(speed('cockpit', -43)).toEqual([10, 20, 30])
  expect(speed('cockpit', 3)).toEqual([16, 20, 30])
  expect(speed('chase', 40)).toEqual([10, 20, 30])
  visit.dispose()
})

test('the incumbent and writes constrain admission and retries preserve the admitted globe', () => {
  const { draw, prior, renderer, globes, initTexture } = setup()
  const occupied = limits.low.geometry - (terrainBudget.gpu - detailBytes) + 1
  prior.geometryBytes = occupied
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
    refused.geometryBytes + refused.textureBytes - occupied + terrainBudget.gpu,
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

test('a late star publication fits a busy Low visit across two frames without a refusal loop', () => {
  const { scene, draw, renderer, prior, initTexture } = setup()
  draw()
  const sky = createSky(scene, createRandom(3))
  const eye = new Vector3()
  const camera = new PerspectiveCamera()
  sky.update(eye, camera, 360, 0)
  draw()
  sky.setStars([
    {
      id: 'star',
      name: '',
      position: new Vector3(0, 0, -1e17),
      temperature: 5500,
      mass: 1,
      absoluteMagnitude: 0,
      spectralClass: '',
    },
  ])
  sky.update(eye, camera, 360, 0)
  const total = sky.stats().skyUploadBytes
  // Simulate the measured first Low cockpit transfer coinciding with
  // a late catalogue. Reserve the usual 64 KiB for the rest of the pass.
  prior.frameUploadBytes = 445260
  const limit = limits.low.upload - 65536
  expect(prior.frameUploadBytes + total).toBeGreaterThan(limit)
  initTexture.mockClear()
  const first = draw()
  expect(first).toMatchObject({ surfaceReason: 'prewarm', surfaceSubmitted: false })
  expect(first.stagedDataBytes).toBeGreaterThan(0)
  expect(first.frameUploadBytes).toBe(prior.frameUploadBytes + first.stagedDataBytes)
  expect(first.frameUploadBytes).toBeLessThanOrEqual(limit)
  expect(
    initTexture.mock.calls.reduce((bytes, [map]) => bytes + map.image.data.byteLength, 0),
  ).toBe(first.stagedDataBytes)
  sky.update(eye, camera, 360, 0)
  const second = draw()
  expect(second).toMatchObject({ surfaceReason: 'visit', surfaceSubmitted: true })
  expect(second.frameUploadBytes).toBe(prior.frameUploadBytes + total - first.stagedDataBytes)
  expect(second.frameUploadBytes).toBeLessThanOrEqual(limit)
  expect(draw().frameUploadBytes).toBe(prior.frameUploadBytes)
  sky.dispose()
  renderer.dispose()
})

test('flight admission waits for promotion and hands one queue between primary bodies', async () => {
  const ledger = createReservations()
  function reserve() {
    const result = ledger.reserve('low')
    if (!result.ok) throw Error(result.reason)
    result.ticket.bind()
    return result.ticket
  }
  const old = reserve()
  old.presented(true)
  expect(old.adopt().ok).toBe(true)
  const ticket = reserve()
  const { renderer, draw, select, globes, replies, queue, primary, position } = setup(ticket)
  draw()
  ticket.presented(renderer.ready(primary.body.id))
  expect(ticket.adopt().ok).toBe(true)
  draw()
  expect(select).not.toHaveBeenCalled()
  expect(queue.stats().submitted).toBe(0)
  old.retire(Promise.resolve())
  await old.done
  expect(ticket.promote().ok).toBe(true)
  expect(draw()).toMatchObject({ surfaceWorkers: 2, surfaceVisits: 1 })
  expect(renderer.retentionDue()).toBe(false)
  expect(draw()).toMatchObject({ surfaceVisits: 1 })
  expect(select).toHaveBeenCalledOnce()
  const second = { ...primary, body: { ...primary.body, id: 'ice', kind: 'ice' as const } }
  const moved = { ...second, frame: { ...primary.frame, id: second.body.id } }
  expect(draw(1, moved)).toMatchObject({ surfaceBody: 'ice', surfaceDetached: 2 })
  expect(globes[0]!.dispose).toHaveBeenCalledOnce()
  expect(queue.stats().submitted).toBe(2)
  position.set(1e8, 0, 0)
  expect(draw(2, moved)).not.toHaveProperty('surfaceBody')
  for (const reply of replies) reply(new Float64Array(tileLength))
  await Promise.resolve()
  expect(queue.stats()).toMatchObject({ discarded: 2, running: 0, residentBytes: 0 })
  expect(renderer.retentionDue()).toBe(false)
  renderer.dispose()
  ticket.retire(Promise.resolve())
  await ticket.done
  expect(ledger.stats().devices).toBe(0)
})

test('a clipped chase eye clears the relief without moving the supplied pose', () => {
  const { renderer, draw, position } = setup()
  position.set(-12, 0, -16)
  expect(draw()).toMatchObject({ surfaceSubmitted: false, surfaceReason: 'eye' })
  renderer.dispose()

  const result = createReservations().reserve('low')
  if (!result.ok) throw Error(result.reason)
  const { ticket } = result
  ticket.bind()
  ticket.presented(true)
  expect(ticket.adopt().ok).toBe(true)
  const live = setup(ticket)
  live.position.copy(position)
  const frame = live.draw()
  expect(frame.surfaceEyeClearance).toBeGreaterThan(0)
  expect(frame.surfaceSubmitted).toBe(true)
  expect(live.position).toEqual(position)
  live.renderer.dispose()
  ticket.retire(Promise.resolve())
})
