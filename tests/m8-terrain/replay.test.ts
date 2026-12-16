import {
  Group,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import { expect, test } from 'vitest'
import { bodyRotation, createRandom, defaultSettings } from '../../src/core'
import type { JobPool, Session } from '../../src/core/contracts'
import { createTerrainQueue } from '../../src/core/terrainQueue'
import { arrive } from '../../src/flight/arrival'
import { terrainReplay } from '../../src/flight/terrainReplay'
import { createEphemeris } from '../../src/physics/ephemeris'
import { flightGround, flightSeeds } from '../../src/planet/flightGround'
import { createFlightTerrain } from '../../src/planet/flightTerrain'
import { DrawnCover } from '../../src/planet/ground/mesh'
import { address, centre } from '../../src/planet/ground/neighbours'
import { terrainJob } from '../../src/planet/terrain.worker'
import { sample } from '../../src/render/precision/route'
import { createSurfacePass } from '../../src/render/surfacePass'
import { solarSystem } from '../../src/universe/sol'

function sandbox(): Session {
  const tree = createEphemeris(solarSystem())
  tree.sample(0)
  const primary = tree.sources.find((s) => s.body.id === 'earth')!
  const { ship, time } = arrive(primary.body, true)
  const { session } = sample(400000)
  return {
    ...session,
    settings: defaultSettings(),
    view: 'chase',
    flight: { ...session.flight, primary, ship, time, sources: tree.sources },
  }
}

test('the finest drawn patch under the eye wins through a dissolve, on all six faces', () => {
  const cover = new DrawnCover()
  const eye = new Vector3()
  for (let face = 0; face < 6; face++) {
    centre(face, 0.31, -0.14, eye)
    cover.begin(eye)
    expect(cover.level).toBe(-1)
    cover.draw(16 * address(face, 8, 6, 3), 3)
    cover.draw(16 * address((face + 1) % 6, 8, 5, 3), 3)
    expect(cover.level).toBe(-1)
    cover.draw(16 * address(face, 2, 1, 0), 1)
    expect(cover.level).toBe(1)
    cover.draw(16 * address(face, 8, 5, 3) + 15, 3)
    cover.draw(16 * address(face, 2, 1, 0), 1)
    expect(cover.level).toBe(3)
    expect(cover.painted).toBe(5)
  }
})

test('two real worker lanes, submitted staging and both directions at the flight budget', async () => {
  const input = sandbox()
  const original = structuredClone(input.flight.ship)
  const replay = terrainReplay()
  const moon = input.flight.sources.find((s) => s.body.id === 'moon')!
  const owner = createFlightTerrain(1, createRandom(1).fork('terrain'), true)
  const source = owner.pass(moon.body)!
  // Execute the actual terrain handler locally. Only WebGPU submission
  // callbacks are driven manually. Browser paint receipts are separate.
  const lane = (): JobPool => ({
    submit: async (job) => terrainJob(job),
    dispose() {},
    stats: () => ({}),
  })
  const pool = lane(),
    queue = createTerrainQueue([pool, lane()])
  const scene = new Scene()
  const camera = new PerspectiveCamera(51, 16 / 9, 0.02, 1e14)
  const visit = createSurfacePass({ ...source, pool, queue }, scene, camera, {
    initTexture() {},
  } as unknown as WebGPURenderer)
  const globe = { root: new Group(), stats: () => ({}), dispose() {}, update() {} }
  const spin = new Quaternion()
  bodyRotation(moon.body, 0, spin)
  const up = new Vector3(-1, -0.283, -0.178).normalize()
  const groundRadius = moon.body.radius + flightGround(1).height(moon.body, up)
  const direction = up.clone().applyQuaternion(spin)
  let previous = -1,
    minimum = Infinity,
    lastCross = 0,
    finished = 0,
    staged = 0
  const levels: number[] = []
  try {
    for (let draws = 1; draws <= 800; draws++) {
      const { session, pose } = replay.prepare(input)
      expect(session.flight.primary).toBe(moon)
      expect(session.flight.ship).toBe(input.flight.ship)
      const range = pose.position.length()
      minimum = Math.min(minimum, range - groundRadius)
      expect(pose.position.dot(direction)).toBeCloseTo(range, 5)
      camera.quaternion.copy(pose.attitude)
      camera.updateMatrixWorld()
      expect(visit.begin(session, pose)).toBe(true)
      expect(visit.match(session, moon.body, moon.frame, range)).toBe(true)
      expect(visit.checkEye(up, range)).toBe(true)
      expect(visit.attach(globe, () => true)).toBe(true)
      const eye = {
        id: 'eye',
        parent: moon.frame,
        position: pose.position,
        velocity: visit.velocity,
      }
      visit.prepare(eye, moon.frame, input.flight.sources[0]!.frame, 0, 1440)
      visit.update(source.terrainBudget.upload)
      visit.end()
      expect(visit.stats().surfaceLevel).toBe(-1)
      scene.traverseVisible((node) => Reflect.apply(node.onAfterRender, node, []))
      visit.submitted()
      const stats = visit.stats()
      staged += stats.surfaceStaged
      expect(stats.surfacePainted).toBe(stats.surfaceDrawn)
      expect(stats.surfaceGpuBytes).toBeLessThanOrEqual(source.terrainBudget.gpu)
      expect(stats.surfaceUploadBytes).toBeLessThanOrEqual(source.terrainBudget.upload)
      const result = replay.submitted({
        ...stats,
        width: 2560,
        height: 1440,
        effectiveScale: 1,
        draws,
      })
      expect(result.valid).toBe(true)
      expect(result.terrainDirection).toBe(Math.sign(result.terrainLevel - previous))
      expect(result.terrainCrossing).toBe(result.terrainLevel !== previous)
      if (result.terrainCrossing) {
        levels.push(result.terrainLevel)
        lastCross = draws
      }
      previous = result.terrainLevel
      if (result.routeComplete) {
        finished = draws
        break
      }
      while (queue.stats().running) await Promise.resolve()
    }
    expect(staged).toBeGreaterThan(0)
    expect(minimum).toBeCloseTo(10, 5)
    expect(levels[0]).toBeGreaterThan(0)
    expect(levels).toContain(18)
    expect(levels.at(-1)).toBe(-1)
    expect(finished).toBeGreaterThanOrEqual(lastCross + 2)
    expect(finished).toBeGreaterThanOrEqual(387)
    expect(() => replay.prepare(input)).toThrow()
    expect(input.flight.ship).toEqual(original)
    expect(input.flight.primary.body.id).toBe('earth')
  } finally {
    visit.dispose()
    owner.dispose()
  }
  expect(scene.children).toHaveLength(0)
  expect(queue.stats()).toMatchObject({ running: 0, residentBytes: 0, outstandingBytes: 0 })
}, 30000)

test('mismatched settings, missing draws and stale callbacks cannot finish a pass', () => {
  const input = sandbox()
  const moon = input.flight.sources.find((s) => s.body.id === 'moon')!
  const stats = {
    surfaceBody: 'moon',
    surfaceSeed: flightSeeds(1)(moon.body),
    surfaceReason: 'visit',
    surfaceSubmitted: true,
    surfaceEyeClearance: 1200000,
    surfaceFailed: 0,
    surfaceMissedDraws: 0,
    surfaceGpuBytes: 0,
    surfaceTerrain: false,
    surfaceDrawn: 0,
    surfacePainted: 0,
    surfaceLevel: -1,
    width: 2560,
    height: 1440,
    effectiveScale: 1,
    draws: 1,
  }
  for (const bad of [{ preset: 'low' as const }, { scale: 0.5 }, { fov: 60 }]) {
    expect(() =>
      terrainReplay().prepare({ ...input, settings: { ...input.settings, ...bad } }),
    ).toThrow()
  }
  for (const bad of [
    { width: 1920 },
    { surfaceSeed: -1 },
    { surfaceSubmitted: false },
    { surfacePainted: 1 },
    { surfaceEyeClearance: 10 },
    { surfaceLevel: 0 },
  ]) {
    const replay = terrainReplay()
    replay.prepare(input)
    expect(replay.submitted({ ...stats, ...bad })).toMatchObject({
      valid: false,
      routeComplete: false,
    })
    expect(() => replay.prepare(input)).toThrow()
  }
  const replay = terrainReplay()
  expect(() => replay.submitted(stats)).toThrow()
  replay.prepare(input)
  expect(replay.submitted(stats).valid).toBe(true)
  replay.prepare(input)
  expect(replay.submitted(stats).valid).toBe(false)
})
