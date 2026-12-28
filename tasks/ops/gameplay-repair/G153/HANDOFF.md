# G153 · Low fuel with the gear down

On Boat `bx_zkyyxz3p` at `f1942b79`, the 3 m Rate hovers on Mars
(130 kg) and Io (65 kg) still showed no fuel caution at 57.8 and
30.3 kg respectively. Both 65 kg sideways starts on Io also missed it.
The gear message replaces the pilot's warning. The panel now checks
the powered descent reserve in air during slow Rate flight with the
gear down over a clear site. Physics and `lowFuelCue` are unchanged.

The [controller tests](../../../../tests/landingReserve.test.ts) fly
Sandbox seed 1 at 60 Hz. Both hovers and a Mars Settle from 4.5 m
reached support under power. On Io, waiting three seconds for each
action (Zero rates, then Settle) landed all four starts at full integrity.
At 1 m/s East, 47 and 65 kg left 13.77 and 16.43 kg. At 3 m/s East
they left 0 and 2.55 kg. The faster runs still showed **Low fuel ·
Impact risk** 5.5 s after Zero rates at 10.69° and 10.14° tilt, then
Settle at 6 s. Recheck that transition with the separate tilt changes.
These are simulation results without browser or device coverage.

All 65 tests passed. Checks in `~/repair` used

```sh
pnpm exec vitest run tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts --reporter=dot
pnpm exec eslint src/ui/landingRisk.ts tests/landingReserve.test.ts --max-warnings 0
pnpm exec prettier --check src/ui/landingRisk.ts tests/landingReserve.test.ts
pnpm exec tsc -p tsconfig.node.json
```
