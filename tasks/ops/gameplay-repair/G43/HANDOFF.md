# G43 · Elapsed burn time

The earlier captures below show the original draft prompt. On the
combined build, changing Normal after Abort offers Reset. See the new
[Chromium](../evidence/elapsed-chromium.png) and
[WebKit](../evidence/elapsed-webkit.png) views. After typing a different
time, Reset restores the original instant. The lead ran all 18 planner
checks in both engines combined and both Moon drafts successfully.

On Boat `bx_eq4yj2qs`, I applied the gameplay tree through `1236d35c` to
the prepared `28e6e9c2` checkout. The build stamp still names the snapshot.
All captures use Linux software WebGL2, Low, scale 0.5 and DPR 1.

Start the tutorial, scan, collect, set 10 m/s prograde, add the 60 s burn
and execute. Advance 80 ticks, abort, press M and enter 3 for Normal.
At the 390 × 720 pause the reference was 21074225.666666668 s.

| Chromium touch | T+ field | Digits in 218 CSS px | Saved epoch after changing Normal |
| --- | --- | --- | --- |
| [Before](before.png) | 58.66666666418314 | 152.3 px | 21074284.333333332 s |
| [After](after.png) | ≈ 58.667 | 50.2 px | 21074284.333333332 s |

The original epoch survived exactly in IndexedDB on Chromium and
[WebKit](webkit.png). The exact delay appears under **Flight model and
units** and in the accessible description. In the
[1280 × 720 desktop check](desktop.png), 90.123456789 s survived reselection,
then became ≈ 88.79 s after 80 ticks. Cancelling a drag kept the epoch.
Typing 88.79 explicitly moved it to the new pause plus 88.79 s.

Timing history is transient. An unfamiliar saved burn retains the full
round-trip delay on first inspection. No schema or flight changes.
Native phones remain untested.

## Checks

The production build and type checks, focused ESLint and Prettier checks,
42 orbit planner and tutorial unit tests and all 18 planner browser checks
passed. The latter include the exact Moon draft and Autopilot takeover.
Chromium also retimed and flew the aborted lesson for credit.

Two older selectors failed on this candidate and on the starting build
(rechecked on desktop). The desktop and phone Moon checks expect
**Execute next burn** even when the button says **Coast at 1000× and
execute next burn** (`tests/m6-moon/draft.pw.ts:16`). The comparison
check searches by accessible role for an intentionally hidden, disabled
button (`tests/e2e/orbit-lesson.spec.ts:83`). All three journeys passed
on temporary Boat copies that accepted the coast label or checked
`.execute` directly. The original tests are outside G43 and unchanged.
The dedicated sandbox was deleted after the checks.
