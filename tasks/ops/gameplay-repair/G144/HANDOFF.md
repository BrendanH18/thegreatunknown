# G144 · Fuel through touchdown

On `c3348a46`, Rate priced the selected speed all the way down. The
deck asked the pilot to slow to 0.5 m/s below 40 m, where the live
fuel check stopped. All six 150 m flights below started without a fuel
caution. Inherited hover trim at 15 m on both worlds could run dry
without one. Even a steady lunar Approach at 8 m could use its entire
tank without returning `fuelAdvice`.

The [estimate](../../../../src/ui/landingRisk.ts) in `65e9a141` budgets
the initial stop, the requested descent to 40 m and the slower final
drop. A Rate already within the touchdown speed limit keeps its own
speed. Hover and trim allow for the final drop too. Rate, Level and
Manual retain 15 s for corrections. Approach includes the 16 s Settle
from 8 m and another 8 s for the controls. The local paused forecast
uses the same fuel check. Loaded gear, stable support and liftoff
stay clear of the new warning.

Auto → Approach requires room for five seconds at the greater of the
current and requested descent speeds before braking, plus enough fuel
for a five-second switch and a three-second wait at hover. Keep the
existing 40 m minimum and reject hazards from either site reading.
Urgent manual braking still takes priority. No change to the exported
interface, controls, guidance or consumption.

## Flight checks

On Boat `bx_ss9492ue` I used the [G145 fixture](../../../../tests/landingReserve.test.ts)
from `87453591` and temporary logging. All flights used Sandbox seed 1,
the automatic site and 60 Hz physics. Read the deck every half second.
All six pilots saw a fuel caution, a paused risk and the Approach
recommendation on the first reading. Wait five seconds to switch,
then three seconds at the 8 m hover before selecting Settle. Each
reached support with an intact hull.

| Body | Rate in m/s | Start in kg | Fuel at support in kg |
| --- | ---: | ---: | ---: |
| Moon | −3 | 190 | 90.8 |
| Moon | −5 | 150 | 53.5 |
| Mercury | −3 | 420 | 196.0 |
| Mercury | −3 | 480 | 253.9 |
| Mercury | −5 | 340 | 121.2 |
| Mercury | −5 | 380 | 159.8 |

The lunar 90 kg flight at −5 m/s warned without offering Approach.
With 110 kg the same flight offered it and landed with 14.1 kg.
The earlier 3,500 m lunar Rate zero and Mercury Level flights landed
with 15.9 and 9.0 kg under the same delays. A steady lunar Approach
starting with 80 kg at 8 m warned with 47.6 kg and landed with 8.8 kg
after three seconds to react.

At 15 m, inherit trim after three seconds of Rate zero. Starting with
120 kg on the Moon in Manual and 180 kg on Mercury in Level, choose
Settle three seconds after the warning. Both landed with 22.9 and
7.8 kg respectively. The Mercury warning was already present on the
first reading. In a separate probe a five-second delay there exhausted
the tank near 0.24 m. A warning cannot create more hover time.

All 239 Vitest cases across 13 files passed, including the 20 G145
cases, landing journeys, gear contact, orbital and atmospheric descents,
and panel advice. The project TypeScript checks, scoped ESLint and
Prettier passed. Boat returned 404 after sandbox deletion.

These estimates use current gravity, mass and terrain. Future steering,
terrain changes, faster simulation and longer delays can alter the
outcome. The lead owns the visible advice, browser checks and review.
