# G198 · Scanning while coasting by touch

On `60e8143f`, a pilot could [see only the impact forecast](before.png)
at 1× on Enceladus. The same strip appeared with Saturn selected.
Switching back and tapping Scan recorded the second reading in 3.5
seconds. In the completed Mimas turn, the strip showed **Return to 1×
to scan** at 45.9°, then **Terrain risk · Check predicted path** and
**Impact risk · Check periapsis** at 100×.

## What the pilot saw after G197

I applied the `a06a6475` source change to `60e8143f` and rebuilt.
All five Chromium flights and two Linux WebKit flights reached
**Reading recorded**, then **Navigator · 5 merit** after File report.
The five baseline Chromium flights also filed successfully.

| 320 × 480 touch flight | Result |
| --- | --- |
| Chromium, completed Mimas turn in Sandbox | At 100× both [Terrain risk](terrain.png) and Impact risk kept **Return to 1× to scan**. Slowing under Impact showed **Scan at 1×**. |
| Chromium, completed Mimas turn in Exploration | The 1× instruction stayed through Terrain, Impact, Terrain and the return to the ordinary mission strip. |
| Chromium, Enceladus at 88% and 92%, Mimas at 98% | All three showed Impact risk with **Return to 1× to scan**, then [Scan at 1×](scan.png). At 88% I picked Saturn, saw the retarget step and switched back. All three showed the receipt after 210 ticks at 1×. |
| Linux WebKit, Enceladus at 88% and completed Mimas turn in Sandbox | Selecting Saturn at 100× kept [Impact risk on Enceladus](retarget.png) or Terrain risk on Mimas with **Target this world to scan** through slowdown. Selecting the local moon gave **Scan at 1×**. [Mimas recorded the reading](receipt.png) within one second with its upgraded scanner. |

The visible strip text fit inside its bounds and the viewport without
overlapping a button at the sampled points. Scan was 135 × 44 CSS pixels
at (177, 433). Before tapping it, I checked the centre and four inset
corners with [reachable](../../../../tests/m6-onboarding/view.ts).
No scrolling was needed for Scan. The target list could scroll.

## Reproduction

I used temporary copies of the [surface survey](../../../../tests/surfaceSurvey.test.ts)
and [touch flight](../../../../tests/e2e/manual-coast.spec.ts) harnesses
on Boat `bx_rsuhn5q5`. The controller fixture started on final approach
with seed 1, set 18,000 kg on stable support, filed First light, accepted
Two bearings and took the first reading above 3 km. Enceladus used
30° S and Cut at 100 m/s up. Mimas used the equator and 30 m/s.
For Sandbox the fixture accepted First light in place of Sea trials.
The controller executed Survey course to completion or stopped it at
the indicated fraction of the settled burn duration. It saved the
resulting flight with one reading. No forecast or strip text was supplied.

Touch started by [restoring the checkpoint](../../../../tests/e2e/resumeGuest.ts)
in a fresh guest context on the low-detail production bundle. I tapped
Increase time warp four times, coasted at 100×, tapped Decrease four
times, then tapped Scan and filed through Flights → Missions. Landing
stayed closed, with Manual and 0% throttle. The [clock adapter](../../../../tests/lunar/clock.ts)
held time between advances. The interrupted Chromium flights used
1,081, 1,058 and 957 clock ticks at 100× for Enceladus 88%, Enceladus
92% and Mimas 98% respectively. These correspond to about 49.2° in
the controller replay. The warning strip itself does not show the angle.

On the completed Mimas turn, the controller first showed Terrain,
Impact, Terrain again and a clear forecast at the following elapsed
simulation times, rounded to seconds from burn completion.

| Flight | Terrain | Impact | Terrain again | Clear |
| --- | ---: | ---: | ---: | ---: |
| Exploration | 1,717 | 2,105 | 4,048 | 4,395 |
| Sandbox | 1,713 | 2,100 | 4,055 | 4,402 |

The timings in OP149 match Exploration in this setup. The touch
checks sampled the flight on either side of the changes. Chromium
followed Exploration through 4,450 s and slowed Sandbox at 2,220 s.
WebKit selected Saturn at 1,800 s on Mimas and at the 1,081-tick
mark on Enceladus. I advanced eight more ticks before slowing down.

These were emulated touch flights on a local preview. They do not
measure real-time reactions, physical phone rendering or the safety
of continuing the coast after filing. The turn and abort were controller
inputs before browser recovery. No Rate, account or live service was used.
Boat returned 404 after deletion.
