# Archive handoff

Built on `706bfe56` and checked on Boat `bx_72ybrrf5` on 21 December 2026 UTC.
Implementation `30e2c31a` and release fixtures and transfer tests `b9cfde22`
produced the tested Git tree `38a97ad4`.

## Save behavior

- Opening v3–v5 produces a stock v6 flight in memory. Verification, export,
  streaming and transfers retain the original format until a new save.
  Existing headers, revisions, backups, upload parents and deletion rules stay
  in effect. Local recovery protects future versions even with a bad checksum.
- v6 carries the expedition and a detached, frozen outfit, berth and up to
  five unique station rows. Rows are ordered by first capture. Repeat calls
  can interleave. Both recorded endpoints must fall within the voyage, in
  Sol, after or at a known visit to that world. A prior visit or legacy
  prefix counts. The log stores only the count and endpoints of repeat visits.
- A berth needs the latest capture, matching Sol frame, damp hold, a live
  hull and no walker, landing or burns. Later travel and field samples reject
  that berth. Sandbox cheats require free flight and keep fittings, calls and
  fieldwork through review and confirmation. Service sizing checks sample
  and station row counts before and after capture.
- The cloud API admits only v3–v6 envelopes and keeps the bytes opaque.
  The game validates the full history before adopting a transfer.

## Evidence

The files in `tests/fixtures/archive/` came from the corresponding historical
simulation and serializer on Boat. Each uses seed 1 and its original UTF-8
bytes, including the release header order. These are synthetic flights.

| Fixture | Source | Bytes | Flight |
| --- | --- | ---: | --- |
| flight-v3.txt | `ee964db0` | 1,416 | Sol Earth scan, sample, rename and drive upgrade |
| flight-v4.txt | `de23a79e` | 1,561 | Sandbox Moon landing under power |
| flight-v5.txt | `097d4c42` | 1,935 | Sandbox lunar walk with one core sample |

- `pnpm run lint`, `pnpm run format:check` and `pnpm run build` passed,
  including all three TypeScript projects. Vite reported large chunks for
  boot, rendering and Rapier.
- All 292 tests in the focused run passed with disposable loopback PostgreSQL
  16, an in-memory object bucket and local signed test sessions. The command
  was `pnpm exec vitest run src/game src/flight/serviceSize.test.ts tests/archiveTransfer.test.ts tests/cloud.test.ts tests/m6-progress/journey.test.ts`.
  A signed v5 upload followed by a fitted v6 berth preserved both downloads
  byte for byte and rejected the stale parent with HTTP 409.
- A temporary IndexedDB probe ran each release fixture in Chromium 160,
  Firefox 162 and WebKit 27.2. All nine passed. It covered guest and account
  imports, streamed restore and byte parity, backup, interrupted and stale
  transfers, v7 refusal, a fitted v6 berth, departure, and a late receipt
  preserving a newer queued save. No live accounts or external services ran.
- The full `pnpm exec vitest run --maxWorkers=4` with the same database,
  `CORRECTION_SWEEP=1` and `EARTH_DETAIL=public/earth-detail.bin` passed
  2,315 tests and failed two in the lead's flight integration scope.

## Integration gaps

On the isolated base, `tests/landingJourney.test.ts:462` accepted an invalid
walker altitude because `src/flight/landingStart.ts` only validates and
returns walkers for v5. `src/flight/journeyService.test.ts:92` still expects
v5 after service adoption. The lead owns the flight version guards and tests.

The transfer fixtures use analytical berth data. Orbit and the lead must
verify the physical seat at the snapshot epoch before swapping flights, then
exercise live capture, restore and departure. The lead also supplies
`portCalls` as the number of distinct rows in recorder stats and blocks
jumps and cheats during docking control.
