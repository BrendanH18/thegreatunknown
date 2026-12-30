# G23 · Stormwatch departure

The station controller verifies the moving Jupiter berth and a full
18,000 kg tank on both requests. It keeps the quote and ship snapshot
in memory. A restored full berth can request a new quote immediately.
Only `confirmHigh` accepts a matching, freshly planned high orbit with
the same ship, engine and 500 kg fee. Cancel and Close keep the berth.

The tug releases the ship into free flight without the departure spring
or approach pilot. The existing transfer callback advances the clock,
updates heat and propulsion, and resets interpolation. The existing
play handler observes the flight and restores focus when the panel closes.
The save format is unchanged.

## Boat checks

On `bx_fgy4epw8`, all 77 tests below passed on the G23 changes over
`722b0dbc` and again with G22's planner from `f3e78a68`. An initial
regression run used the sandbox's older `28e6e9c2` planner and failed
13 checks. Restoring the assigned planner blob `90c5a927` fixed that
test setup. TypeScript, scoped ESLint and Prettier checks passed.

```sh
pnpm exec vitest run tests/stormwatchDeparture.test.ts tests/portJourney.test.ts \
  tests/portSafety.test.ts src/flight/portControl.test.ts \
  src/physics/meeting.test.ts src/game/missionTracker.test.ts
pnpm run typecheck
```

The five new tests supply a planned endpoint. A separate temporary
integration test used G16's v7 Stormwatch record and G22's real planner.
The clock held at 162520877.0795678 through an ordinary confirmation.
Reloading the quote restored the berth without consent. Explicit
confirmation reached 6,000,000 km above Jupiter at 164087428.41962278
with 17,500 kg and 6,627.28 m/s left. The presentation matched the
arrival. The saved ship reloaded in free flight with the same survey
journal, three station calls and first circuit proof.

G22 separately reported reaching Saturn through this controller,
accepting the Shepherd tow, capturing the berth and restoring the
second circuit proof. G24 owns browser controls including Escape.
The combined UI and G21's local supply changes were outside this check.
