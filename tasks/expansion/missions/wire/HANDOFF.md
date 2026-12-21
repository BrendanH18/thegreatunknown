# Mission archive handoff

Implementation `5e69f86b` on `162a7c52`. Checked on Boat `bx_g7px322g`
on 21 December 2026 UTC with the proof implementation and tests from
`c2964ea8` and the shared angle correction from `9f060411`.

## Save behavior

- Flight v7 adds the mission ledger to v6. Capture detaches the ledger
  before traversing fieldwork or voyage history. Verification uses the
  exact voyage returned by the history reader and the selected authority.
  Structural damage can enter recovery. An evidence mismatch or unavailable
  authority leaves the slot unverified. Future versions remain protected.
- Opening v3–v6 creates an empty ledger in memory. Reading, exporting and
  queuing uploads preserve original bytes. Transfers retain the wire version
  while assigning a device-local revision. An explicit new save writes v7.
- Each filed report and the active assignment reserve 3 KiB apiece in
  service and archive sizing. Admission compares counts again after capture.
  Sandbox service checks live merit against filed reports and preserves both
  kinds of progress. The codec batches 128 full reports and checks the
  three-proof limit within each row. The streamed format admits 538 parts.
- The server already uses the shared version guard. It now accepts v3–v7,
  retains its 128 MiB limit and stores the original payload. The game
  verifies the full history before adoption.

## Evidence

- The [v6 fixture](../../../../tests/fixtures/archive/flight-v6.txt) is a
  synthetic seed 1 Sandbox flight saved by the original `162a7c52` codec
  before the wire edits. It captured the Earth berth, fitted cobalt paint
  and a spectrometer, advanced 600 ticks and passed flight and berth
  verification. All 1,621 UTF-8 bytes are preserved. The v3–v5 fixtures
  are unchanged.
- `pnpm run build`, `pnpm run lint` and `pnpm run format:check` passed.
  Build includes the three TypeScript projects. Vite warned about large
  boot, rendering and Rapier chunks.
- `pnpm exec vitest run --maxWorkers=3 src/game src/flight/serviceSize.test.ts tests/archiveTransfer.test.ts tests/cloud.test.ts tests/m6-progress/journey.test.ts`
  passed all 336 tests across 27 files. Cloud tests used disposable
  loopback PostgreSQL 16, local signed sessions and an in-memory object
  bucket. The HTTP test uploaded v5, v6 and v7 in sequence, checked each
  download byte for byte, verified the restored flight and rejected stale
  parents with HTTP 409.
- A temporary Playwright probe exercised each legacy fixture in Chromium
  160, Firefox 162 and WebKit 27.2. All 12 IndexedDB journeys passed. They
  covered guest and account slots, byte parity with streamed storage, v7
  saves, backups, stale and cancelled transfers and v8 refusal. The Earth
  flight also restored an active dock proof, filed Sea trials, started
  First light, retained a newer queued save after a late receipt and
  recovered a malformed ledger with the original preserved. A follow-up
  probe in all three engines checked that an evidence mismatch remained
  unverified and aborting a stalled mission lookup disposed its world
  without replacing the prior save or upload.
- A temporary capacity test with a synthetic authority filled all four
  65,536-entry lists, 1,024 burns, 2,048 samples, five ports, 1,023 filed
  reports and one active assignment. Both codecs produced identical
  89,602,589-byte output. The largest of 538 parts used 246,273 bytes.
  The restored record passed history and mission verification.

## Integration and limits

The full isolated `pnpm exec vitest run --maxWorkers=4` with the same
database, `CORRECTION_SWEEP=1` and `EARTH_DETAIL=public/earth-detail.bin`
passed 2,432 tests and failed 22. The lead owns the remaining consumers.

- Sixteen cases in `src/flight/journeyService.test.ts` hit the missing
  recorder count. Supply `log.stats().missionCount` as the number of filed
  reports plus one for an active assignment, including zero when empty.
- Five cases in `tests/portJourney.test.ts` only pass the station log to
  the restored flight for v6. One case in `tests/landingJourney.test.ts`
  lost the walker through v5/v6 guards. The lead is updating the snapshot
  producer and the flight and browser consumers to use v7.

Before the proof commit was available, a disposable Boat-only adapter
cloned and froze the ledger without verifying evidence. Four dependent
tests were omitted from that early run. The adapter was removed. All
results above used the real verifier. The nine-mission test needed the
shared 0.25° threshold correction in `9f060411`. No live accounts,
external storage, production data or native Apple devices were used.
