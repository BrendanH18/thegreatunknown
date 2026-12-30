# G51 · Correcting an unfired lesson burn

An accepted custom Update replaced the planner's node. The tutorial kept
the old one, so it offered Reset or Clear even after the pilot corrected
the values. At `d38eff1e` the lesson follows that edit for field hints and
discards the old time and forecast. A valid Update must pass the usual
ignition and forecast checks. Actual firing, fuel use, successful completion
and a higher apoapsis still determine credit. No changes to saves or physics.

## Production journeys

Both journeys passed in Chromium and Linux WebKit at 390 × 844 with touch
emulation, software graphics and the test clock on Boat `bx_vnx9ndzk`.
Each guest scanned Earth, collected dust, added +10 m/s prograde at T+60 s,
executed and let two seconds elapse.

- After Abort, open Orbit, commit T+120 s and use the highlighted time
  control to restore 60 s. [Chromium result](corrected-abort.png).
- Open Orbit during the countdown and commit Normal 3 m/s. Guidance
  stops. Set T+ to 60 s, then use the [Normal prompt](correct-normal.png)
  to restore 0 m/s. [WebKit result](corrected-pause.png).

Each pilot chose Update burn, skipped Review burn and executed the
corrected plan. The preview and measured rise were both 35.4 km. Reload
offered replay in all four runs.

## Checks and limits

The eight new unit cases failed on the starting tree at the missing
correction prompt. All 88 tutorial and flight action tests then passed.
They include correcting T+120 s, Normal 3 m/s and Prograde −10 m/s after
either interruption, plus flying a custom burn without earning credit.
Existing cases cover imported nodes, bad forecasts and partial thrust.

The production build, type checks, scoped ESLint and Prettier passed.
The first preview launch preceded bundle output and exited before running
tests. After the build, the four new Playwright journeys passed with
`pnpm exec playwright test tests/e2e/orbit-lesson.spec.ts --project=chromium --project=webkit -g "correcting a committed" --workers=2`.
The Boat checkout was the prepared `28e6e9c2` with the integrated gameplay
diff through `db2892ad` and this fix applied. Native devices, accounts and
the full browser suite were outside this pass.
