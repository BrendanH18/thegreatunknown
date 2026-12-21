# Assignment tracking

The [tracker](../../../../src/game/missionTracker.ts) records the nine
ordered assignments from the [mission card](../../missions.md). Each
voyage owns a tracker. Pass it the verified ledger, then observe the
committed flight once to establish the journal, field and station cursors.
Observe each subsequent committed step and action, including same-time
actions and the final state before saving or jumping.

- The host rechecks offers against voyage authority before acceptance.
  Acceptance captures the current primary, and for Second camp the last
  local sample index. Only a filed report contributes merit.
- Discoveries and dust follow the scanned world, including across a
  sphere of influence. A new capture needs a matching berth and the next
  call number. A stock release leaves Sea trials open for another capture.
- Return to orbit requires an unberthed ship with a bound trajectory.
  Periapsis clears both air and terrain and apoapsis stays inside the
  primary's sphere of influence. Reopening a checkpoint adds no evidence.
- The scanner owns range, duration and cancellation. It calls
  `requestReading` before a repeat and `finishReading` on completion.
  The latter checks the live flight again, measures the inertial bearing
  and computes stellar elevation from the ship in the local frame.

## Verification

Boat `bx_fmvfpq84` used `162a7c52` plus the lead's shared angle helpers
from `9f060411`. The [focused tests](../../../../src/game/missionTracker.test.ts)
exercise all nine assignments, exact 45° and 0.25° cutoffs, restore,
refitting, stale events and duplicate filing. They use the real survey
journal, ephemeris and port commands. The tests place the ship at the
collar, supply field notes and call scanner completion directly.

All 12 tracker tests passed. `pnpm run test` passed 2,418 tests across
257 files, including the tracker. Three opt-in checks were skipped
(PostgreSQL, Earth detail and the correction sweep). `pnpm run typecheck`
and focused ESLint and Prettier checks passed.

The integrated scanner, save validation, guest and account transfers,
and browser journeys remain separate integration checks.
