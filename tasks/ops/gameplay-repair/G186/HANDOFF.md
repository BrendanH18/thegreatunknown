# G186 · Keep collected dust through a reload during countdown

## Failure

The supplied Linux WebKit run on `50697699` reopened Earth showing
**Collect C** after collecting and reloading in one task. The survey
survived. In the [countdown fixture](../../../../tests/flightCheckpoints.test.ts)
the simulated pilot armed a 10 m/s burn for T+2700, slowed to 1× and scanned
for five seconds. On the original writer the test failed at the ordering
assertion. Collect had started archive verification with no interruption
copy queued.

G187 reproduced the symptom by keeping a read of the archive busy. In a
failing probe the read started before `beforeunload`. The exit handler
queued an insert with the sample and called `commit()`, but neither
transaction finished before `pagehide`. At the start of the next document
there was no recovery key and the unchanged slot contained only the
survey. The original failure report alone did not log these timings.
See [G187](../G187/HANDOFF.md) for the browser checks.

## Repair

* `6736f220` queues the safe checkpoint for survey and sample rewards
  before the first archive read. The writer uses that snapshot and
  commit ID for ordinary verification. A same-task exit reuses the
  reservation. A later reward during a slow save follows the exact
  outstanding commit and moves to the new revision after success.
  A failed refresh or deletion retains the previous ownership check.
* `85a9f5d2` protects a legacy interruption without a pending commit ID.
  In a two-tab unit reproduction the second claimant could replace the
  first tab's newer record. The writer now checks the same mode and exact
  claimed ID, or attempts an atomic insert if it has no matching owner.
  Warm first inserts still queue synchronously.

Neither change alters the save format, public APIs, upload rules or
verification gates. The ordinary writer still decides when rewards are
saved. The countdown copy loads with guidance released.

## Verification

Boat `bx_s6jvkbra` used the supplied `50697699` tree with the five
changed TypeScript files. Git object IDs matched the local checkout.
All 253 tests across 14 files passed. TypeScript, scoped ESLint with
zero warnings and Prettier passed. Deleted the sandbox and confirmed
the next lookup returned 404.
The focused tests exercise verified dust, four data, two resources and
the unarmed plan, successive rewards during replacement, a single backup
rotation, collection during retirement, timeout and retry, unavailable
and occupied slots, stale ownership, a pilot change, disposal and an
unsafe checkpoint. The legacy test models the IndexedDB callbacks.

```sh
pnpm exec vitest run tests/flightResume.test.ts tests/flightCheckpoints.test.ts \
  src/game/archive*.test.ts tests/stationPayload.test.ts src/flight/journeyService.test.ts \
  src/core/flightStart.test.ts tests/archiveTransfer.test.ts tests/surveyJourney.test.ts \
  tests/surfaceSurvey.test.ts
```

## Limits

An occupied or unavailable interruption slot still leaves a reward
dependent on the verified save. A blocked database, a cold connection,
an earlier transaction or a process kill can prevent either write from
finishing. Unsafe flight retains the last safe checkpoint. G186 ran no
browser, native Apple device or live account tests.
