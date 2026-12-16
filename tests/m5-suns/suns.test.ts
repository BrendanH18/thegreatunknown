import { expect, test } from 'vitest'
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { sample } from '../../src/render/precision/route'
import { bodyTint } from '../../src/render/skyColour'
import { createViewport } from '../../src/render/viewport'

test('the same balanced stellar spectrum is warm, white or cool without recolouring Sol', () => {
  const { body } = sample(400000).session.flight.sources[0]!
  const tint = (temperature: number) => bodyTint({ ...body, id: 'generated', temperature })
  expect(bodyTint({ ...body, temperature: 5772 })).toBe(body.color)
  expect(tint(3000) >> 16).toBeGreaterThan(tint(3000) & 255)
  expect(tint(6600)).toBe(0xffffff)
  expect(tint(10000) >> 16).toBeLessThan(tint(10000) & 255)
})

test('a companion outside the far plane follows its current bearing without moving the frame', () => {
  const { session, pose } = sample(400000)
  const { flight } = session
  const star = flight.sources[0]!
  const position = new Vector3(0, 0, -2e14)
  const frame = { ...star.frame, id: 'wide', parent: star.frame, position }
  const body = { ...star.body, id: frame.id, parentId: star.body.id, temperature: 4200 }
  const sources = [star, flight.primary, { ...star, frame, body }]
  const camera = new PerspectiveCamera(50, 1, 0.02, 1e14)
  const scene = new Scene()
  const view = createViewport(scene, camera, () => {
    throw Error('Expected point representations only')
  })
  const eye = { ...pose, frame: star.frame, position: new Vector3(0, 0, 1e13) }
  eye.attitude = { x: 0, y: 0, z: 0, w: 1 }
  for (const x of [-1e13, 1e13]) {
    position.x = x
    view.update({ ...session, flight: { ...flight, sources } }, eye, 540)
    const disc = scene.getObjectByName('Disc wide')!
    expect(disc.visible).toBe(true)
    expect(disc.position.length()).toBeLessThan(camera.far)
    expect(disc.position.x / disc.position.z).toBeCloseTo(x / -2.1e14, 10)
    expect(position.z).toBe(-2e14)
  }
  view.dispose()
  expect(scene.children).toHaveLength(0)
})
