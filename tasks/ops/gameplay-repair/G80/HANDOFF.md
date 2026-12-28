# G80 · Flight lesson after Collect

## Reproduction

Start tutorial on `/play` with touch at 320 × 480. Scan Earth, collect
the dust and leave the view in chase. Choose Open Orbit, Use 10 m/s,
Add burn, Review burn and Execute next burn. The [collection message](before/orbit.png)
and [armed guidance](before/armed.png) each shared the screen with a
filled lesson panel. Chromium measured 47,760 and 54,230 occupied pixels
respectively, against a limit of 23,040. [Firing](before/firing.png)
reached 54,950. At 390 × 844 the [countdown](before/tall.png) reached
85,178 pixels against a limit of 49,374. Linux WebKit failed all four
states too. The original measurement continued through the comparison
and return to flight. All 18 initial masks exceeded 15%.

The baseline used the source at `86a51146` applied over the prepared
`9d04003c` checkout. The original frame metadata records that checkout's
Git revision. The [results](results.json) record the source separately.
The baseline route reviewed and resumed the stopped burn directly.
The new regression also corrects the time and checks extra views.
Those actions shift the tick at which the pilot reaches each state.

## Pilot checks

The [new test](../../../../tests/m6-onboarding/lesson-view.pw.ts)
uses Playwright taps with touch emulation, the lunar frame clock and the existing
[HUD counter](../../../../tests/m6-onboarding/view.ts). Each pair below
shows the engine with the larger count for that state. Both engines'
unrounded counts and capture settings are in [results.json](results.json).
The masks keep every HUD layer, including the speaker and feedback.
The test checks the 15% limit before rounding and separately checks the
layout, fuel contrast, and 44 CSS pixel targets with the controls closed.

1. Return from the preview with a three-second plan still unarmed.
   Check Review saved burn, then let the plan expire. Replan using the full
   minute and abort during firing. The partial burn calls for an orbit
   and fuel check and never offers the original burn for replay.
2. Review the [forecast](preview.png), execute the lesson burn and
   [pause](paused.png). Resume and abort while aligning. The planner
   reopens the saved burn. Enter 61 seconds, inspect the
   [time correction](correct.png), choose Use 60 s and Update burn.
   Execute, watch the countdown cues change, switch to cockpit at full
   thrust, open the [sound choices](cockpit-sound.png) and return to chase.
3. After the engine stops, compare the [measured result](measured.png)
   with the forecast in Orbit. Return to flight and change screen size.
   The 35.4 km gain stays visible with the Moon preview and Finish.
   The [white backdrop](daylight.png), sound menu, paused flight and
   planner are separate checks outside normal HUD coverage.

## HUD coverage

### 320 × 480

| State | Tick | Chromium | Linux WebKit | Larger share |
| --- | ---: | ---: | ---: | ---: |
| [Dust collected](after/orbit.png) · [mask](after/orbit-mask.png) | 268 | 22,864 | 22,821 | 14.89% |
| [Unarmed plan](after/saved.png) · [mask](after/saved-mask.png) | 276 | 20,084 | 20,071 | 13.08% |
| [Missed ignition](after/expired.png) · [mask](after/expired-mask.png) | 492 | 20,070 | 20,053 | 13.07% |
| [Partial thrust](after/partial.png) · [mask](after/partial-mask.png) | 4,092 | 21,721 | 21,677 | 14.14% |
| [Aligning](after/armed.png) · [mask](after/armed-mask.png) | 292 | 21,894 | 21,925 | 14.27% |
| [Abort before ignition](after/stopped.png) · [mask](after/stopped-mask.png) | 420 | 21,788 | 21,729 | 14.18% |
| [Countdown](after/coast.png) · [mask](after/coast-mask.png) | 1,936 | 21,823 | 21,856 | 14.23% |
| [Last ten seconds](after/near.png) · [mask](after/near-mask.png) | 3,544 | 21,566 | 21,607 | 14.07% |
| [Firing in chase](after/firing.png) · [mask](after/firing-mask.png) | 4,008 | 22,813 | 22,825 | 14.86% |
| [Firing in cockpit](after/cockpit.png) · [mask](after/cockpit-mask.png) | 4,016 | 22,803 | 22,811 | 14.85% |
| [Apoapsis raised](after/check.png) · [mask](after/check-mask.png) | 4,144 | 22,185 | 22,121 | 14.44% |
| [Back from Orbit](after/done.png) · [mask](after/done-mask.png) | 4,168 | 22,517 | 22,509 | 14.66% |

### 390 × 844

| State | Tick | Chromium | Linux WebKit | Larger share |
| --- | ---: | ---: | ---: | ---: |
| [Dust collected](after/tall-orbit.png) · [mask](after/tall-orbit-mask.png) | 276 | 40,366 | 39,942 | 12.26% |
| [Unarmed plan](after/tall-saved.png) · [mask](after/tall-saved-mask.png) | 284 | 34,128 | 33,817 | 10.37% |
| [Missed ignition](after/tall-expired.png) · [mask](after/tall-expired-mask.png) | 500 | 36,172 | 35,867 | 10.99% |
| [Partial thrust](after/tall-partial.png) · [mask](after/tall-partial-mask.png) | 4,100 | 39,687 | 39,271 | 12.06% |
| [Abort before ignition](after/tall-stopped.png) · [mask](after/tall-stopped-mask.png) | 428 | 38,779 | 38,363 | 11.78% |
| [Countdown](after/tall.png) · [mask](after/tall-mask.png) | 1,944 | 32,818 | 32,551 | 9.97% |
| [Firing in chase](after/tall-firing.png) · [mask](after/tall-firing-mask.png) | 4,024 | 34,457 | 34,191 | 10.47% |
| [Apoapsis raised](after/tall-check.png) · [mask](after/tall-check-mask.png) | 4,152 | 40,329 | 39,932 | 12.25% |
| [Back from Orbit](after/tall-done.png) · [mask](after/tall-done-mask.png) | 4,176 | 38,215 | 37,920 | 11.61% |

## Build and verification

Production code and tests are in `da722f16`. I compared the Git trees for
`src`, `tests`, `tools` and `public` on Boat `bx_ufuczr7b` with the commit.
I exported those files from the prepared checkout and set `GITHUB_SHA`
to the full commit for the build. Vite probes Git first and reports a
missing repository in the export. All 42 final measurements record the
correct build revision. Reproduce with the prepared dependencies and
these commands on Boat.

```sh
pnpm run bundle
pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts lesson-view
pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts burn.pw.ts guided-view --grep 'compact|first tutorial survey|an aborted custom burn'
```

Both journeys passed in Chromium and Linux WebKit. The closest result
was after Collect, with 176 pixels left at 320 × 480. The maximum at
390 × 844 was 12.26%. A second count of the nonzero alpha bytes in
each retained PNG mask agreed with the in-browser result.

The eight existing touch, survey and custom-plan cases also passed,
as did the 68 tutorial unit tests, type checking, scoped ESLint and
Prettier. The evidence copied back to the worktree matched the Boat
files. All handoff links resolved. I deleted the sandbox and confirmed
that its ID returned 404.

The two engines used software WebGL2, Low, DPR 1, touch emulation,
the initial sound choice, the standard palette and 14 px base type.
The test uses two portrait sizes on the same flight. These results
cover the listed frames only. Font rendering, scaling and changing
readings can affect the small margin. Native mobile devices and the
combined build with the other repair branches still need separate checks.
