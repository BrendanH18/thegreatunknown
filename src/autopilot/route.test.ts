import { expect, it } from 'vitest'
import { createEphemeris } from '../physics'
import { solarSystem } from '../universe'
import { sourceOf } from './orbits'
import { hopBetween } from './route'
import { firstHop } from './transfer'

const tree = createEphemeris(solarSystem())
const at = (id: string) => sourceOf(tree, id)

it.each([
  ['earth', 'moon', 'child'],
  ['moon', 'earth', 'parent'],
  ['earth', 'mars', 'sibling'],
  ['io', 'callisto', 'sibling'],
  // From a path around the Sun a planet is a child like any moon.
  ['sun', 'mars', 'child'],
  ['moon', 'mars', null],
  ['earth', 'io', null],
  ['earth', 'earth', null],
  ['earth', 'sun', null],
] as const)('classifies %s to %s as %s', (from, to, hop) => {
  expect(hopBetween(at(from), at(to))).toBe(hop)
})

it.each([
  ['earth', 'io', 'jupiter'],
  ['moon', 'mars', 'earth'],
  ['moon', 'titan', 'earth'],
  ['io', 'earth', 'jupiter'],
  ['io', 'titan', 'jupiter'],
  ['sun', 'titan', 'saturn'],
] as const)('starts the way from %s to %s at %s', (from, to, first) => {
  const step = firstHop(tree.sources, at(from), at(to))
  expect(step?.body.id).toBe(first)
  expect(hopBetween(at(from), step!)).not.toBeNull()
})

it('reaches every planet and moon by repeated first hops', () => {
  const worlds = tree.sources.filter(({ body }) => body.kind !== 'star')
  for (const from of worlds)
    for (const to of worlds) {
      let here = from
      let hops = 0
      while (here !== to && hops++ < 5) {
        const next = hopBetween(here, to) ? to : firstHop(tree.sources, here, to)!
        expect(hopBetween(here, next), here.body.id + ' to ' + next.body.id).not.toBeNull()
        here = next
      }
      expect(here.body.id, from.body.id + ' to ' + to.body.id).toBe(to.body.id)
      expect(hops).toBeLessThanOrEqual(3)
    }
})
