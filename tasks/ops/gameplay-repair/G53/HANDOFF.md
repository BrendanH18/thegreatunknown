# G53 · A revised first burn after coasting

RA33 found that a pilot could fly a valid first burn without earning
credit. Updating the time beyond a minute discarded the cancelled
forecast and kept the revised node for correction hints. Once the delay
fell within a minute, **Review saved burn** restored its time. Pressing
**M** left the time unset, so the lesson lost track of the burn.

At `9f01fb98`, opening Orbit restores the time only for that same
unarmed, unfired edit when it passes the saved plan checks. The paused
forecast still has to match the ship and impulse. Completion still
requires actual firing, fuel spent and a rise in apoapsis. Save formats,
physics and controls are unchanged.

## Checks on Boat `bx_upydjr3h`

- The four valid cases failed on the starting code. Direct execution
  produced `busy` and typing 60 s produced `reset`. A custom Normal
  component of 3 m/s stayed excluded.
- All 93 tutorial and flight action tests passed with the fix. Cases
  cover Abort and a paused edit, T+65 s followed by 8 s in flight and
  T+120 s followed by 70 s. Both direct execution and a further Update
  earned credit once. Existing tests cover partial thrust and invalid
  forecasts.
- On the original production build, a Chromium guest scanned and
  collected at Earth, armed +10 m/s prograde at T+60 s, aborted after
  2 s, updated to T+65 s and coasted for 8 s. The guest pressed **M**
  and executed at T+57 s. Guidance started, but the lesson stayed
  `busy` instead of entering `countdown`.
- With the rebuilt bundle, Chromium and Linux WebKit both reached step
  3 with a 35.4 km rise, 0.000 m/s remaining and 17,941 kg of fuel.
  Both offered replay after reload. The focused Playwright case in
  [orbit-lesson.spec.ts](../../../../tests/e2e/orbit-lesson.spec.ts)
  uses touch emulation at 390 × 844 and the test clock. Run it with
  `pnpm exec playwright test tests/e2e/orbit-lesson.spec.ts --project=chromium --project=webkit -g "after coasting into" --workers=1`.

The prepared checkout matched the code at `9d04003c`. Type checks,
scoped ESLint and Prettier and the production bundle passed. Vite
reported its large chunk warning. The longer delay and second edit
were checked in unit tests. This pass did not cover native devices,
accounts or the full browser suite.
