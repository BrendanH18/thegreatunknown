# G149 · Settle after a sideways move

The [reserve tests](../../../../tests/landingReserve.test.ts) at `c5e19c51`
use the [G145 flight](../G145/HANDOFF.md) on `7e731b40`. Fly the automatic
Sandbox site with seed 1 and the level 3 engine at 60 Hz. Read the deck
every half second and allow three seconds after the first fuel caution.
Settle commands −0.5 m/s vertically and zero on both horizontal axes.
Zero rates commands zero on all three. The readings below come from
temporary probes with the same controller and real gear.

## Clear site at 8 m

With Rate set to East 1 m/s and Vertical and North zero, all six ships
landed intact with Settle alone. The first warning came while some ships
were still accelerating. Others were already moving at the selected rate.

| Body | Initial fuel | First caution | East at Settle | Fuel at support |
| --- | --- | --- | --- | --- |
| Moon | 56 kg | 0.5 s | 0.67 m/s | 12.67 kg |
| Moon | 64 kg | 0.5 s | 0.67 m/s | 20.62 kg |
| Moon | 90 kg | 12.5 s | 1.00 m/s | 22.56 kg |
| Mercury | 130 kg | 0.5 s | 0.71 m/s | 35.72 kg |
| Mercury | 145 kg | 0.5 s | 0.71 m/s | 50.50 kg |
| Mercury | 230 kg | 18.5 s | 1.00 m/s | 51.90 kg |

For clear ground near this hover, consider direct Settle with zero
vertical demand, horizontal demand up to 1 m/s, measured drift up to
1.1 m/s and tilt below 10°. The lunar run reached 1.017 m/s and the
initial turn peaked at 9.42°. At 56 kg tilt was still 7.15° after the
reaction delay. Keep the vertical speed, clearance and fuel checks.
The Mercury hazard in OP92 was injected. The 230 kg flight stayed clear.

## Active gear at 3 m

The Moon hover with 50 kg was already in contact phase with the pads
unloaded. At zero demand the caution arrived at 4 s. Settle at 7 s left
23.25 kg. With East 1 m/s the caution arrived at 3.5 s. Zero rates at
6.5 s reduced drift from 0.77 to 0.23 m/s in six seconds. Settle then
left 10.42 kg.

Keep the stricter drift below 0.5 m/s and tilt below 5° at low clearance
and call for Zero rates first when moving faster. Direct Settle from
about 2.9 m at 1 m/s worked but still showed 0.38 m/s drift and 5.12°
tilt near touchdown. At 75 kg with East set to 3 m/s the ship reached
2.46 m/s after the delay and crashed on direct Settle. Braking for ten
seconds first saved that run with 5.04 kg left. These are observed
outcomes at selected sites. No universal safe cutoff follows from them.

## Uneven ground

At the [uneven lunar site](../../../../tests/landingSite.test.ts), the
centre was clear while the footprint still warned. From Approach at 8 m
with 60 kg, select Rate at 3.5 s, adjust East to 0.3 m/s at 4 s and
use Zero rates when clear at 8.42 s. At 12.08 s drift fell below
0.08 m/s. Settle left 2.11 kg at support. The fuel caution was active
during the move. At 50 kg even settling only half a second after Zero
rates left the tank empty by support. Keep the site warning and the
next control visible together.

## Verification

Five permanent cases cover the 56 and 90 kg lunar and 130 kg Mercury
descents and both 50 kg gear cases. All 46 tests in landingReserve,
landingSite, landingRisk and panelDescent passed, along with scoped
Prettier, ESLint and `pnpm exec tsc -p tsconfig.node.json`. Boat
`bx_9adz9tdy` returned 404 after deletion. The tests cover deck commands,
the fuel advice function and flight outcomes. The lead owns panel wording,
injected hazards and browser coverage. Other terrain, engines and pilot
reaction times remain unverified.
