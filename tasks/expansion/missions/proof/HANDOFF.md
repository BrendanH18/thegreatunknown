# Mission proof handoff

Apply this commit after `c2964ea8`, `f217e196` and `c83d8732` on the
shared `162a7c52` base. Use the shared angle cutoffs from `9f060411` and
the three-argument `scanRange` from `4c190907`.

## Save path

1. Call `captureMissions` before reading the large lists. It checks the
   exact ledger, mission and proof fields, limits, step order, rank at
   acceptance, chronology and unique credits. The copy is deeply frozen.
   A malformed ledger raises `InvalidEnvelope` for local recovery.
2. Pass that ledger, the record returned by `readHistory`, the verified
   expedition and ship log, and the same authority and signal to
   `verifyMissions`. It resolves each relevant ID once in batches of up
   to 256. Replay advances through the recorded visits and discoveries
   in order. A jump can share an epoch with actions on either side.
   Sample indices, discovery and dust order and station counts
   disambiguate repeated actions. Two bearings requires a later second
   scan. An occupied berth fixes the primary for assignments accepted
   after docking. The verifier yields between batches and during long histories.
   Cancellation and lookup failures propagate to the caller.

## Boat evidence

On `bx_6k5sn7e4`, all eleven focused tests, the core missions test, ESLint,
Prettier and `pnpm run typecheck` passed with the shared helpers above. The
capacity fixture passed through `readHistory` with 65,536 entries in
each journal list and 65,536 arrivals. Its 1,024 reports needed four
additional body batches.

With the archive changes from `5e69f86b`, ranks from `4c190907` and tracker
from `211347e2` in a temporary Boat copy, all 345 tests in 27 files passed.
The initial copy was missing the shaders needed by the tutorial test.
Restoring that directory allowed the full command to run.

```sh
pnpm exec vitest run src/game src/core/missions.test.ts tests/archiveTransfer.test.ts src/flight/serviceSize.test.ts --maxWorkers=3
```

A separate temporary test took the nine-assignment fixture through
v7 verification, serialization, streamed assembly and reauthorization.
Bytes and signed zero survived. Merit was 30 with the last report ready
to file and 38 with it filed. Changing the discovery time was rejected.

A second temporary test used the tracker and port controller to
survey, take two bearings, retry a capture after a stock departure,
fit an instrument and deliver a sample. The Sandbox authority accepted
the restored v7 save. Filing the delivery twice raised merit from 7 to
12 once and the resulting ledger passed verification again.

## Evidence limits

The verifier uses the saved facts. The voyage does not record every
primary change, a timestamp for dust, every intermediate capture,
historical outfits or a trajectory for each observation. The reader
can bound a middle call by its ordinal and endpoints and a scan by the
possible equipment, purchased level and merit then earned. Live flight
must enforce the actual capture, reading, departure and orbit gates.
Body identity supplies the system and landability. Generated terrain,
gravity and atmosphere remain live offer and instrument checks.
The focused tests use synthetic histories and a test authority.
The controller check used scripted telemetry. The lead owns the
end-to-end flight test.
