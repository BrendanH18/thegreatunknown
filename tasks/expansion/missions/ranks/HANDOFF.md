# Survey ranks and orbital readings

Based on `162a7c52`. Tested on Boat `bx_mg4777qv` on 21 December 2026 UTC.

## Scanner and flight integration

- Pass the voyage tracker as the fourth argument to `createProgression`.
  Only a previously discovered target can start a mission reading. A new
  target still follows the ordinary discovery and event capacity rules.
  A reading adds no journal row and pays no data or resources. Dust stays
  limited to one collection per body within 500 km.
- The scanner checks the targeted body's mean-radius range and the
  tracker's permission on every committed step. It accumulates unpaused
  elapsed seconds. Pausing, changing target, losing range or permission,
  toggling Scan, jumping or disposing cancels the reading. Partial progress
  never enters a snapshot. Keep assignment changes inside the paused board.
- Read `Progression.readingFeedback` immediately after `advance`. The next
  advance clears it. The tracker receives the committed flight once at
  completion and returns the result for the pilot. Debug stats include
  `scanning`, `reading` and `progress`.
- Supply filed merit on committed, visual and departure flights and in
  `JournalSample.merit`. The lead owns those connections, the Scan action
  for known targets, mission feedback and the final arrival fuel debit.

## Equipment and guidance

`rankFor` applies the earned percentages to the equipped levels. A
Navigator with a level-one scanner and spectrometer can scan at exactly
3,450 km in about 1.16 seconds. The Moon's sample pass now gives that
range while keeping the planned approach, burns and dust limit unchanged.
The HUD, campaign hints, upgrade cards and purchase reviews use the same
figures. A rank change dismisses a stale upgrade review.

A Fellow with a relay and level-three drive pays exactly `320 / 3` kg
and starts a 12.8 s cooldown. The atlas retains the exact quote for
confirmation. The host debits `Outcome.jump.fuelKg` once. Earned rank
leaves existing cooldowns, drive locks, prices and purchased levels intact.

## Evidence and limits

- `pnpm run build` passed all three TypeScript projects and Vite. Vite
  warned about chunks over 500 kB. Lint, formatting and Git whitespace
  checks passed.
- `pnpm run test --maxWorkers=2 --silent=true` passed 2,424 tests in 256
  files with three optional skips. Rerunning the Earth detail and correction
  suites with `EARTH_DETAIL=public/earth-detail.bin CORRECTION_SWEEP=1`
  passed all 14 tests. The optional PostgreSQL test lacked a test database.
- Playwright passed 24 journal and nine atlas cases across Linux Chromium,
  Chrome and WebKit. Chromium also passed both stock Sol flight and galaxy
  journeys. The journal fixture exercises rank changes with the same records,
  payloads, confirmation, keyboard and touch. Nine ranked captures and the
  logs are in the local ignored directory `artifacts/expansion/missions/ranks/`.
  Recreate captures with `JOURNAL_CAPTURE=1 pnpm exec playwright test tests/e2e/journal.spec.ts --workers=1`.
- A separate Boat probe used real flight ticks and tracker source blob
  `5c78246eb24b081bea2d2685ff038268bc849a44`. It flew First light, restarted
  Two bearings during a partial scan, restored the journal and ledger
  after one reading, coasted at 100× and took the next reading at 1×.
  Separation was 52.17°. Double filing left two reports and five merit.
  Earth paid four data and two resources once. The level-one relay quote
  and jump outcome both gave 360 kg and 43.2 s. The probe and its log
  are beside the captures.
- The probe supplied merit from the tracker and restored detached in-memory
  state. The integrated v7 save journey, menu and HUD wiring, arrival debit
  and native Apple checks remain outside this isolated run.
