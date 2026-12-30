# G189 · Recovery after a queued refresh fails

## Reproduction

The [unit regression](../../../../tests/flightResume.test.ts) drives the
real flight progress and recovery slot handlers with controlled IndexedDB
requests and an ordinary archive stub. A warm insert captures the Moon.
The pilot selects Mars, then Venus before the Mars transaction finishes.
The Mars put aborts with `QuotaExceededError`.

On the supplied code the ordinary Venus save succeeded but recovery still
held the Moon. The Venus refresh compared against the Mars commit that
never landed. A second forced failure never reached the next put. The
control with another tab taking the slot passed.

## Repair and checks

In `3f9a51d6` an overlapping capture follows the last committed or claimed
copy ID for the same mode. A superseded request cannot supply that ID.
Progress keeps the exit reservation separate from the last successful
capture so two failures in a row still allow a retry. Warm first inserts
and ordinary warm refreshes start their transactions synchronously.
The save format and public interfaces are unchanged.

All five cases passed, including a successful overlap, a pending first
insert and another tab taking the slot after the abort. The test checks
the latest recovery record before verification and its removal afterwards.
Another tab's replacement survives. The full focused run passed 258 tests
in 14 files on Boat `bx_zya7dhna` with the supplied `200bcda6` tree and
three changed TypeScript files matching the local Git blobs. TypeScript,
scoped ESLint with zero warnings and Prettier passed. The sandbox was
deleted and the next lookup returned 404.

```sh
pnpm exec vitest run tests/flightResume.test.ts tests/flightCheckpoints.test.ts \
  src/game/archive*.test.ts tests/stationPayload.test.ts src/flight/journeyService.test.ts \
  src/core/flightStart.test.ts tests/archiveTransfer.test.ts tests/surveyJourney.test.ts \
  tests/surfaceSurvey.test.ts
```

## Limits

An overlapping transaction needs the preceding result to establish
ownership. Navigation can still interrupt a guarded read or write. The
lead and G190 separately cover Collect and immediate reload while a
verified survey's recovery copy is retiring. G189 ran no browser, live
account or native device checks.
