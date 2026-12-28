# G156 · Flying on after First light

Base `5cc529b7` · Boat `bx_qn74e6ea` · 28 December 2026 UTC

Both [journeys](../../../../tests/surfaceSurvey.test.ts) use seed 1 in
Exploration. Fly the last 25 m, set fuel once on stable support, Scan,
Collect, file First light and accept the next board offer. On the base,
both mission hints said “Check saved flights”. The tests check what a
pilot can do and preserve, leaving the guidance change to G155.

- **Mars, 0°, 0° · Sea trials.** Restore on the pads with 5,000 kg and
  no drive. The survey earned 4 data and 2 resources. Jump drive 1 costs
  2 data and 1 resource. Buy it before Launch. At 6 m Pad gap, To orbit
  refuses. Select Level and full throttle, Cut at Up 1.000 km/s and
  coast to 131 km Pad gap. That left 2,308.30 kg above air and terrain.
  Jump to `hyg/16496`, restore with 1,808.30 kg, fly through the 60 s
  cooldown at 1× and jump to Sol. Restore at Earth with 1,308.30 kg and
  full integrity. Sea trials stayed active and the filed report retained
  2 merit. Scan Earth and verify both discoveries and both arrivals.
- **Enceladus, 30° S, 0° · Two bearings.** Restore with 18,000 kg.
  The pads allow the initial discovery but not the first bearing.
  At 6 m Pad gap, To orbit reports no room. Use Level at full throttle,
  Cut at Up 100 m/s and coast to 3 km Pad gap. Close the panel and Scan
  at 1×. The first bearing survived recovery without another discovery.
  The second bearing and Sea trials docking remain untested here.

The tests drive the controllers, journey recovery, verification, insertion
and fare debit. They substitute the view, devices and storage, with no
browser, account, durable write or Galaxy confirmation UI.

All 25 tests passed with
`pnpm exec vitest run tests/surfaceSurvey.test.ts tests/surveyJourney.test.ts src/game/sandbox.test.ts`.
`pnpm run typecheck`, ESLint with zero warnings and Prettier passed.
The tested file matched the worktree.
