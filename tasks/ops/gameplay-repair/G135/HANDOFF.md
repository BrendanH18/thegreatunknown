# G135 · Approach during a fuel check or a quoted descent

On Boat `bx_ycvnvbna` at `b57d21e8`, Night cleared a pending lunar
Approach on Damp. Closing the deck gave no cancellation notice. Tapping
Approach one tick into a quoted descent to either 250 m or 500 m produced
“Guidance changed · try Approach again” as the program advanced. The
first six new cases failed on that build.

## Flight behaviour

Night, Mark and Pace now leave a pending estimate running. Closing the
deck with Close or its toggle withdraws a pending request. The HUD can
show “Approach check cancelled” for five real seconds, including a
throttle reminder if trim is still set. Existing flight messages and
safety warnings have priority. Closing an already engaged Approach lets
the computer keep flying.

Above 5 km on an airless world, a second orbital descent request during
Autopilot's Descend and hover names the selected height and suggests
trying Approach at hover. The original program keeps control. The notice
expires on a change of program or pilot override. No second estimate
runs. At hover the pilot can still deliberately select local Approach.
The 250 m flight reached its quoted centre clearance and then descended
to an 8 m pad gap after that separate command.

## Checks and limits

The [flight tests](../../../../tests/orbitalApproach.test.ts) use the
stock Sol ship at 107 km above the Moon. With one batch per tick, both
12,000 kg and 7,900 kg stayed on Damp for the first 61 slices through
Night, Mark and Pace. The first started one descent and the second kept
all its fuel. The quoted programs each progressed for 90 ticks, took
another Approach tap during burn guidance and flew another 90 ticks
without using another planning slice. Cut and Abort both released the
computer. An intermediate test caught a stale hover notice after Abort.

All 316 cases in 14 files passed with three Vitest workers. That includes
37 orbital Approach cases, landing journeys and refusals, descent warnings,
local and orbital pilots, guidance, flight actions and ticks. Project
typecheck, scoped ESLint and Prettier passed. The tested source and test
file matched their local Git blobs. The Boat base predates the unrelated
station caution change at `57bc96a0`. Boat returned 404 after deletion.

These are headless simulations. The test clock controls scheduling only.
The lead owns combined browser checks, shared documentation and Opus
recheck.
