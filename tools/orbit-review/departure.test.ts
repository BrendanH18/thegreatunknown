import { expect, it } from 'vitest'
import { createDynamics } from '../../src/physics'
import { capture, departure, epoch } from '../../src/physics/lunar.fixture'
import { solarSystem } from '../../src/universe'
import { inspect } from '../../src/ui/orbitPlan'
import { timeAt, unfold } from '../../src/ui/orbitPlot'

it('keeps W4 departure outside Earth across the 65° plane change and resets at lunar SOI', () => {
  const system = solarSystem()
  const earth = system.bodies.find((body) => body.id === 'earth')!
  const dynamics = createDynamics(system, { height: () => 0 })
  try {
    const { points } = dynamics.predict(departure, 'earth', epoch, 'moon', capture)
    const { legs } = inspect(points, capture)!
    expect(legs.map((l) => l.id)).toEqual(['earth', 'moon'])
    for (const leg of legs) {
      const { vertices } = unfold(points, leg, -0.5)
      for (const [i, v] of vertices.entries()) {
        const { x, y, z } = points[leg.first + i]!.position
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(Math.hypot(x, y, z), 5)
        const a = vertices[i - 1]
        if (!a) continue
        const p = points[leg.first + i - 1]!.position
        expect((v.x * a.x + v.y * a.y) / (v.radius * a.radius)).toBeCloseTo(
          (x * p.x + y * p.y + z * p.z) / (v.radius * a.radius),
          11,
        )
        if (v.time === a.time) expect([v.x, v.y]).toEqual([a.x, a.y])
      }
      if (leg.id === 'earth') {
        for (const [seconds, km] of [
          [809, 8752],
          [1507, 12267],
        ] as const) {
          const sample = vertices.find((v) => Math.round(v.time - epoch) === seconds)!
          expect(Math.round(Math.hypot(sample.x, sample.y) / 1000)).toBe(km)
          expect(timeAt(vertices, sample.x, sample.y, epoch + 60)).toBeCloseTo(sample.time, 5)
        }
        // Check the stroke between every pair too, including the parking orbit.
        for (let i = 1; i < vertices.length; i++) {
          const a = vertices[i - 1]!,
            b = vertices[i]!
          const dx = b.x - a.x,
            dy = b.y - a.y
          const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1)))
          expect(Math.hypot(a.x + t * dx, a.y + t * dy)).toBeGreaterThan(earth.radius)
        }
      }
    }
  } finally {
    dynamics.dispose()
  }
})

it('chooses the nearer time on overlapping revolutions without crossing an impulse', () => {
  const vectors = [0, 1, 2, 3, 4, 4, 5].map((i) => ({
    position: { x: Math.cos((i * Math.PI) / 2), y: Math.sin((i * Math.PI) / 2), z: 0 },
    velocity: { x: 0, y: 0, z: 1 },
    time: 100 * i,
    frameId: 'earth',
  }))
  const { vertices } = unfold(vectors, { first: 0, last: 6, id: 'earth' }, 0)
  expect(timeAt(vertices, 0.5, -0.5, 60)).toBeCloseTo(50)
  expect(timeAt(vertices, 0.5, -0.5, 420)).toBeCloseTo(450)
})
