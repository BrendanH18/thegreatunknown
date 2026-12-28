# G172 · Settling on a diagonal on Mars

The [ordinary landing mesh](../../../../src/physics/landingContact.ts)
now uses Rapier's `FIX_INTERNAL_EDGES`. Adjacent triangles contribute to
the contact normals so a round foot can roll past an internal mesh edge.
The ship still has to bring a third foot near the surface and pass the
two-second load and motion checks. No change to terrain heights, impact
limits, saved poses, controls, interfaces or the separate Earth Return rig.

## OP113 replay

On Boat `bx_v2zubxq5` at `569d311a`, the seed 1 Sandbox pilot started at
−20.205171955749393°, 163.43553895130754° with 4.110228648455814 m of
clearance. The hover budget was 42.01722345231101 s using surface gravity
and engine level 3. The pilot chose East −1 m/s, Zero rates at 3.1 s
and Settle at 11.4 s. These are elapsed times at 60 Hz. The probe read
the cues every six ticks and allowed three seconds per tap.

Before the change the ship was still settling at 150 s. Pads 0 and 3
carried its weight. The other two hovered about 20 and 48 mm above the
mesh. The same pilot reached support at 33.7 s with the correction,
or 34.4 s using the rounded 42.017 s budget. Both retained 103.4 kg
and full integrity. The account footprint check and live gear restore
accepted both poses with three nearby feet. After ten seconds on the
restored gear without fuel use, 29 full-throttle ticks cleared 4.17 m
and left 79.47 kg. These were in-memory checks without browser or
account I/O. G173 owns the separate saved-flight journey.

## Physics checks

The [gear tests](../../../../src/physics/landingGear.test.ts) start just
above the actual touchdown patch after the sideways flight. A gentle
drop stayed in contact past the test limit on the base and reached
support after 934 ticks with the correction. Both validators reject
the two-pad pose even with its velocities zeroed. The final stance
permits powered departure. A 3 m/s drop still destroys the ship.

In a separate Boat probe the gentle drop settled and launched at all
four quarter turns, covering both diagonals. In 24 paired approaches on
Earth, Mars, the Moon, Venus, Io and Titan, each build supported, restored
and launched all 12 gentle arrivals. All six hard drops and six excessive
sideways approaches crashed on both builds.

An artificial, exactly symmetric saddle at the equator with height
`−0.003 × east × north` in metres held only two pads for the full 150 s
probe. There is no timeout that converts a balanced pair into support.
The correction resolves the reported Mars flight without guaranteeing
that every possible surface will allow a landing.

## Verification

All 333 tests in 22 suites passed, as did scoped formatting and lint,
all three TypeScript checks and the production bundle. Vite warned
about chunks above 500 kB. The Pi checkout at `444f15a4` differs from
the Boat base only by the assignment card. Both code blobs matched
the tested files. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run src/physics/landingGear.test.ts tests/landingJourney.test.ts tests/landingReserve.test.ts tests/landingBraking.test.ts tests/roughRecovery.test.ts tests/surfaceSurvey.test.ts tests/descentWarnings.test.ts src/ship/landingPilot.test.ts src/planet/landingMap.test.ts tests/landingSite.test.ts tests/landingRefusal.test.ts tests/practiceApproach.test.ts tests/atmosphericDescent.test.ts tests/heavyDescent.test.ts tests/panelDescent.test.ts src/ui/landingRisk.test.ts src/physics/contact.test.ts tests/m4-landing tests/m4-ascent tests/archiveTransfer.test.ts --reporter=dot
node_modules/.bin/prettier --check src/physics/landingGear.test.ts src/physics/landingContact.ts
node_modules/.bin/eslint src/physics/landingGear.test.ts src/physics/landingContact.ts --max-warnings 0
pnpm run typecheck
pnpm run bundle
```
