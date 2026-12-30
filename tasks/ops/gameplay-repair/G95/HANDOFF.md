# G95 · Descent warnings with the landing deck closed

## Reproduction

Start in a circular Moon orbit 30 km up, seed 1, latitude and longitude 0°,
heading 90°. Select Landing controls → Auto → Approach and close the deck.
On the original game, OP33's comparison recorded 188.6 seconds of red
warnings in 282.4 seconds of screen time. Below 5 km the HUD said
“Impact risk · Thrust off” during alignment, then “Impact risk · Check
thrust” for 160 seconds of braking. The ship reached the 250 m handover
and continued to a low hover. Autopilot → Descend also warned all the
way through a healthy hover when started independently of the deck.

## What changed in 802b48e4

* [The HUD](../../../../src/ui/index.ts) recognises an engaged Descend
  from either entry. The orbital pilot turns sideways to reduce lateral
  speed. The local pilot's upright limit applies again at handover.
  Ignore the primary's unpowered periapsis warning only while the guided
  ship can still brake, or while the gear is settling. Keep independent
  encounter forecasts. An empty tank, unavailable controller or explicit
  impact warning fails the guided check.
* The estimate uses current downward speed, three seconds of travel for
  the [orbital controller's turn](../../../../src/autopilot/surfaceDescent.ts)
  and full vertical stopping distance against local gravity. It ranks HUD
  messages only. It assumes constant mass and speed through the turn and
  cannot predict changes in terrain, thrust direction or fuel supply.
* In the final 40 m a Rate target faster than 0.7 m/s down still gets
  priority. The HUD now gives the same 0.5 m/s target as the deck. At
  the 25 m practice start, OP33's Moon, Mars, Titan and Venus probes
  landed at −0.8 through −2 m/s and crashed at −3 and −5 m/s. Those
  outcomes depend on the site, drift and tilt.
* [Landing instruments](../../../../src/flight/landing.ts) remain available
  after Cut only for confirmed gear settling or landed support. The HUD
  is their only runtime consumer. It keeps the pad gap and surface speed,
  with heading holds disabled while the gear settles. Merely entering
  the contact solver does not count as support. Cut still releases assist.
  There are no changes to controls, gear dynamics, fuel or saved flights.

## Evidence

The [permanent tests](../../../../tests/descentWarnings.test.ts) sample
the production warning computation on actual 60 Hz journeys. Both
descents reached hover without any visible impact or terrain warning.
Releasing hover, cancelling during sideways braking and cutting Rate
above the pads restored the alert. One fault test adds 150 m/s downward
at 500 m and then empties the tank while the computer is steering.
The settling test continues through support with no fuel change.

The Chromium captures used the production bundle built from G95 on
Boat `bx_7ek6tmz2`, Low graphics at 0.5 scale and 390 × 844 CSS pixels.
A temporary Playwright check drove real controls using the lunar animation
clock. The [lunar fixture](../../../../tests/fixtures/archive/lunar-approach.txt)
was resumed with a circular ship at 30 km at its stored epoch.

| Flight | Result |
| --- | --- |
| [Align at 0% thrust](coast.png) | At a 4.814 km pad gap the pilot sees the clearance, speeds and Disengage control. |
| [Brake at 90% thrust](brake.png) | At 4.051 km and 12.1 m/s down, the same controls remain clear. |
| [Rate at −1 m/s](rate.png) | At 23.6 m, the red strip says “Slow descent to 0.5 m/s”. |
| [Cut after pad contact](settling.png) | The log confirms engine release at 0% throttle. Launch became available after support. |

For the last two captures open `/play?seed=1&body=moon&lat=15&lon=112`,
set Rate to −1 m/s and close the deck. Check the warning two seconds
later and press X about 26.3 seconds after closing the deck.

## Verification and limits

The prepared snapshot at `36f2aca2` had the same source and tests as
`001b545f`. I copied the OP33 comparison and probes to the sandbox for
the baseline only. The standalone G95 build passed its nine new tests,
TypeScript, scoped ESLint and Prettier. Vite reported its large chunk
advisory. The two temporary capture flights and all ten existing
[flight warning](../../../../tests/e2e/flight-warnings.spec.ts) and
[atmospheric alert](../../../../tests/e2e/impact-alerts.spec.ts) cases
passed in Chromium against this bundle.

I overlaid G94 `c30c5592` on the sandbox source, including its
`inLandingRange` expression in the extracted HUD calculation. The
combined source passed typecheck, scoped ESLint and Prettier and all
133 Vitest cases across descentWarnings, atmosphericDescent, landingRisk,
landingJourney, actions and guide. The browser runs used the standalone
G95 bundle. The lead owns integrated browser verification and independent
review. No native devices, accounts or hosted services were used.
Boat confirmed removal of the sandbox after capture retrieval.
