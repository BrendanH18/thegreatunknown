# G60 · Credit after correcting the first burn

RA41 reproduced on the integrated code at `7f6728eb`. After Scan, Collect
and **M**, a guest chose **Add burn** with Prograde at 20 m/s or the time
at T+65 s. The [original card](before-added.png) lost the correction hint.
After fixing the field and choosing **Update burn**, the guest executed
directly. The [flight log showed completion](before-completed.png), but
the lesson returned to step 2. Adding 10 m/s at T+65 s, coasting for
eight seconds and pressing **M** to execute at T+57 s failed the same way.

The lesson now remembers the single burn added from its own draft at
the same paused time, just as it follows an accepted Update. It points
to [Prograde](correct-prograde.png) or [T+](correct-time.png) and leaves
the plan untouched. The pilot chooses whether to update, fly it or skip.
The same node can become eligible during a coast. The chart still checks
the ignition time, impulse and forecast. Only an actual completed burn
with fuel spent and a higher apoapsis earns credit. No change to guidance,
physics, saved flights or shared interfaces.

## Evidence on Boat `bx_vx2ya54q`

- The prepared checkout was `9d04003c` with the integrated source and
  test changes through `7f6728eb`. All three original Chromium journeys
  showed 0.000 m/s remaining and 17,944 kg of fuel without lesson credit.
  Seven of eight cases in the initial unit run failed at the missing hint.
  The wrong-sign case passed.
- With the fix, each journey reached [step 3](credited-prograde.png)
  in Chromium and Linux WebKit. The forecast and measured gain were
  both 35.4 km. Each pilot had 17,944 kg left and saw Replay after reload.
  These six runs used the production bundle, touch emulation at 390 × 844,
  Low detail, software rendering and the project test clock. The time
  prompt capture is from WebKit. The others are from Chromium WebGL2.
- A separate 1280 × 800 Chromium guest used F, C and M with the normal
  clock. **Show control** focused the incorrect 65 s entry. Typing 60 and
  choosing **Update burn** gave an [unarmed preview](desktop-preview.png).
  Direct execution earned the same gain. The saved fuel and Replay survived
  reload, with no further burn ready.
- Six earlier Chromium journeys passed. The [first-flight checks](../../../../tests/e2e/first-flight.spec.ts)
  recovered a plan with guidance off after an interrupted countdown and
  kept a custom plan through Skip and reload. The [Orbit checks](../../../../tests/e2e/orbit-lesson.spec.ts)
  covered corrections after Abort and a paused edit, coasting after an
  Update and fixing −10 m/s before a reload and 20 s reading break.
- All 108 tutorial, first-orbit preference and flight-action tests passed.
  They cover Skip and replay, custom impulses, other plans, stale drafts,
  Abort, paused edits and interrupted thrust. Type checks, scoped ESLint,
  Prettier and the production build passed. Vite warned about large chunks.

## Repeat the focused checks

```sh
pnpm exec vitest run src/game/tutorial.test.ts src/game/firstOrbit.test.ts src/flight/actions.test.ts
pnpm run build
pnpm exec playwright test tests/e2e/orbit-lesson.spec.ts --project=chromium --project=webkit -g "first Add" --workers=2
```

This pass did not exercise real accounts, native devices or the full browser suite.
