import { expect, it } from 'vitest'
import { launchQuery, readLaunch } from './flightStart'

it('carries the chosen distant system from the account briefing to flight', () => {
  for (const seed of [0, 1, 42, 0xffffffff]) {
    const start = { mode: 'unknown', seed } as const
    const query = launchQuery(start)
    expect(query.has('seed')).toBe(false)
    expect(readLaunch(query)).toEqual(start)
  }
})

it('keeps old launch links independent of shared locations and ambiguous seeds', () => {
  const read = (query: string) => readLaunch(new URLSearchParams(query))
  for (const query of ['', 'intro=1', 'mode=sol', 'mode=unknown&mode=sandbox'])
    expect(read(query)).toEqual({ mode: 'sol', seed: 1 })
  expect(read('mode=sandbox&galaxy=42')).toEqual({ mode: 'sandbox', seed: 1 })
  for (const suffix of [
    '',
    '&galaxy=-1',
    '&galaxy=4294967296',
    '&galaxy=1e2',
    '&galaxy=42&galaxy=13',
    '&galaxy=42&body=moon',
    '&seed=42&body=moon',
  ])
    expect(read('mode=unknown' + suffix)).toEqual({ mode: 'unknown', seed: 1 })
})
