# G164 · A second bearing over Enceladus

28 December 2026 UTC · Boat `bx_nkdryzdq` · `091365c1` plus the lead's
20:03 UTC survey changes and G163's revised estimator at `b306eea9`.
Local production bundles with guest storage. No production changes in G164.

## Recreate the first reading

The [guest checkpoint](../../../../tests/fixtures/archive/enceladus-bearing.txt)
is the unedited v7 `log.snapshot()` from the Enceladus case in
[surfaceSurvey.test.ts](../../../../tests/surfaceSurvey.test.ts).
At `091365c1`, write the snapshot as JSON just before
`const restored = await resume(log.snapshot())` in the first bearing test.
In the later four-moon version, use the same point for Enceladus only.

Start 25 m above 30° S, 0° on the stock seed 1 Exploration flight.
Land, set 18,000 kg on support, Scan, Collect and file First light.
Accept Two bearings, restore and Launch. At 6 m Pad gap, To orbit
refuses. Use Level at full throttle, Cut at Up 100 m/s, coast to 3 km
Pad gap and close the panel. The first Scan completed at 3,364 m above
mean radius with 17,454.75 kg remaining. This fixture includes the
landing and discovery history, both First light proofs and one reading.

## Browser route

[The regression](../../../../tests/e2e/manual-coast.spec.ts) restores that
checkpoint through guest recovery. The lunar clock controls animation
timestamps while the game runs its own flight, guidance and scanner.
The browser uses the suggestion without entering a burn from the table
in G159.

1. After five seconds at 1×, the [impact warning](phone-first.png)
   names Orbit → Survey course. Open Maps → Orbit. Compare the
   [desktop offer](desktop-review.png) and [phone explanation](phone-review.png).
2. Enter Normal 17 m/s. Fill draft stays disabled until Reset.
   [Fill draft](phone-survey-course.png) offers T+1159 s and Normal
   153.04 m/s. Execute stays disabled until Add burn. The suggestion
   disappears once the forecast covers the planned burn.
3. The [phone approval](phone-survey-burn.png) and [desktop approval](desktop-survey-burn.png)
   show the same nonzero Normal component above **Coast at 100× and
   execute next burn**. The short editor scrolls vertically. The
   summary and the whole execution button fit together. Both layouts
   measured zero horizontal overflow in the editor.
4. The ship returned to 1× and completed the burn with 16,653 kg on
   the display. Increase warp to 100× again. The [phone prompt](phone-second.png)
   said to return to 1× at 45.2°. Scan and open Flights → Missions.
   The [report](phone-report.png) shows readings 45.7° apart.
   [Filing](phone-filed.png) raised merit from 2 to 5.

Both Chromium runs filed the report. These stills use software WebGL2,
low detail at 0.5 scale, 1280 × 800 pointer input and 320 × 480
emulated mobile touch. A temporary copy of the browser test added
the extra captures.

## Checks

After refreshing the mission hints at 20:06 UTC, the 320 × 480 touch
test passed in Chromium (35.4 s), Chrome (23.9 s) and Linux WebKit
(21.5 s). The existing chart reuse and Moon draft test also passed
in each engine. All six ran with one worker and no retries.

```sh
pnpm exec playwright test tests/e2e/manual-coast.spec.ts tests/e2e/chart-reuse.spec.ts \
  --project=chromium --project=chrome --project=webkit --workers=1 \
  -g 'Survey course|paused charts'
```

The first planner build also passed both existing Moon course editing
cases in `tests/m6-moon/draft.pw.ts` on desktop and phone. These cover
manual edits, cancellation, existing burns and clearing the plan.
The revised build passed `pnpm run typecheck`. ESLint with zero warnings
and Prettier passed on the changed test.

Physical touch, native Apple browsers, cloud sync and long-term orbital
stability were outside this check.
