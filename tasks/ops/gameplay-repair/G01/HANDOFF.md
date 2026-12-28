# G01 · First flight

> **Later changes**
> The Orbit frames here predate the [elapsed time display](../G43/HANDOFF.md).
> See [the correction cases](../G67/HANDOFF.md) for the current lesson.

The lesson now checks the scheduled ignition and lets guidance determine
whether the ship can align in time. Reopening Orbit checks the original
node against a fresh paused forecast. A loaded plan needs **Review saved
burn**. Comparing the forecast is optional. Credit requires the same
guidance run, firing, successful completion, fuel use and a higher measured
apoapsis. No changes to physics, shared contracts or saves.

## Evidence

On Boat `bx_bps3ugwk`, all six Orbit lesson checks passed in Chrome and
Linux WebKit with the bundled guest game, test clock and software
graphics. After [10 seconds](evidence/ten.png)
and [20 seconds](evidence/twenty.png) at 1×, one burn left 17,944 kg.
The second pilot [corrected −10](evidence/wrong-sign.png), reloaded the
plan disarmed and executed without repeating the comparison. The
[result](evidence/result.png) was 435.4 km, 0.13 m below forecast.
Both reloads after completion offered replay. The four existing Chromium
onboarding burn journeys also passed, including reload before comparison.

A separate Chrome flight executed −10, then tried +10. Contact stopped
the correction. **Show control** exposed [Clear all burns](evidence/clear.png)
before [Move clear](evidence/move.png). The lead owns the corresponding
flight log change in `src/flight/actions.ts`. Recheck both messages together.

Typecheck, bundle, scoped ESLint and Prettier passed. All 79 tests across
tutorial, actions, guidance, Orbit plan and altitude passed, including
an expired node, failed alignment, replacement, abort, station contact
and an eccentric replay away from either apsis. The replay's measured
apoapsis agreed with the forecast within a metre. Native devices and an
uncoached pilot remain untested.
