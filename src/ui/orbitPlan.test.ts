import { describe, expect, it } from 'vitest'
import type { GravitySource } from '../core/contracts'
import { assess, cost, delay, edit, inspect, pathDanger, problem, uncovered } from './orbitPlan'

const point = (time: number, frameId = 'earth') => ({
  time,
  frameId,
  position: { x: 6.8e6, y: 0, z: 0 },
  velocity: { x: 0, y: 7600, z: 0 },
})
const burn = (time: number) => ({ time, prograde: 0, normal: -3, radial: 4 })

describe('Orbit planner', () => {
  const ready = { state: 'ready', reason: '', impulses: 1, guidance: null } as const
  const path = [point(0), point(30), point(30), point(90)]
  it('requires a published matching epoch, impulse count, primary and pre-burn pair', () => {
    const plan = [burn(30)]
    expect(assess(ready, path, plan, 0, 'earth').ready).toBe(true)
    expect(assess(undefined, path, plan, 0, 'earth').ready).toBe(false)
    expect(assess(ready, path, plan, 1, 'earth').ready).toBe(false)
    expect(assess(ready, path, plan, 0, 'moon').ready).toBe(false)
    expect(assess(ready, path, [burn(25)], 0, 'earth').ready).toBe(false)
    expect(assess({ ...ready, impulses: 0 }, path, plan, 0, 'earth').ready).toBe(false)
    const patch = [point(0), point(30), point(30, 'moon'), point(30, 'moon')]
    expect(assess(ready, patch, plan, 0, 'earth').ready).toBe(false)
    for (const state of ['idle', 'computing', 'error'] as const) {
      const result = assess({ ...ready, state }, path, plan, 0, 'earth')
      expect(result.ready).toBe(false)
      expect(result.forecast).toBeNull()
    }
  })
  it('keeps a partial path visible while allowing corrections beyond the old horizon', () => {
    const plan = [burn(30), burn(100)]
    const partial = { ...ready, state: 'truncated', reason: 'Surface contact' } as const
    const result = assess(partial, path, plan, 0, 'earth')
    expect(result.summary).toContain('1 of 2 burns covered · Surface contact')
    expect(result.forecast?.end).toBe(90)
    expect(result.ready).toBe(false)
    expect(assess(partial, path, [burn(30)], 0, 'earth').ready).toBe(false)
    expect(problem(edit(plan, 0, burn(40)), 0, Infinity, 10)).toBe('')
    const full = Array.from({ length: 1024 }, (_, i) => burn(i + 1))
    expect(problem(full, 0, Infinity, 6000)).toBe('')
    expect(problem([...full, burn(1025)], 0, Infinity, 6000)).toBeTruthy()
  })
  it('keeps the patch and the new primary impulse at one epoch, in array order', () => {
    const path = [point(0), point(30), point(30, 'moon'), point(30, 'moon'), point(90, 'moon')]
    expect(inspect(path, [burn(30)])).toEqual({
      safe: true,
      end: 90,
      legs: [
        { id: 'earth', first: 0, last: 1 },
        { id: 'moon', first: 2, last: 4 },
      ],
    })
    expect(inspect(path, [burn(60)])?.safe).toBe(false)
    expect(inspect(path, [])?.safe).toBe(false)
    expect(inspect(path.slice(0, 3), [burn(30)])?.safe).toBe(false)
  })
  it('guards discontinuous, empty, invalid and radial samples', () => {
    for (const path of [
      [],
      [point(0)],
      [point(0), point(1, 'moon')],
      [point(1), point(0)],
      [point(0), point(2), point(1)],
      [point(0), point(Infinity)],
    ])
      expect(inspect(path, [])).toBeNull()
    expect(inspect([point(0), { ...point(2), velocity: { x: 100, y: 0, z: 0 } }], [])?.safe).toBe(
      false,
    )
  })
  it('inserts and moves across neighbours without aliasing borrowed nodes', () => {
    const input = Object.freeze([Object.freeze(burn(15)), Object.freeze(burn(30))])
    const added = edit(input, 2, burn(20))
    expect(added.map((n) => n.time)).toEqual([15, 20, 30])
    const moved = edit(added, 0, burn(45))
    expect(moved.map((n) => n.time)).toEqual([20, 30, 45])
    expect(edit(moved, 1)).toEqual([burn(20), burn(45)])
    moved[1]!.time = 42
    expect(input[1]!.time).toBe(30)
  })
  it('checks all components, the moving clock, coverage and total ideal fuel budget', () => {
    expect(cost([burn(1), burn(2)])).toBe(10)
    expect(problem([burn(1), burn(2)], 0, 2, 10)).toBe('')
    for (const plan of [
      [burn(1)],
      [burn(4)],
      [burn(2), burn(3)],
      [burn(NaN)],
      [{ ...burn(2), normal: NaN }],
      [{ ...burn(2), prograde: Infinity }],
      [{ ...burn(2), normal: 0, radial: 0 }],
    ])
      expect(problem(plan, 1, 3, 9)).toBeTruthy()
    expect(problem([burn(2), burn(2)], 1, 3, 10)).toBe('Choose distinct future times.')
    expect(delay(235124.4)).toBe('+65:18:44')
  })
  it('keeps a covered burn ready when only a later one is beyond the forecast', () => {
    const plan = [burn(30), burn(9999)]
    const ending = (reason: string, impulses = 1) =>
      ({ ...ready, state: 'truncated', reason, impulses }) as const
    for (const limit of ['pointLimit', 'timeLimit']) {
      const result = assess(ending(limit), path, plan, 0, 'earth')
      expect(result.ready).toBe(true)
      expect(result.summary).toBe('Partial path · 1 of 2 burns covered · Forecast limit reached')
      expect(uncovered(ending(limit), 2)).toBe('Forecast ends before burn 2')
    }
    for (const reason of ['surface', 'precision']) {
      const result = assess(ending(reason), path, plan, 0, 'earth')
      expect(result.ready).toBe(false)
      expect(result.summary).not.toContain(reason)
    }
    expect(uncovered(ending('surface'), 2)).toBe('Path reaches the ground before burn 2')
    expect(assess(ending('pointLimit', 0), [point(0), point(90)], plan, 0, 'earth').ready).toBe(
      false,
    )
    expect(uncovered(ending('pointLimit', 0), 2)).toBe('Forecast ends before burn 1')
    expect(uncovered(ready, 1)).toBe('')
    const full = { ...ready, reason: 'horizon · ballistic, no drag' }
    expect(assess(full, path, [burn(30)], 0, 'earth').summary).toBe(
      'Forecast ready · 1 of 1 burns covered · ballistic, no drag',
    )
  })
  it('warns of ground and air on the path without holding up the burn', () => {
    const body = { id: 'earth', name: 'Earth', radius: 6.371e6, atmosphere: { top: 140_000 } }
    const sources = [{ body }] as unknown as GravitySource[]
    const plan = [burn(30)]
    const at = (time: number, height: number) => ({
      ...point(time),
      position: { x: 6.371e6 + height, y: 0, z: 0 },
    })
    const safe = [at(0, 400e3), at(30, 400e3), at(30, 400e3), at(90, 150e3)]
    const high = { ...ready, reason: 'horizon · ballistic, no drag' }
    expect(pathDanger(high, safe, sources)).toBe('')
    expect(assess(high, safe, plan, 0, 'earth', '').summary).toContain('Forecast ready')
    const air = [...safe, at(120, 90e3)]
    expect(pathDanger(high, air, sources)).toMatch(/^Air entry risk .*Earth/)
    const ground = { ...ready, reason: 'surface · ballistic, no drag' }
    const danger = pathDanger(ground, [...air, at(150, 0)], sources)
    expect(danger).toBe('Impact risk · Path reaches the ground on Earth')
    const result = assess(ground, [...air, at(150, 0)], plan, 0, 'earth', danger)
    expect(result.summary).toBe(danger + ' · 1 of 1 burns covered · ballistic, no drag')
    expect(result.ready).toBe(true)
    expect(pathDanger({ ...ground, state: 'computing' }, air, sources)).toBe('')
    expect(pathDanger(undefined, air, sources)).toBe('')
  })
  it('reads long delays in days', () => {
    expect(delay(359_999)).toBe('+99:59:59')
    expect(delay(9_999_999)).toBe('+115 d 17:46:39')
    expect(delay(1e308)).toBe('over 100 years')
  })
  it('says how much of the budget a plan has to leave for steering', () => {
    const plan = [{ ...burn(2), normal: 0, radial: 480 }]
    expect(problem(plan, 1, 3, 500)).toBe('')
    expect(problem(plan, 1, 3, 505, 25)).toBe('')
    expect(problem(plan, 1, 3, 500, 25)).toBe(
      'Plan exceeds available Δv · keeps 25 m/s for steering',
    )
  })
})
