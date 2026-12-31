# F6 · Review of 042251a3

**Approve with small corrections.** No harm found.

## Corrections

1. **`tests/m6-onboarding/guided-view.pw.ts:167` now fails.** It expects "Duration" while firing. Both "Moon departure" tests failed in Chromium. With `name === 'aligning' ? 'Duration' : 'Burn left'` both pass. CI skips it.
2. **Correction allowance, `src/ui/autopilotPrograms.ts`, `corrections ? 5 : 0`: use 7.** Update its unit test. From 144 new headless trips:

   | Trips | Flown | Over the range | Over with 7 |
   | --- | --- | --- | --- |
   | Moon to moon | 84 | 9 | 0 |
   | Planet to moon | 48 | 3 | 3 |
   | Moon to planet | 12 | 0 | 0 |

   Io → Ganymede ran over 4 times out of 4 (13:18 to 14:32 against 7–13), Io → Europa 2 of 4. The cost is a wider Moon quote, 7–15. The three left are Pluto → Charon, about 16:20 to 16:30 against at most 10.
3. **Drop " without Fast".** My judgement, not a player test. Nothing else on that screen mentions Fast. Nine moon trips showed it, where the fast coast lasted only 58 to 89 s. The help already says "at the default warp limit".

## Answers

- **Stable:** the text didn't change over 600 paused frames, nor in 5 s with the panel open at four sizes. It hides while a new route is computed. Engage closes the panel. One call takes 0.7 µs, at most ten times a second.
- **Orbit programs:** all 46 flown were in range.
- **Burn left:** by hand (1 to 2,000 m/s) and on Autopilot (11 burns, down to 0.05 s) it never rose. It read 0.0 for the last three ticks, and thrust stopped within 0.02 s of the schedule. Burns of 0.1 m/s or less by hand end before it appears.
- **Stopped early:** on abort, steering or lack of fuel the box disappears at once, at 28.0 s in my test. The message gives the m/s left.
- **"Duration" elsewhere:** no other player text shows it while firing.

## Checks

Type check, lint, 59 unit tests, `autopilot-hud` (6) and two `autopilot.spec` tests passed. Six deliberate breaks each failed one. Not run: WebKit, a real phone, Fast.

## Outside this card

On one Pluto → Charon trip, a near-zero trim waited 12 minutes at 1×. F6 didn't cause it.
