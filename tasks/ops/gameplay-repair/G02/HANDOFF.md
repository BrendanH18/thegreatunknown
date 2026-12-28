# G02 · Saving during a manual countdown

The normal and interruption writers now share a safe checkpoint during
manual alignment and waiting. Only the saved ship releases the guidance
hold. Its motion, fuel, target, journal and affordable burn times survive.
The existing unpowered forecast still decides whether to keep an earlier
checkpoint. Travel and service still require idle guidance. Firing,
autopilot burns and other unsafe states retain their previous guards.
No save format, writer, recovery or warp changes.

On Boat `bx_k34ss6pr`, the flight fixture verified a two-burn plan with
no selected body during a hazardous Earth approach. Both countdown phases
preserved the ship and the approach warning. Ignition blocked saving.
Chrome and Linux WebKit recovered the survey, dust, 4 data, 2 resources,
Earth target and disarmed 10 m/s burn at T+40 after an ordinary reload
and T+2695 after reloading in the collection action. The browser tests
use the project clock and real guest storage. Type checking, bundling,
changed-file lint and formatting passed, as did 156 focused Vitest tests
and eight browser cases including tutorial and over-budget regressions.

After integrating G06 and the writer repairs, rerun
`tests/e2e/countdown-save.spec.ts` and `tests/flightCheckpoints.test.ts`.
Check a distant burn while coasting in manual hold, then at 1× while
scanning. Confirm that reopening Orbit still requires explicit execution.
The isolated build did not include coast changes or exercise cloud sync.
