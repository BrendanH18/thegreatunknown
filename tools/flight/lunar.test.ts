import { expect, it } from 'vitest'
import { difference, launch } from './lunar'

it('rejects the impulsive C404 slot, an unaffordable burn and an impossible slew before firing', () => {
  const f = launch()
  try {
    const start = structuredClone(f.ship)
    const first = { time: f.epoch + 60, prograde: 3120, normal: 0, radial: 0 }
    const missed = f.execute(first)
    expect(missed.phase).toBe('late')
    expect(missed.ignition).toBeLessThan(f.epoch)
    const costly = f.execute({ ...first, time: f.epoch + 300, prograde: 7000 })
    expect(costly.phase).toBe('fuel')
    const slew = f.execute({ ...first, time: f.epoch + 7, prograde: -100 })
    expect(slew.ignition).toBeGreaterThan(f.epoch)
    expect(slew.pointing).toBeGreaterThan(2.1)
    expect(slew.phase).toBe('late')
    expect(f.time).toBe(f.epoch)
    expect(f.ship).toEqual(start)
  } finally {
    f.dispose()
  }
})

it('aborts under thrust, retains steering and partial fuel costs, and coasts without firing again', () => {
  const f = launch()
  try {
    const cut = f.execute({ time: f.epoch + 40, prograde: 100, normal: 0, radial: 0 }, 1)
    expect(cut.phase).toBe('cancelled')
    expect(cut.kg).toBeGreaterThan(54)
    expect(cut.kg).toBeLessThan(60)
    expect(cut.error).toBeGreaterThan(85)
    const position = { ...f.ship.position }
    f.coast(f.time + 10, 100)
    expect(f.ship.fuel).toBe(cut.fuel)
    expect(f.ship.hold).toBe('manual')
    expect(difference(position, f.ship.position)).toBeGreaterThan(75000)
  } finally {
    f.dispose()
  }
})

const cases = [{ delay: 0, normal: 721 }]
if (process.env.LUNAR_SWEEP === '1')
  cases.push({ delay: -5, normal: 721 }, { delay: 5, normal: 721 }, { delay: 0, normal: 761 })

