import { describe, expect, it } from 'vitest'
import { assess, cost, delay, edit, inspect, problem } from './orbitPlan'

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
})
