# G150 · Follow the last Settle cue

The five [reserve regressions](../../../../tests/landingReserve.test.ts)
in `116a6707` use the [G149 flight](../G149/HANDOFF.md), the real Rate
controller and the landing gear. They require the lead's `lowFuelCue`
export. On Boat `bx_ybvzmjc9` the checkout was `31b2b645` with only
`src/ui/landingRisk.ts` supplied from `15291c2b` for the final run.

Fly the Moon in Sandbox with seed 1 at 60 Hz. Sample the deck every
half second. Read the fuel cue only on an active, flyable, fuelled ship
in free flight or contact before settling, when the panel reports fuel
risk or leaves the pilot's low fuel message in control. Keep simulating
after burnout until support or a crash. Every recovery below reached
support with full integrity.

| Start | Rate East | Zero rates | Settle | Fuel at support |
| --- | --- | --- | --- | --- |
| Clear, 8 m, 56 kg | 1 m/s | — | 11 s | 0 kg |
| Uneven, 8 m, 60 kg | 0.3 m/s | — | 13.5 s | 0 kg |
| Clear, 5.5 m, 60 kg | 1 m/s | — | 6 s | 21.69 kg |
| Clear, 3 m, 50 kg | 1 m/s | 6.5 s | 7 s | 22.05 kg |
| Clear, 3 m, 75 kg | 3 m/s | 18 s | 27.5 s | 6.02 kg |

At the [uneven site](../../../../tests/landingSite.test.ts), start in
Approach, select Rate at 3 s and adjust East at 6 s. The footprint was
clear at 10.5 s. Both 8 m flights kept Settle visible through a
three-second delay, with an explicit impact warning as fuel ran short.
In separate runs, choosing Zero rates at the listed Settle time and
delaying Settle by one second still worked. Three seconds cost both ships.

All five cases failed with the private cue extracted from `31b2b645`
into the temporary Boat test. The 8 m cues switched to Zero rates.
The 5.5 m flight showed impact risk at 4.78 m with 0.72 m/s drift and
9.32° tilt. Both 3 m flights showed impact risk after Zero rates.

With `28a18d8d`, the faster 3 m run showed **Stopping drift** until the
first Settle cue at 1.45 m/s drift and 5.14° tilt. Both 3 m descents
still lost the active cue below 1.5 m, at 1.29 m and 1.46 m respectively.
With `15291c2b` the active cue held in both. In the faster flight,
waiting another three seconds after the first Settle cue still landed
the ship dry. Waiting instead for drift below 0.5 m/s and tilt below
5° in a separate braking run exhausted the tank and lost the ship.

All 51 tests in landingReserve, landingSite, landingRisk and panelDescent
passed, along with scoped ESLint and Prettier and
`pnpm exec tsc -p tsconfig.node.json`. Boat returned 404 after deletion.
The readings come from simulation probes. They cover these two sites
and the Sandbox engine. They do not establish a general landing limit
or verify the rendered controls and touch input.
