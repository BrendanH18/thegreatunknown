# G47 · Taking over a powered landing

**Later flight changes.** The handoff now uses hover trim during local
Approach and Rate coasting and braking as well as powered hover.
The [braking warning](../lead/approach-braking.png) points to Rate.
These original measurements describe the earlier controller.

Steering, Manual and Level use the deck's **Set hover throttle** value
when leaving powered Rate or the low hover at the end of Approach.
The controller remembers whether the last command was powered because
input sampling replaces it before the next tick. At takeover it uses the
current mass times local gravity divided by engine thrust. This is a
fixed trim. It balances weight when upright. It leaves the pilot in
charge of vertical speed, tilt, spin and drift.

Level keeps the pilot's own trim across a pause and mode change. Its
closed-deck reminder now names Level. A direct throttle input or Cut
still takes priority. Coasting, turning upright with thrust off, dry
tanks, loaded pads, active Approach braking, orbital descent and To orbit
do not supply trim. The local solver still owns the last metres of flight.

## Measured replays

The [simulation traces](replay.csv) compare the game at `97ddae1c`
with G47 on Boat `bx_6mp8fh5e`. Sandbox seed 1 starts at 15° N, 112° E
on the Moon and at the default site on Mars. After 120 ticks of Rate,
fly the indicated manoeuvre. Time zero is the last assisted sample.
Use pitch from a 0.20 stick deflection for 15 ticks at 60 Hz, then
centre it. The button case selects Manual without moving the stick.

| Takeover | Before | With G47 at six seconds |
| --- | --- | --- |
| Moon, Settle at 12 m | Impact at 3.57 s | 9.01 m, descending at 0.49 m/s |
| Mars, Settle at 12 m | Impact at 2.43 s | 9.39 m, descending at 0.35 m/s |
| Moon, 2 m/s east target | Impact at 5.55 s | 24.77 m, 1.20 m/s drift |
| Moon, Launch at 2 m | Impact at 3.75 s | 17.28 m, climbing at 2.54 m/s |
| Moon, Launch at 9 m | Impact at 5.68 s | 26.98 m, climbing at 3.00 m/s |
| Moon, Approach invites takeover | Impact at 3.12 s | 7.76 m, descending at 0.06 m/s |
| Mars, Approach invites takeover | Impact at 2.10 s | 8.14 m, climbing at 0.08 m/s |
| Moon, Manual during Zero rates | 23.40% held, climbing at 3.88 m/s | 16.20% held, descending at 0.46 m/s |

The old test required a cut while settling, braking or lifting. Those
cases now require hover trim and immediate steering. During the tail of
braking the old hover check also held 17.39% at a 16.20% hover setting.
The tests check the button and stick paths, including local flight
before pad loading, and retain the cut assertions for guided burns.
G48 owns the two steady Rate assertions in `actions.test.ts` that expect
the previous tick's exact throttle, plus Stop rotation after takeover.

## Verification and limits

The build, type checks, scoped ESLint and Prettier passed. All 151 tests
passed across landing journeys, landing pilot, gear, ticks, autopilot
and input pads. All five existing Chromium landing-holds cases and three
additional Boat-only replays passed on the production build.

The [browser trace](browser.txt) records the deck before takeover, in
Manual, after further fuel use and after Cut. From the shared Moon
approach, press Settle −0.5 and nudge the stick with L3
([1280 × 800](settle-stick.png)), or press Zero rates followed by Manual.
For [390 × 844](approach-stick.png), choose Auto → Approach and nudge
the stick with L3 at “Hover · take control to land”. The deck read 16.1%
in Manual and 0.0% after Cut. The browser used a simulated standard pad
and software graphics at low detail. Physical devices and G48 integration
were outside this run.

Manual trim does not arrest spin or track the changing weight. The
sideways replay reached 12.21° of tilt at six seconds. The pilot still
needs to level the ship and reduce drift before landing.
