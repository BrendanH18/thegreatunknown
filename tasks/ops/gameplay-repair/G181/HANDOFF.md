# G181 · Keep a slow Rate crossing over steep ground

The thresholds below describe this candidate. The [integrated
change](../G183/HANDOFF.md) extends the turn allowance down to just
above 5 m, matching the climb instruction.

The [landing deck](../../../../src/ui/landingRisk.ts) uses one crossing
decision with and without a fuel warning. It now keeps **Zero rates once
clear** on steep ground above 5 m, where the deck already offers a move.
With less than three seconds to spare beyond descent, the warning still
says **Move until clear**. The pilot still chooses a heading and when to stop.

[Rate](../../../../src/ship/landingPilot.ts) limits sideways acceleration
to half its vertical reference above the gear. The resulting maximum
aim is atan(0.5), about 26.6° from vertical. Above 5.2 m through 40 m,
an active, powered Rate hover over uneven or steep ground can now lean
under 27° with a target up to 1 m/s and measured drift up to 1.1 m/s.
The vertical component of full thrust must cover gravity. At 5.2 m and
below, the 10° limit still applies. Only uneven ground permits the low
sidestep at 5 m and below. No physics, fuel reserves, descent timing,
gear rules, clear-site actions or player-facing strings changed.

## Verification

Boat `bx_4gvj4un7` used the prepared `50697699` tree with the G181
files overlaid. Both new [braking tests](../../../../tests/landingBraking.test.ts)
failed on that base with an empty crossing cue. An added 5.1 m assertion
also failed on the first candidate `7d944496`, which kept the crossing
only above 5.2 m. The final candidate `27da1c75` covers the 5 m move
threshold separately from the 5.2 m lean limit.

All 109 tests in seven suites passed on the final candidate. Prettier,
ESLint and all three TypeScript checks passed. Boat returned 404 after
deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check src/ui/landingRisk.ts tests/landingBraking.test.ts
node_modules/.bin/eslint src/ui/landingRisk.ts tests/landingBraking.test.ts --max-warnings 0
pnpm run typecheck
```

The new cases use controlled readings on Io and Moon Rate flights.
G182–184 cover the timed routes, low-gravity flights and rendered phone
panel separately. These tests do not predict terrain ahead or guarantee
that the chosen heading will reach a clear patch before fuel runs out.
