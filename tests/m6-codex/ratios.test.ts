import { expect, it } from 'vitest'
import { createProgression, indexRecords } from '../../src/game'
import { earthRatios } from '../../src/ui/fieldPlate'
import { solarSystem } from '../../src/universe'

const { bodies } = solarSystem()
const records = indexRecords({
  ...createProgression('sol', 1).journal,
  discoveries: bodies.map(({ id }, time) => ({ bodyId: id, name: id, first: true, time })),
  data: bodies.length * 4 + 2, // The Moon pays 6.
})
const earth = bodies.find((b) => b.id === 'earth')!

it('compares all Sol models with the flight Earth using unrounded SI values', () => {
  for (const body of bodies) {
    const model = records.entry(body.id, { body })!.discovery!.body!
    const ratio = earthRatios(model)
    const r = body.radius / earth.radius
    const gm = body.mu / earth.mu
    expect(ratio.radius).toBe(r)
    expect(ratio.gravity).toBeCloseTo(gm / r ** 2, 10)
    expect(ratio.escape).toBeCloseTo(Math.sqrt(gm / r), 10)
    if (body === earth) expect(ratio).toEqual({ radius: 1, gravity: 1, escape: 1 })
  }
})

it('keeps missing mean-radius quantities unknown instead of substituting Earth', () => {
  const missing = (radius: number, mu: number) =>
    records.entry('earth', { body: { ...earth, radius, mu } })!.discovery!.body!
  expect(earthRatios(missing(earth.radius, NaN))).toEqual({
    radius: 1,
    gravity: null,
    escape: null,
  })
  expect(earthRatios(missing(0, earth.mu))).toEqual({ radius: null, gravity: null, escape: null })
})
