# G50 · Manual Moon course in WebKit

> **Later changes**
> The ignition frame shows the earlier warning before a reward is earned.
> The [current warning](../lead/survey-before.png) says Autosave paused
> until there is a reward at risk.

Boat `bx_72sfnfxt` ran the production game through `2eb6e106` on the
prepared `28e6e9c2` checkout. The HTML and test log carry that checkout's
build stamp. Linux WebKit used software WebGL2 at 900 × 600, DPR 1,
Low, render scale 0.5. The test used the real clock and keyboard and
pointer controls. Only the pilot's time warp accelerated the coasts.

Open `/play?mode=sol` and choose **Skip lesson**. This control was still
visible on the direct launch. An initial probe expecting it to be hidden
failed, so the test retains the original click. Scan and collect Earth
dust, select the Moon and open Orbit. At each suggestion, use **Moon
course → Fill draft → Add burn**. Check the offered coast and execution
button, then return to flight and raise warp manually. At the 1× alert,
reopen Orbit and choose **Execute next burn**. Repeat for each burn.

The test now distinguishes these two button labels. It checks all three
velocity components again at review. For a rounded T+ it verifies both
the displayed milliseconds and the accessible description, then adds the
exact delay under **Flight model and units** to the pause time. The sum
must still equal the originally proposed epoch exactly.

For example, the [correction](correction-review.png) showed ≈ 57.213 s.
The pause at 21133762.7874778 s plus 57.21252220124006 s gave 21133820 s.
The [departure ignition](departure-ignition.png) shows the engine firing
at 1× and the warning about reloading before rewards can be saved.

## Completed flight

| Burn | Epoch (s from J2000 TDB) | Ignition countdown (s) | Duration (s) | Fuel after cutoff (kg) |
| --- | ---: | ---: | ---: | ---: |
| Depart Earth | 21079830 | 40.0 | 224.1 | 5813 |
| Correct approach | 21133820 | 39.5 | 34.3 | 3942 |
| Brake at Moon | 21377100 | 39.8 | 23.2 | 2675 |
| Lower periapsis | 21405659 | 39.9 | 8.8 | 2194 |

All four burns finished with 0.000 m/s remaining and zero throttle.
The unbound lunar approach became a 6779 × 8080 km orbit measured from
the centre. The [sample pass](low.png) brought periapsis down to 2035 km.
At 753.1 km altitude the survey earned 6 data. Collection was
[refused at 752.9 km](too-high.png) and [paid at 375.5 km](sample.png).
Another attempt reported that the Moon had already been sampled.

**Flights → New & saved flights → Export Exploration · Earth** produced
the verified browser slot's revision 58, version 7. The Moon was both
primary and target. The plan was empty. Earth and Moon samples, 10 data,
4 resources and 2194.43 kg of fuel were in the export. The position and
velocity gave negative orbital energy and a periapsis altitude of 297.20 km.

## Checks and limits

`pnpm build` passed with Vite's large chunk warning. Type checking,
focused ESLint and Prettier passed on the updated test. An SSH run lost
its channel after capture. The complete detached rerun of
`pnpm exec playwright test -c tests/m6-moon/playwright.config.ts --project=flight`
passed in 8.5 minutes with no browser errors. All five captures are from
that run. No gameplay files changed. This covers guest autosave and export.
Reload, account sync, native Safari and touch controls were outside this run.
