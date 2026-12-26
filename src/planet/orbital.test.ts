import { expect, test, vi } from 'vitest'
import {
  BackSide,
  Data3DTexture,
  DoubleSide,
  Group,
  Mesh,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Vector3,
} from 'three/webgpu'
import { bodyRotation, createRandom, relativeState } from '../core'
import type { JobPool, Settings } from '../core/contracts'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import { createWorldFactory } from './index'
import { createAdmission, sampled } from '../render/admission'
import { circulation } from './giant'
import { orbitalDetail } from './orbitalDetail'

const system = solarSystem()
const factory = createWorldFactory({} as JobPool, createRandom(1234))
const settings = { preset: 'high' } as Settings

test('all procedural Sol bodies use one true-scale globe and release every mesh once', () => {
  for (const body of system.bodies) {
    if (body.id === 'earth') continue
    const visual = factory(body, settings)
    const { root } = visual
    new Group().add(root)
    const [sphere, shell] = root.children
    if (!(sphere instanceof Mesh)) throw Error(body.id)
    expect(sphere.geometry.parameters.radius).toBe(1)
    expect(sphere.scale.toArray()).toEqual(Array(3).fill(body.radius))
    expect(sphere.material.depthWrite).toBe(true)
    const haze = ['mars', 'venus', 'titan'].includes(body.id)
    const shelled = body.rings || body.kind === 'star' || haze
    expect(root.children.length).toBe(shelled ? 2 : 1)
    const maps = sampled(sphere.material)
    expect(maps).toHaveLength(1)
    const [detail] = maps
    if (!(detail instanceof Data3DTexture)) throw Error(body.id)
    expect(detail.image.data?.byteLength).toBe(16384)
    expect(visual.stats()).toMatchObject({ maps: 1, detailBytes: 16384 })
    const release = [
      vi.spyOn(sphere.geometry, 'dispose'),
      vi.spyOn(sphere.material, 'dispose'),
      vi.spyOn(detail, 'dispose'),
    ]
    if (shelled) {
      if (!(shell instanceof Mesh)) throw Error(body.id)
      release.push(vi.spyOn(shell.material, 'dispose'))
      expect(shell.material.depthWrite).toBe(false)
      expect(shell.material.transparent).toBe(true)
      if (body.rings) {
        expect(shell.geometry).toBeInstanceOf(RingGeometry)
        expect(shell.material.side).toBe(DoubleSide)
        expect(shell.material.forceSinglePass).toBe(true)
        const params = shell.geometry.parameters
        expect(params.innerRadius * shell.scale.x).toBeCloseTo(body.rings[0], 5)
        expect(params.outerRadius * shell.scale.x).toBeCloseTo(body.rings[1], 5)
        shell.geometry.computeBoundingBox()
        expect(shell.geometry.boundingBox.min.z).toBe(0)
        expect(shell.geometry.boundingBox.max.z).toBe(0)
        expect(shell.quaternion.angleTo(root.quaternion)).toBe(0)
        release.push(vi.spyOn(shell.geometry, 'dispose'))
      } else {
        if (haze) expect(shell.scale.x).toBeCloseTo(body.radius + body.atmosphere!.top)
        else {
          expect(body.id).toBe('sun')
          expect(sampled(shell.material)).toEqual([detail])
        }
        expect(shell.geometry).toBe(sphere.geometry)
        expect(shell.material.side).toBe(BackSide)
      }
    }
    visual.dispose()
    visual.dispose()
    expect(visual.stats()).toMatchObject({ maps: 0, detailBytes: 0 })
    expect(root.parent).toBeNull()
    expect(root.children).toHaveLength(0)
    for (const dispose of release) expect(dispose).toHaveBeenCalledOnce()
  }
})

test('body-fixed sunlight recovers orbital irradiance at different seasons and spins', () => {
  const ep = createEphemeris(system)
  const light = { position: new Vector3(), velocity: new Vector3() }
  const camera = new Vector3(1e9, 0, 0)
  for (const { body, frame } of ep.sources) {
    if (body.parentId !== 'sun' || body.id === 'earth') continue
    const visual = factory(body, settings)
    for (const time of [0, 4e6, -6e7, 1e9, 0]) {
      ep.sample(time)
      relativeState(ep.frame('sun'), frame, light)
      const flux = (149597870700 / light.position.length()) ** 2
      const q = { x: 0, y: 0, z: 0, w: 1 }
      bodyRotation(body, time, q)
      visual.root.quaternion.copy(q)
      const angle = visual.root.quaternion.clone()
      const direction = light.position.normalize().applyQuaternion(angle.clone().invert())
      const initial = direction.clone()
      visual.update(camera, direction, time)
      expect(visual.stats().flux).toBeCloseTo(flux, 10)
      expect(visual.root.quaternion.equals(angle)).toBe(true)
      expect(direction.equals(initial)).toBe(true)
      if (body.kind === 'gas') {
        const profile = circulation(body)
        expect(visual.stats().phase).toBeCloseTo((time * body.spinRate * 0.005) % (2 * Math.PI))
        expect(visual.stats().storm).toBeCloseTo(
          (profile.longitude + ((time * profile.drift) % (2 * Math.PI))) % (2 * Math.PI),
        )
      }
    }
    visual.dispose()
  }
})

test('a Low visual charges its shared volume once, then releases and rebuilds on a detail swap', () => {
  const scene = new Scene()
  const ledger = createAdmission(scene, new PerspectiveCamera())
  ledger.begin('low', 390, 844)
  ledger.finish(0)
  const sun = system.bodies.find((b) => b.id === 'sun')!
  for (const preset of ['low', 'high', 'low'] as const) {
    const visual = factory(sun, { ...settings, preset })
    scene.add(visual.root)
    expect(ledger.admit('low', false)).toBe(true)
    ledger.finish(0)
    const stats = ledger.stats()
    expect(stats.textureBytes).toBe(16384)
    expect(stats.decodedImageBytes).toBe(16384)
    expect(stats.frameUploadBytes).toBe(stats.geometryBytes + stats.textureBytes)
    expect(stats.frameUploadBytes).toBeLessThan(1048576)
    ledger.finish(0)
    expect(ledger.stats().frameUploadBytes).toBe(0)
    visual.dispose()
    ledger.finish(0)
    expect(ledger.stats()).toMatchObject({ geometryBytes: 0, textureBytes: 0, uploadMisses: 0 })
  }
  ledger.dispose()
})

test('the detail volume is body-specific, repeatable and separately owned on return', () => {
  const one = orbitalDetail('mars'),
    other = orbitalDetail('moon'),
    again = orbitalDetail('mars')
  try {
    expect(one.image.data).not.toBe(again.image.data)
    expect(one.image.data).toEqual(again.image.data)
    expect(one.image.data).not.toEqual(other.image.data)
  } finally {
    one.dispose()
    other.dispose()
    again.dispose()
  }
})

test('the ring sheet disappears exactly edge-on, leaving the globe visible', () => {
  const body = system.bodies.find((b) => b.id === 'saturn')!
  const visual = factory(body, settings)
  const [sphere, ring] = visual.root.children
  for (const z of [1, 0, -1]) {
    visual.update(new Vector3(3 * body.radius, 0, z), new Vector3(1, 0, 0.2), -1e6)
    expect(sphere?.visible).toBe(true)
    expect(ring?.visible).toBe(z !== 0)
  }
  visual.dispose()
})
