# G151 · Landed mission guidance after OP95

Base `4780190f` · Boat `bx_pt5chcnf` · 28 December 2026 UTC

## Changes

- The mission strip and active step use the same flight advice. Local field
  work and boarding still come first. A first scan or dust collection on
  the pads takes priority over departure, even with a full tank. A dry
  ship keeps the G147 Close panel → Target, Scan or Collect wording.
- To orbit uses the controller's goal, ideal speed, thrust, density and
  ascent estimate on worlds with and without air. A stock Mars ship at
  1,500, 5,000 or 10,000 kg and an Io ship at 3,000 or 3,300 kg get no
  launch instruction for a return to orbit without an alternative.
- Below mean height, a short Rate climb can reach the scanner. Show a Pad
  gap target and budget for the climb, scan and landing. A repeat reading
  requires free flight, clear air and any required angular separation.
- An alternative Level climb uses the higher of the live terrain bound and
  atmosphere. Account for launch, gravity, drag, Cut and coasting. Allow
  free Service only in Sandbox. A jump back to the current system requires
  room for two events and both fitted fares. Check one fare for a return
  to another system. The instructions give Up and Pad gap in deck units.
- No changes to control, physics, economy, saves or service eligibility.

## Evidence and limits

G151 checks the instructions against telemetry, including the live
progression and tracker for the 13 kg and dry surveys. The synthetic
climb samples check which controls the strip and board recommend. G152
independently flew the routes. The Moon targets use the reported +10 m/s
Rate climb, Zero rates 10 m above mean height, or Level and Cut at Up
300 m/s for Service. The reported Mars cut at 1.000 km/s left fuel for
two stock fares from 4,000 kg and only one from 3,000 kg. G151 did not
spend a fare, run a browser or inspect the integrated landing deck.

The vertical forecast is a bounded estimate with one-second steps, no
rotational assistance and some control margin. Waiting, steering or
cutting late can spend that margin. The hop assumes a prompt Approach
and Settle over the launch site. Flight follow-up uses near-vertical
motion, since the mission scene has no landing mode or launch history.
Neither a return transfer from the arrival orbit nor an earlier checkpoint
is guaranteed. The lead owns the integrated deck, docs and review.

## Boat verification

- `pnpm exec vitest run src/game src/ship/landingPilot.test.ts tests/{surveyJourney,stationPayload}.test.ts`
  passed all 498 tests in 28 files, including 41 mission brief cases.
- `pnpm run typecheck`, ESLint with zero warnings and Prettier checks
  passed. The three tested files matched the staged Git blobs.
- Removed the temporary cost probe and requested deletion of the assigned fork.
