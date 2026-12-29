# G197 · The second bearing while coasting

OP149 · Boat `bx_99m3pgfp` · [flight warning](../../../../src/ui/index.ts)
at `a06a6475` · [controller replays](../../../../tests/surfaceSurvey.test.ts)
at `165e7aaa`. The assigned Boat started with the game at `60e8143f`.
The local task started at `50862312` with the same game sources.

## What the pilot sees

After 45°, the forecast retains **Terrain risk** or **Impact risk**.
With the survey moon selected the next step is **Return to 1× to scan**,
then **Scan at 1×**. With Saturn selected the strip says **Target this
world to scan**. The mission checks warp before selection, so the
warning also checks the current target at high warp.

Only the two ordinary coasting forecasts take this advice. Thrust
warnings, active guidance, scheduled burns and the landing controller
keep their earlier priorities. In Rate, the pilot still needs the
drift goal to know when Approach can take over. The mission board
already explains how to scan while braking. I left that split in place.

## Checks

All four new replays failed on the original code. The completed
Sandbox turn from the Mimas equator showed **Terrain risk · Check
predicted path** at 55°. The three interrupted Exploration turns
showed **Impact risk · Check periapsis** at 49.2°. The tests abort
at 88% and 92% from 30° S on Enceladus and 98% from the Mimas equator.

On the candidate the tests follow the flight log, warning and mission
in display order. They check the approach to 45°, retarget at 100×
over Mimas, continue to the impact forecast at 68°, and return to 1×.
The interrupted turns return to 1× at 49.2°. All four switch to Saturn
and back at 1× and record the second reading within five seconds.
A separate sample with 20 m clearance and 10 m/s down checks that
**Impact risk · Thrust off** still takes precedence.

All 208 tests in ten files passed on the candidate, covering surface
surveys, missions, guide and flight actions, descent warnings, heavy
descents and landing risk. All three TypeScript checks, scoped ESLint,
Prettier and the Git whitespace check passed.

These tests exercise the controllers and alert selection. G198 covers
touch layout and rendering separately. No browser or live service was
used for G197.
