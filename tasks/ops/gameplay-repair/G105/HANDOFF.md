# G105 · Impact warnings and Rate on heavy worlds

The repairs in `b13bf3c5` and `b2b1cc04` leave the pilot in control of
thrust. They change no flight dynamics, save formats or public contracts.
The lead owns integration and the independent Opus recheck.

## OP41 replay

On Boat `bx_53wbqndr`, the installed tree at `e37d1cb4` matched the source
and tests of the assigned `7f7af9d2` checkout. The three temporary OP41
probes record results even when the ship crashes. The [permanent flight
tests](../../../../tests/heavyDescent.test.ts) assert the outcomes.

Start seed 1 with 18,000 kg of fuel in a circular equatorial orbit at
60 km, heading east. Hold Retrograde for 20 s and burn at full thrust
until periapsis is 60 km below mean radius. Release thrust and open the
landing controls. Three seconds after the first warning, choose Prograde.
Allow ten seconds to turn and burn until periapsis exceeds 25 km altitude.

| Generated world | First open-panel cue before repair | After repair |
| --- | --- | --- |
| `gen/1/11,0,1/0/disk/p3` | Slow descent at 0.8 km, hard landing | Impact risk at 60.0 km, safe orbit |
| `gen/1/11,0,2/0/disk/p0` | Slow descent at 0.6 km, hard landing | Impact risk at 60.0 km, safe orbit |
| `gen/1/11,0,2/1/disk/p0` | Slow descent at 0.7 km, surface impact | Impact risk at 60.0 km, safe orbit |

Heights are reference altitude. The earlier panel waited until the pads
were within 40 m of terrain. The closed HUD already warned at 60 km.
The [panel](../../../../src/ui/landingRisk.ts) now keeps the terrain and
impact forecasts even during the shallow start of the fall. When hover
requires 100% or more, the urgent warning says to check thrust. Rate
remains available to request. The landing pilot checks actual orbital
motion before deciding whether to accept.

On `gen/1/11,0,2/0/disk/p1`, start upright 3 km above the practice
pose at 5 m/s down. After three seconds of Level at 100%, the gap was
3,009 m and the ship was descending at 5.8 m/s. Both the Rate button and
a direct zero-rate request previously selected Manual and cut thrust.
Both crashed 24 s later. The [controller](../../../../src/flight/landing.ts)
now checks the first request on a separate pilot. Both attempts kept
Level at 100%, bottomed out at 2,820 m and climbed past 1 m/s after 37 s.
The steeper gravity on p0 still defeated full thrust from 3 km, including
with no request. The repair cannot guarantee a recovery from that height.

## Checks and evidence

The probes used a Sol identifier for the generated system to run the
Sandbox fixture. This bypasses the normal fuel allowance for shared
approaches. Their full-tank practice starts on p0 and p1 crashed even
without pilot input. A real remote practice start limits fuel to leave
hover margin. The permanent tests use the original generated systems
in Exploration and set a full arrival load for the 3 km cases. They
also cover Manual trim, regaining lift, retrying Rate and Cut.

The [panel test](../../../../tests/landing-deck/panel.pw.ts) initially
found the reason scrolled out of view at 320 × 568. The warning and
reason now share a line. A second check held the five-second refusal
timer open through recovery. All three near-surface cases retained a
stale refusal before `b2b1cc04` and cleared it afterwards.

Chromium instrument captures replay the flight tests' readings in the
panel fixture. The [forecast](forecast-390.png) shows 0.24 m/s down
and 112% hover. The [short phone](refused-320.png) and
[desktop](refused-1280.png) show Level and 100% thrust during refusal.
The [recovery](recovered-390.png) shows lift restored with 92.8% hover.
The phone button bank scrolls. These are isolated controls with simulated
touch. No native device, hosted session or complete release build was used.

All 196 tests in the 12 targeted Vitest files passed again on the final
code, including lunar Approach and Descend, Mars braking, manual and held
throttle, trim, refusal, Cut and the landing journeys. All 22 OP41 probe
runs completed. The 16 panel cases passed on Chromium, WebKit and Firefox
before the timer correction. The four Chromium captures above were
replayed after it. Project typecheck, scoped ESLint and Prettier passed.
The five source and test blobs and the four final captures matched the
Pi checkout. Boat returned 404 for the assigned sandbox after deletion.
