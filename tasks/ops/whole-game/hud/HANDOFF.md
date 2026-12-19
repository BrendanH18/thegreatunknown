# Flight HUD · December 19

These measurements isolate the HUD changes on top of `c9b0e492`. The application still reports that
source revision in both builds. The boot modules are `boot-3StYZ_Py.js` before and
`boot-D1vnqL0G.js` after. The earlier `1d4c8030` build used `boot-BSktVUMb.js`. All runs used the
existing dependencies in Boat `bx_c7vpwjp7`. The four runtime files and the new browser regression
match the corresponding files in the combined `03cfce53` commit. The following timings predate that
integration.

## What changed

- Ignition, cutoff and changing the camera publish in the first HUD update that receives the new
  state. Movement between nonzero throttle levels retains the 100 ms interval. Pause and returning
  from a panel already bypassed that interval.
- The HUD updates digits on the existing text node. Replacing the children had invalidated styles
  and notified the modal input observer during every powered sample. Empty fields still clear
  completely. Entry warnings, mission announcements and the live guidance heading keep their
  original publication paths.
- The HUD reuses its discovery index and the current target's sample status. Progression replaces
  the corresponding arrays on discovery, rename and collection. Weak identity checks detect
  replacement, even with the same counts. Changing target invalidates the sample lookup. Future
  same-length, in-place mutations would need to invalidate this cache too. The HUD keeps no borrowed
  session alive.

## Ordinary flight

The [probe](measure.mjs) runs production code through Vite preview in Chromium 160.0.8195.19 on
Linux with SwiftShader WebGL2, Low at scale 1 and 960 × 600. It warms for three seconds after
activation, then flies with keyboard input and the ordinary clock. Times run from trusted key
delivery to the mutation observer seeing the new HUD reading. They exclude the automation wait and
do not measure presentation on the monitor.

Three fresh browsers per build gave 24 measurements for each action. The combined row pools all 72
measurements. Times are medians in milliseconds except for the final row.

| Action         | 1d4c8030 | c9b0e492 | HUD candidate |
| -------------- | -------: | -------: | ------------: |
| Ignite         |   211.47 |    62.96 |          7.28 |
| Cut            |   165.21 |    68.09 |          7.83 |
| Camera         |   164.35 |    63.10 |          8.06 |
| All three      |   169.11 |    64.04 |          7.82 |
| All three, p95 |   316.10 |    95.61 |         17.09 |

The median fell by a factor of 8.2 from `c9b0e492`. The earlier build also had a different render
schedule. This comparison cannot establish a whole-game or GPU speedup.

Each run includes four seconds at full throttle in chase and four in cockpit. The Chromium
performance counters cover the entire page. The last two rows give medians over six windows of each
build.

| Powered flight                       | 1d4c8030 | c9b0e492 | HUD candidate |
| ------------------------------------ | -------: | -------: | ------------: |
| Fuel updates in 24 seconds           |       54 |      218 |           218 |
| Fuel text node replacements          |       54 |      218 |             0 |
| Style recalculations                 |       54 |      217 |             0 |
| Style and layout ms per fuel update  |    1.015 |    0.892 |         0.341 |
| Main thread task ms per four seconds |    48.96 |   311.37 |        289.65 |

The older build did less main thread work while the graphics queue stalled. The two recent builds
had the same number of fuel updates. The change reduced style and layout time per update by 62%.
Layout still runs.

The three pause and resume pairs per build gave medians of 12.600 → 9.785 ms and 9.410 → 4.130 ms
respectively. Settings return medians in those runs were 6.29 → 24.94 ms. A separate comparison
reversed the build order with 16 returns per browser and two browsers per build. The HUD was visible
at the first animation frame check on all 64 returns. Median times were 10.04 → 10.32 ms, p95 26.11
→ 18.67 ms and maxima 41.25 → 65.64 ms. No speedup is claimed for that action. A separate warmed
Autopilot dialog probe measured 27–28 µs per refresh in grouped calls before any changes, so its
editor and estimate logic remain unchanged.

## Long journal stress case

An isolated development probe drives the same HUD with changing speed, fuel and reserve at simulated
110 ms intervals, with a forced size read after each update. A synthetic journal puts Earth last.
After warmup the median was 0.145 → 0.035 ms with no discoveries and 2.400 → 0.035 ms with 65,536
discoveries and samples. The latter uses 100 timed updates at the journal limit. This stresses
lookup and layout independently of the production route. The index still needs building when the
ledger changes.

## Visual checks

The Pi evidence directory is `artifacts/whole-game/hud/`. Under `stills/` compare `baseline-high/`
with `candidate-high/` at 1280 × 800 and `baseline-low/` with `candidate-low/` at emulated touch 390
× 844. Each contains `coast.png`, `burn.png`, `cockpit.png`, `settings.png` and `dialog.png`,
matching transparent HUD masks, readings and telemetry. Across the six active flight views,
nontransparent HUD pixels covered 6.53–9.32% of the desktop viewport and 9.11–13.48% of the phone
viewport.

For these images alone the animation timestamp started at zero, advanced by six 100 ms steps under
thrust, then four more in cockpit and one after cutoff. All ten HUD masks and all ten sets of
displayed readings matched exactly. Nine full images matched byte for byte. The desktop Autopilot
pair differed in 24,234 pixels along the rendered Earth at the bottom behind the dialog. Both
desktop runs started with the compact maps while full detail loaded. A second pass in
`recheck/baseline-high/` and `recheck/candidate-high/` waited for `earthDetail full` and six ready
maps before capturing, and allowed 2.5 seconds after Settings return. All five full frames, all five
masks and all five sets of readings then matched exactly. Both passes are preserved. For review, use
`recheck/` on desktop and `stills/` for the phone.

## Verification

The production build including type checks, scoped ESLint and Prettier, and 73 Vitest checks passed.
The new Playwright regression passed in Chromium, Chrome and WebKit. It exercises camera, ignition,
cutoff, analog input at 99 and 100 ms, pause, Settings return, remapped controls, renames,
equal-length journal replacements and the target menu. All 70 selected flight, menu, entry, gamepad
and touch checks also passed in Chromium and WebKit, including the regression in each engine.

Use the same probe on each build in an already prepared checkout.

```sh
pnpm run build
node tasks/ops/whole-game/hud/measure.mjs dist /tmp/hud-run.json
pnpm exec vitest run src/ui src/flight/play.test.ts --maxWorkers 2
pnpm exec playwright test 'tests/e2e/(hud-cadence|flight-access|compact-flight|autopilot-hud|entry-instruments|flight-menus|gamepad|target-view|touch-abort|flight)\.spec\.ts' --project=chromium --project=webkit --workers=2 --grep-invert 'missing map|discard|discarding|shutter'
```

The Pi evidence directory `artifacts/whole-game/hud/results/` holds the nine production records, the
Settings return runs, visual comparison logs, development probes and verification output.
`report.txt` comes from `probes/hud-report.py`. The diagnostic `first*.json` recordings used an
instrumented build. The production numbers above use the unmodified builds and `measure.mjs`. No
native hardware or screen reader measurements were made. The integrator owns combined performance
and independent review.
