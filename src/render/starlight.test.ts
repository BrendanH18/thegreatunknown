import { expect, test, vi } from 'vitest'
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { au, radius, sample } from './precision/route'
import { createLightMeter, createStarlight, visibleDisc } from './starlight'

function scene(withAir = false) {
  const sources = sample(400000).session.flight.sources.slice(0, 2)
  if (withAir) {
    const air = {
      density: 1.225,
      scaleHeight: 8500,
      top: 120000,
      pressure: 101325,
      composition: '',
    }
    const primary = sources[1]!
    sources[1] = { ...primary, body: { ...primary.body, atmosphere: air } }
  }
  const glare = createStarlight(sources[0]!.body)
  const camera = new PerspectiveCamera(51, 1.6, 0.02, au * 2)
  const sun = new Vector3(0, 0, -au)
  const earth = new Vector3(radius * 3, 0, -radius * 2)
  const lines = [{ offset: sun, glare }, { offset: earth }]
  const meter = createLightMeter()
  function draw(dt = 0, photograph = false) {
    return meter.update(camera, sources, lines, dt, photograph)
  }
  return { camera, draw, sun, glare, earth, meter }
}

test('partial, total and annular eclipses retain the visible area of the photosphere', () => {
  expect(visibleDisc(1, 1, 0)).toBe(0)
  expect(visibleDisc(1, 1, 2)).toBe(1)
  expect(visibleDisc(1, 0.5, 0)).toBe(0.75)
  expect(visibleDisc(1, 1, 1)).toBeCloseTo(1 / 3 + Math.sqrt(3) / (2 * Math.PI), 8)
  expect(visibleDisc(0.00465, 1.1, 1.1)).toBeCloseTo(0.5, 2)
  expect(visibleDisc(0.00465, 1.1, 1.10465 - 1e-12)).toBeCloseTo(1, 8)
})

test('a nearer globe masks the glow, a body behind the star cannot', () => {
  const { draw, glare, earth } = scene()
  draw()
  expect(glare.brightness).toBeCloseTo(1)
  expect(glare.mesh.visible).toBe(true)
  earth.x = radius
  draw()
  expect(glare.visible).toBeCloseTo(0.5, 2)
  earth.x = 0
  draw()
  expect(glare.mesh.visible).toBe(false)
  expect(glare.brightness).toBe(0)
  earth.z = -au * 1.1
  draw()
  expect(glare.visible).toBe(1)
  glare.dispose()
})

test('camera adaptation depends on illuminated coverage and elapsed wall time', () => {
  const { camera, earth, draw, glare, meter, sun } = scene()
  const exposed = draw()
  expect(exposed).toBeLessThan(0.25)
  camera.rotation.y = Math.PI
  const first = draw(0.1)
  expect(first).toBeGreaterThan(exposed)
  expect(first).toBeLessThan(0.5)
  expect(glare.mesh.visible).toBe(false)
  expect(draw(8)).toBeCloseTo(1, 3)
  earth.set(0, 0, radius * 1.1)
  expect(draw()).toBeLessThan(0.08)
  expect(meter.stats().brightSurface).toBeGreaterThan(0.95)
  sun.z *= -1
  expect(draw()).toBe(1)
  glare.dispose()
})

test('a rising Sun stays attenuated through the local horizontal inside the atmosphere', () => {
  const { draw, glare, earth } = scene(true)
  const r = radius + 5000
  function brightness(angle: number) {
    earth.set(Math.cos(angle) * r, 0, Math.sin(angle) * r)
    draw()
    return glare.brightness
  }
  const rising = brightness(-0.00001)
  expect(rising).toBeGreaterThan(0)
  expect(rising).toBeLessThan(0.2)
  expect(brightness(0.00001)).toBeCloseTo(rising, 3)
  expect(brightness(0.2)).toBeGreaterThan(rising)
  glare.dispose()
})

test('the lens leaves resolved stellar detail to the corona and releases its draw', () => {
  const { draw, sun, glare } = scene()
  const root = new Scene()
  root.add(glare.mesh)
  const geometry = vi.spyOn(glare.mesh.geometry, 'dispose')
  const material = vi.spyOn(glare.mesh.material, 'dispose')
  sun.z *= 0.05
  draw()
  expect(glare.mesh.visible).toBe(false)
  glare.dispose()
  expect(root.children).toHaveLength(0)
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
})

test('framing a bright photograph leaves the pilot dark-adapted on return', () => {
  const { camera, draw, glare } = scene()
  camera.rotation.y = Math.PI
  expect(draw()).toBe(1)
  camera.rotation.y = 0
  expect(draw(0, true)).toBeLessThan(0.25)
  camera.rotation.y = Math.PI
  expect(draw(0.016)).toBe(1)
  glare.dispose()
})