it.each(cases)(
  'flies with departure offset $delay s and correction normal $normal m/s',
  ({ delay, normal }) => {
    const start = performance.now()
    const f = launch()
    try {
      const { epoch, ship, moon } = f
      expect(ship).toMatchObject({ frameId: 'earth', dryMass: 6000, fuel: 18000 })
      const departure = { time: epoch + 5610 + delay, prograde: 3128, normal: 0, radial: 0 }
      const correction = { time: epoch + 59600, prograde: -223, normal, radial: 85 }
      const initial = f.snapshot()
      const original = initial(departure, correction)
      f.coast(departure.time - 165, 1000)
      const injection = f.execute(departure)
      expect(injection.phase).toBe('complete')
      f.coast(correction.time - 60, 100000)
      const aim = f.snapshot()
      const miss = aim()
      const corrected = aim(correction)
      // Visible range cue for trimming the plane change before execution.
      const high = aim({ ...correction, normal: 761 })
      if (normal === 721) {
        expect(corrected.closest.distance).toBeGreaterThan(5e6)
        expect(corrected.closest.distance).toBeLessThan(8e6)
        expect(high.closest.distance).toBeGreaterThan(12e6)
      }
      expect(miss.entry).toBeUndefined()
      expect(miss.closest.distance).toBeGreaterThan(moon.soi)
      expect(corrected.entry).toBeDefined()
      const change = f.execute(correction)
      expect(change.phase).toBe('complete')
      const outbound = f.snapshot()
      const flyby = outbound()
      expect(flyby.entry).toBeDefined()
      f.coast(epoch + 330000, 100000, true)
      expect(ship.frameId).toBe('moon')
      const entry = f.snapshot()
      const inbound = entry()
      expect(f.lunarOrbit().energy).toBeGreaterThan(0)
      const [warning, crossing] = f.report().events
      expect(warning).toMatchObject({ from: 'earth', to: 'earth' })
      expect(warning!.moonRange).toBeCloseTo(1.25 * moon.soi, 3)
      expect(crossing).toMatchObject({ from: 'earth', to: 'moon' })
      expect(crossing!.moonRange).toBeCloseTo(moon.soi, 3)
      expect(crossing!.time).toBe(f.time)

      // Refresh two hours before the predicted pass. Round to a minute a
      // player can enter. Only the forecast's closest marker sets the time.
      f.coast(inbound.closest.time - 7200, 10000)
      const approach = f.snapshot()
      const approachPlan = approach()
      const target = approachPlan.closest
      const brake = {
        time: Math.round(target.time / 60) * 60,
        prograde: -600,
        normal: 0,
        radial: 0,
      }
      f.coast(brake.time - 60, 1000)
      const finalPlan = f.snapshot()
      const braking = f.execute(brake)
      for (const b of [injection, change, braking]) {
        expect(b.phase).toBe('complete')
        expect(b.atNode).not.toBeNull()
        expect(b.ignitionTime).toBeCloseTo(b.ignition, 6)
        expect(b.maxPointing).toBeLessThanOrEqual(1e-7)
        expect(b.maxSpin).toBeLessThanOrEqual(1e-7)
        expect(b.error).toBeLessThanOrEqual(1e-5)
        expect(b.kg).toBeGreaterThan(b.mainKg)
        expect(b.kg - b.mainKg).toBeLessThan(5)
      }
      expect(ship.frameId).toBe('moon')
      const capture = f.lunarOrbit()
      const atCutoff = f.report()
      expect(atCutoff.bodies).toBe(33)
      expect(atCutoff.wallSeconds).toBeGreaterThan(400)

      // Repeat patched projections from saved observations with the same final
      // node time. The impulse leaves forecast position unchanged at this epoch.
      function error(path: typeof inbound) {
        const point = path.points.find((p) => p.time === brake.time && p.frameId === 'moon')
        if (!point || !braking.atNode) throw new Error('Missing lunar comparison')
        return difference(point.position, braking.atNode)
      }
      const plan = finalPlan(brake)
      for (const path of [original, miss, corrected, high, flyby, inbound, approachPlan, plan])
        expect(path.end).toBe('horizon')
      const positionErrors = {
        insertion: error(initial(departure, correction, brake)),
        outbound: error(outbound(brake)),
        entry: error(entry(brake)),
        approach: error(approach(brake)),
        armed: error(plan),
      }
      expect(positionErrors.approach).toBeLessThan(positionErrors.entry)
      expect(positionErrors.armed).toBeLessThan(5000)
      const predictedCapture = f.lunarOrbit(plan.points.findLast((p) => p.time === brake.time)!)
      expect(Math.abs(capture.periapsis - predictedCapture.periapsis)).toBeLessThan(100)
      expect(predictedCapture.apoapsis).not.toBeNull()
      expect(capture.energy).toBeLessThan(0)
      expect(capture.periapsis).toBeGreaterThan(moon.body.radius)
      expect(capture.apoapsis).not.toBeNull()
      expect(Math.abs(capture.apoapsis! - predictedCapture.apoapsis!)).toBeLessThan(1000)
      expect(capture.apoapsis!).toBeLessThan(moon.soi)
      expect(ship.fuel).toBeGreaterThan(2500)
      expect(ship.fuel).toBeCloseTo(18000 - injection.kg - change.kg - braking.kg, 6)

      // Verify the full cutoff osculating period under all-body gravity.
      const end = f.predict().points.at(-1)!
      expect(end.frameId).toBe('moon')
      expect(end.time - f.time).toBeCloseTo(capture.period!, 5)
      f.coast(end.time, 1000)
      const terminal = f.lunarOrbit()
      const final = f.report()
      const endError = difference(ship.position, end.position)
      expect(endError).toBeLessThan(normal === 761 ? 1.5e6 : 50000)
      expect(final.events).toHaveLength(2)
      expect(ship.frameId).toBe('moon')
      expect(final.clearance).toBeGreaterThan(3500000)
      expect(terminal.energy).toBeLessThan(0)
      expect(terminal.apoapsis).not.toBeNull()
      expect(terminal.apoapsis!).toBeLessThan(moon.soi)
      expect(terminal.periapsis).toBeGreaterThan(moon.body.radius)
      if (normal === 761) expect(terminal.periapsis).toBeGreaterThan(12e6)
      else expect(terminal.periapsis).toBeLessThan(8e6)
      if (process.env.LUNAR_SWEEP === '1')
        console.log(
          JSON.stringify(
            {
              delay,
              normal,
              epoch,
              soi: moon.soi,
              moonRadius: moon.body.radius,
              injection,
              change,
              braking,
              originalEntry: original.entry,
              high: high.closest,
              miss: miss.closest,
              corrected: corrected.closest,
              flyby: flyby.closest,
              projectedEntry: flyby.entry,
              entryError: crossing!.time - flyby.entry!,
              inbound: inbound.closest,
              target,
              positionErrors,
              predictedCapture,
              capture,
              atCutoff,
              terminal,
              final,
              endError,
              deltaV: ship.deltaV,
              ms: performance.now() - start,
            },
            null,
            2,
          ),
        )
    } finally {
      f.dispose()
    }
  },
  90000,
)
