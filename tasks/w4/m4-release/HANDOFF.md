# M4 · Guided departure

Source `3a3c3ab89685e7711299de25416250866dbc8f9d` on `82554ad1`. Integrate with
W6's supported launch and transfer of `step(hold?: AirFrame)`. W8 displays
the latest accepted tick per slice and provides restart/close at completion.

At the published 5 m exit choose `coast` (one unpowered second) or `ascent`.
The latter freezes at step 60. Only `hover` on that picture, followed by
publication of `continuing`, buys another 29 seconds. A camera change or
pause cancels pending consent. Motion stays at 60 Hz within the caller's
slice. Both endpoints freeze the final reading with no further simulation.

## Boat checks

In a disposable checkout of the source above, apply the changes from
`82554ad1` to W6 `4bc0c42003784e3f4fb13f6782b0263a489935d6` and release
`10f2deb1caaed0ec067d9010688fb12f6063972c`. W4 files were unchanged.

```sh
sfw pnpm install --frozen-lockfile
files="tools/flight/air-link/index.ts tools/flight/pilot-release/mission.ts tools/physics/air-resume/index.ts tools/flight/return-guidance/index.ts tests/m4-ascent"
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint --max-warnings 0 $files
pnpm run typecheck
sfw pnpm exec vitest run --no-file-parallelism tests/m4-ascent src/flight/entry.test.ts src/physics/drag.test.ts --reporter=verbose
```

All passed. 37 tests in 9.52 s including 4.27 s ascent and 3.79 s coast
from orbit. Earlier foundation type errors cleared with the release
changes. The first density assertion compared against endpoint altitude.
It now uses the midpoint of the accepted interval sampled for heating.

With W6 `2bf701ffddf2a5b6e76245fa5254d5b8c8318539`, a logging copy of
the two mission tests measured a 5.004 m exit with 4,746.17 kg of fuel.
Ascent had 4,722.62 kg after one second. Step 1,800 reached 20.023 m
pad clearance, 0.040 m/s relative speed, 998.33 K and 4,065.62 kg.
Coast retained all fuel and ended at −5.05 m/s vertical speed. These are
fresh-route observations. Tests use matching display receipts without a
renderer. Browser playback and full gates belong to release integration.
Logs remain on the W4 snapshot under `~/m4-w4/{combined,totals}.log`.

## R1 · Terrain collision

W4 source `d28288154e7bf3319ef028bea27c8a885132bbb7` from `19f6b24f`. Pair
with W5 `54c9df7971a62fef02d2947c40b15624d94a5315` and W1
`f2faea5464a964341c32e719de8a060101bbf4cf`. Both flight steppers and
both forecast paths use the visit seed. Earth, gas and stars keep their
original radii. The existing open-space save restriction remains in force.

The encounter reader skips analytic height above 1.25 times W5's maximum
relief. Arcs that can enter the envelope sample in time order, accounting
for spin, then bisect the first detected crossing. The minimum sample
spacing is about 4 m on large worlds and scales down on small moons.
Arbitrarily narrow grazing contacts can escape this finite sampling.
Collision still stops ordinary flight. This adds no landing controller.

On replacement Boat `bx_958myym6`, use a disposable checkout of the W4
source. Apply the two diffs from `19f6b24f` to the W1 and W5 pins above.
Each paired file was checked against its Git blob. Commands in Bash

```sh
sfw pnpm install --frozen-lockfile
files=(src/flight/{play,journeyOrbit}.ts src/physics/{encounter,stepper,forecastArc,terrain.test}.ts)
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
pnpm run typecheck
sfw pnpm exec vitest run --no-file-parallelism src/physics/{terrain,stepper,forecast,prediction,orbitCost}.test.ts src/flight/{journeyOrbit,ticks,entry}.test.ts src/ship/lunarApproach.test.ts tools/flight/lunar.test.ts tests/m4-ascent tests/m4-landing tests/m4-worlds/flightTerrain.test.ts tests/m4-return/maps.test.ts src/render/surfacePass.test.ts
```

All checks passed, including 154 tests in 17 files in 23.64 s. The
seed-1 lunar fixture crosses a ridge over 600 m high in a 400 m orbit
with both endpoints clear. Both forecasts match the first live crossing.
Numerical and analytic descents hit all six kinds, including rocky heights
above and below mean radius. The three-burn lunar forecast and 100,000×
Earth and Moon coasts made zero terrain queries. The latter retained
the sphere controls' step counts and states. Return, hover, lunar flight,
viewport and saved-flight regressions passed. See `~/m4-terrain/final.log`.
The lead owns browser verification and full release gates.
