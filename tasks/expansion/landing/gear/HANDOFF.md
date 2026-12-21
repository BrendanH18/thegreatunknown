# Landing gear

Implemented on `d3001cdf` and tested on Boat `bx_4afweg7n`.

## Flight integration

- Give `createLandingGear(ship, surface)` the live ship and the seeded flight
  surface. The flight owner checks site safety, coast, sphere of influence
  and approach suitability. Call `enter(body, time)` once at 1–3 m nominal
  clearance. Rapier loads on demand with a 10 s timeout.
- A `false` result from `step` leaves simulation time, ship pose and fuel
  unchanged. Wait while `preparing`. Handle a `fault` through flight recovery.
  A successful step owns one 60 Hz tick, including its fuel debit. The
  caller still owns thermal state, clock, ephemerides and presentation.
  Preserve a crash's zero integrity when applying thermal updates.
- The pilot retains throttle and attitude authority until actual pad load.
  The next ticks cut thrust for settling. Show zero throttle when
  `stats().settling` is true and during preparation, support or failure.
  The gear publishes manual hold and `ship.landed` on stable support.
  Parked ticks rotate the pose, velocity and body rates with the primary.
- Launch requires an explicit request, fuel and enough upward thrust to
  overcome weight. A refusal leaves the clock running, the ship supported
  and fuel unchanged. Once lifting, the pilot can cut thrust and fall back
  onto the pads. On an upward, unloaded crossing above 4 m minimum pad
  clearance the gear returns `true` with phase `free`. Resume orbit on the
  **next** tick. A low approach can also climb away before touchdown.
- For a validated saved flight, await
  `restoreLandingGear(ship, surface, body, time, signal)` before replacing
  the old flight. It rejects an abort or a mismatched stance and releases
  its resources. Keep the supplied ship and returned live gear together.
  Skip a second `enter`. Dispose the gear on replacement or teardown.

## Model and limits

The fixed Earth Return contact trial assumes a 1,000–10,000 km radius
and a 4 m drift corridor. Ordinary flight uses a separate Rapier world
with the same pad and hull dimensions, local pose bridge, rotating gravity
field and engine sampler. It includes gas drag. A 48 m patch samples
the actual surface at 1 m spacing and projects radial heights into local
coordinates. Earth uses the ordinary spherical datum. Drift past 8 m
recentres the mesh from the committed inertial pose. Fine terrain between
vertices is approximated by triangles.

The gear approximates shock absorption with a dissipative Rapier damping
pulse after measured compression. Initial contact fails above 2 m/s closing,
1.5 m/s slip or 12° tilt. Additional pad strikes while settling allow up
to 6 m/s closing and 4 m/s slip. A hull strike or more than 5 cm of pad
penetration ends flight. Aim for 0.4–0.7 m/s down with under 0.5 m/s drift.

Support requires 120 quiet unpowered ticks. At least half must load a
diagonal and the overall upward impulse must match effective weight within
10%. Drift stays within 10 cm. Both settling and restore require three
feet within 1.5 cm, the nearest within 1 cm, tilt at most 12°, relative speed
below 0.04 m/s and relative spin below 0.02 rad/s. Once supported, the
gear holds the actual local position and attitude at zero relative rates.
Very weak gravity can mean a long wait. At the tested Deimos site,
settling from 0.2 m/s took about 85 simulated seconds after first load.

## Evidence

The 17 focused tests in `src/physics/landingGear.test.ts` cover paid descent,
load, rotating idle, launch and a subsequent orbital burn on Moon, Earth,
Mars, Titan, Enceladus, Venus and Deimos. They also exercise cancellation,
restore, pilot corrections, sideways patch travel, returning after an engine
cut, unsafe impacts, a fractional final burn, dry launch refusal, missing
terrain and invalid controls.

A temporary Boat probe exercised 31 physical approaches with seed 1 and
the stock ship at epoch 21,074,220 s. The first ten bodies used 35° N 79° W,
0° N 0° E and 89.999° N 90° E, with respective down/east speeds of
0.55/0, 0.70/0.45 and 0.60/0.15 m/s. These were Moon, Earth, Mars, Titan,
Enceladus, Venus, Mercury, Triton, Europa and Io. Deimos used 15° N 10° E
at 0.20/0 m/s. All 31 supported, restored and cleared on full thrust.
These are contact checks independent of map eligibility and coast masking.
Final nominal gaps ranged from −0.006 to +0.043 m and tilt reached 5.61°.

| Site | Fuel to support | Fuel after restore to release | Release gap |
| --- | ---: | ---: | ---: |
| Moon, 35° N | 30.93 kg | 53.48 kg | 4.061 m |
| Earth, 35° N | 193.70 kg | 271.02 kg | 4.006 m |
| Enceladus, 35° N | 2.17 kg | 48.95 kg | 4.010 m |
| Deimos, 15° N | 0.13 kg | 48.95 kg | 4.054 m |

The final Vitest run passed all 138 tests in 11 files, including the ten
existing Earth Return flights. The full TypeScript check, scoped ESLint
with zero warnings and Prettier also passed. Reproduce on Boat with

```sh
pnpm run typecheck
pnpm exec eslint src/physics/landing*.ts --max-warnings 0
pnpm exec prettier --check src/physics/landing*.ts
pnpm exec vitest run src/physics/{landingGear,terrain,drag,surfaceSessionEngine,surfaceSession}.test.ts \
  src/ship/{localForce,pilot}.test.ts src/core/{localPose,tangent}.test.ts tests/m4-landing
```

The lead owns integration with the flight clock, map, archive, controls
and visuals, and the end-to-end review.
