# G200 · Time warp after filing Two bearings

All eight 320 × 480 touch flights on `55c1c0ec` slowed to 1× and
refused all four attempts per flight to increase warp again. The
hull stayed at 100% through another 36 seconds at 1×. I found no
clipping or overlap with a button in the sampled messages.

## What the pilot saw

I took a second reading at 1× with the engine off, [filed Two
bearings](filed.png) and selected 100× by touch. First light earned
2 merit and the second report earned 3, for Navigator with 5 merit.
[Both reports remained on the guest flight](resumed.png) after a
browser reload.

The cockpit showed [Back to 1× · Prepare to land](slowdown.png)
about 9 seconds after choosing 100× at Enceladus or 26 seconds at
Mimas on the test clock. The table gives the first captured
**Altitude** reading with that message, in kilometres. The clock
advances up to eight ticks per frame.

| Flight | Chromium | Linux WebKit |
| --- | ---: | ---: |
| Enceladus, 88% turn | 4.496 | 4.491 |
| Enceladus, 88% turn, reload after filing | 4.442 | 4.442 |
| Mimas, 98% turn | 4.489 | 4.490 |
| Mimas, 98% turn, reload after filing | 4.490 | 4.491 |

I retried immediately on direct flights and after five seconds on
reloads. Each tap showed [Check survey path · Warp limit 1×](refused.png).
The first step above 1× was already blocked, so a touch pilot could
no longer reach 100×. The controller test also requested 100× directly.
All four cases passed with
`pnpm exec vitest run tests/surfaceSurvey.test.ts -t 'keeps the scan cue'`.

The landing instruction is brief. Five seconds after slowdown on
reload, the red warning read [Impact risk · Check periapsis](forecast.png).
The ship kept descending. After the last retry, I checked the display
at six and 36 seconds. The guest slot held both reports, integrity 1
and the same fuel as at filing.

In an extra Chromium flight over Enceladus, I let the ship fall until
the warning changed to **Impact risk · Thrust off** at 393.5 m AGL.
[Another tap at 1×](urgent.png) left the urgent warning visible at
386.6 m AGL. The clock stayed at 1× and the hull read 100%. My first
check expected an ordinary autosave even there. New & saved flights
explained **Wait for touchdown or climb above high terrain**, matching
[the saving rule](../../../../src/flight/journeyRecord.ts#L104).
I repeated the descent with that expectation. At 382.0 m AGL the
warning still took priority over the warp refusal and the previous
guest save retained both reports with full hull integrity.

## Reproduction and limits

* 29 December 2026, 03:39–03:50 UTC, Boat `bx_6x49tfye`. I ran
  `pnpm run bundle` and used its loopback preview, low detail,
  WebGL2, Playwright Chromium 160.0.8195.19 and Linux WebKit 27.2.
* I followed [G198](../G198/HANDOFF.md#reproduction) in a temporary
  copy of [surfaceSurvey.test.ts](../../../../tests/surfaceSurvey.test.ts).
  I used `firstBearing` in Exploration, seed 1, 18,000 kg on support,
  Enceladus 30° S at 100 m/s up or Mimas at the equator at 30 m/s up.
  I saved `run.log.snapshot()` immediately after `interruptTurn`.
  The controller flew the first reading and interrupted burn.
* I used [guest recovery](../../../../tests/e2e/resumeGuest.ts)
  once per fresh browser context. I tapped Increase four times,
  advanced [the test clock](../../../../tests/lunar/clock.ts) by
  1,081 ticks for Enceladus or 957 for Mimas, tapped Decrease four
  times and waited 16 ticks. I tapped Scan and advanced 240 ticks.
  After **Reading recorded** I tapped Flights → Missions → File report
  → Back to flight. I checked the two saved reports in IndexedDB.
* On reload runs I refreshed the page, opened Flights → Missions →
  Reports to verify Two bearings and 5 merit, and returned to flight.
  Missions initially opens on Board, so I corrected my first test
  to select Reports. No second fixture was loaded.
* I tapped Increase four times and verified 100× before the automatic
  slowdown. I checked the centre and four inset corners of
  [the warp and Scan controls](../../../../tests/m6-onboarding/view.ts)
  and measured the text against the strip, viewport and buttons.
* These were emulated touch flights with time held between advances,
  without a physical phone, account or live service. I stopped before
  touchdown. The earlier crash on `ffc6c864` was outside this run.
  Boat returned 404 after I deleted the sandbox at 03:50 UTC.
