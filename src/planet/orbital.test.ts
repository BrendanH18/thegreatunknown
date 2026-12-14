import { expect, test, vi } from 'vitest'
import { BackSide, DoubleSide, Group, Mesh, RingGeometry, Vector3 } from 'three/webgpu'
import { bodyRotation, createRandom, relativeState } from '../core'
import type { JobPool, Settings } from '../core/contracts'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import { createWorldFactory } from './index'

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
    expect(root.children.length).toBe(body.rings || body.kind === 'star' ? 2 : 1)
    const release = [vi.spyOn(sphere.geometry, 'dispose'), vi.spyOn(sphere.material, 'dispose')]
    if (shell instanceof Mesh) {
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
        expect(body.id).toBe('sun')
        expect(shell.geometry).toBe(sphere.geometry)
        expect(shell.material.side).toBe(BackSide)
      }
    }
    visual.dispose()
    visual.dispose()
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
        expect(visual.stats().phase).toBeCloseTo((time * body.spinRate * 0.005) % (2 * Math.PI))
      }
    }
    visual.dispose()
  }
})
