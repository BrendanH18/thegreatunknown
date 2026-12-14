import { expect, it } from 'vitest'
import type { Burn } from '../../src/core/contracts'
import { brake, seed, trim, type Marker } from './correction'
import { launch } from './correctionFlight'

const sweep = process.env.CORRECTION_SWEEP === '1'

// The comparator flies the I107 vector and rounds the new closest epoch
// to the nearest minute using the two displayed times. Restart from Sol for
// every trial, including the comparator. Never restore a saved trajectory.
function fly(departure: Burn, fixed: boolean) {
  const f = launch()
  try {
    f.depart(departure)
    const { reference, budget } = f.readings()
    const edits: { node: Burn; marker: Marker }[] = []
    const start = performance.now()
    const plan = fixed
      ? { node: seed }
      : trim(reference, budget, (node) => {
          const marker = f.read(node)
          edits.push({ node, marker })
          return marker
        })
    const solveMs = performance.now() - start
    const log = { departure, fixed, reference, budget, edits, solveMs, plan }
    if (!plan.node) return { ...log, abort: plan.abort, ...f.report() }
    const aim = f.read(plan.node)
    const corridor = (m: Marker) => m.lunarLeg && Math.abs(m.km - 6800) <= 200
    if (!aim.horizon || !f.execute(plan.node, fixed ? undefined : corridor))
      return { ...log, aim, abort: 'unsafe correction', ...f.report() }
    const flyby = f.read()
    if (!f.enter()) return { ...log, aim, flyby, abort: 'no entry by deadline', ...f.report() }

    const entry = f.readings()
    const at = performance.now()
    const marker = f.read()
    const braking = fixed
      ? {
          node: {
            time: Math.round((entry.reference + marker.seconds) / 60) * 60,
            prograde: -600,
            normal: 0,
            radial: 0,
          },
        }
      : brake(entry.reference, entry.budget, marker, entry.altitudeKm, entry.speed)
    const arrival = { ...log, aim, flyby, entry, marker, braking, brakeMs: performance.now() - at }
    if (!braking.node) return { ...arrival, abort: braking.abort, ...f.report() }
    const preview = f.read(braking.node)
    const safe = (m: Marker) => m.moonOnly && m.km >= 5000 && m.km <= 8500
    if (
      !preview.horizon ||
      (!fixed && !safe(preview)) ||
      !f.execute(braking.node, fixed ? undefined : safe)
    )
      return { ...arrival, preview, abort: 'unsafe brake', ...f.report() }
    return { ...arrival, preview, ...f.verify(), ...f.report() }
  } finally {
    f.dispose()
  }
}

function run(departure: Burn, fixed = false) {
  const result = fly(departure, fixed)
  if (sweep) console.log(JSON.stringify(result))
  expect(result.edits.length).toBeLessThanOrEqual(25)
  for (const burn of result.burns) expect(burn.error).toBeLessThanOrEqual(1e-5)
  return result
}

function radii(result: ReturnType<typeof run>) {
  if (!('terminal' in result) || !result.terminal) throw new Error('No verified orbit')
  expect(result.frame).toBe('moon')
  expect(result.events.map((e) => e.frame)).toEqual(['earth', 'moon'])
  expect(result.rails).toBeGreaterThan(100)
  expect(result.burns).toHaveLength(3)
  expect(result.fuel).toBeGreaterThan(2400)
  expect(result.endError).toBeLessThan(1)
  for (const orbit of [result.cutoff, result.terminal]) {
    expect(orbit.energy).toBeLessThan(0)
    expect(orbit.periapsis).toBeGreaterThan(1737400)
    expect(orbit.apoapsis).toBeLessThan(66242000)
  }
  return [result.terminal.periapsis, result.terminal.apoapsis!].map((r) => r / 1000)
}

const cases = [
  [-30, 3128, 0, 0],
  [0, 3128, 0, 0],
  [30, 3128, 0, 0],
  [0, 3128, 0, 50],
  [0, 3128, 50, 0],
  [0, 3123, 0, 0],
  [0, 3133, 0, 0],
  [300, 3128, 0, 0],
] as const
for (const [offset, prograde, normal, radial] of sweep ? cases : cases.slice(0, 1)) {
  it(
    'narrows the actual terminal orbit for ' + [offset, prograde, normal, radial].join(' '),
    () => {
      const departure = { time: 21079830 + offset, prograde, normal, radial }
      const result = run(departure)
      const fixed = run(departure, true)
      expect(result.burns[0]).toEqual(fixed.burns[0])
      const endpoint = radii(result)
      const before = radii(fixed)
      const error = (values: number[]) => Math.max(...values.map((r) => Math.abs(r - 6800)))
      expect(error(endpoint)).toBeLessThan(400)
      expect(error(endpoint)).toBeLessThan(error(before))
      expect(Math.abs(endpoint[1]! - endpoint[0]!)).toBeLessThan(25)
      expect(result.minimumKm).toBeGreaterThan(6400)
    },
    90000,
  )
}

it.runIf(sweep)(
  'retains unreachable and under-fuelled departures without spending another burn',
  () => {
    const departure = { time: 21079530, prograde: 3128, normal: 0, radial: 0 }
    const rejected = run(departure)
    expect(rejected).toMatchObject({ abort: 'no corridor', plan: { probes: 25 } })
    expect(rejected.burns).toHaveLength(1)
    const coast = run(departure, true)
    expect(coast).toMatchObject({ abort: 'no entry by deadline', frame: 'earth' })
    expect(coast.minimumKm).toBeGreaterThan(66000)
    const empty = run({ ...departure, time: 21079830, prograde: 5500 })
    expect(empty).toMatchObject({ abort: 'correction reserve', edits: [] })
    expect(empty.budget).toBeLessThan(700)
    expect(empty.burns).toHaveLength(1)
    const fast = { ...departure, time: 21079830, prograde: 3180 }
    expect(run(fast)).toMatchObject({ abort: 'no corridor' })
    const escape = run(fast, true)
    if (!('cutoff' in escape)) throw new Error('Missing braking trial')
    expect(escape.cutoff.energy).toBeGreaterThan(0)
    expect(escape.cutoff.apoapsis).toBeNull()
  },
  90000,
)
