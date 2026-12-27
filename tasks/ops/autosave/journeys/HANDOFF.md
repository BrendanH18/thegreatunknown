# Gameplay autosave journeys

The nine gameplay specs and the M5–M7 journey scripts now wait for the
committed flight in the selected mode. The shared checks in
`tests/e2e/flightAutosave.ts` read the device revision, digest, timestamp
and version 7 flight through the integrator’s `flightStorage().slot`.
Signed-in journeys also wait for cloud sync and compare the newest cloud
digest with the originating device’s digest. Cloud imports receive a
device-local revision, so later mission progress is compared with the
phone’s own imported slot.

Guest transfers carry IndexedDB to a fresh mobile context. Signed-in
transfers start with empty device storage and use an explicit Sol launch
to exercise Restore and Load before ordinary resume can import the cloud
flight. Failed station and expedition downloads must leave the slot intact.

The Mars loss journeys cover a legacy version 3 recovery copy, retry,
migration after recovery and a separate verified Sol survey. The latter
is the only saved mode when the Sandbox practice flight ends. Other checks
exercise a landed ship, a walk and sample, a refit, mission reports, paid
jumps, service and target changes. Historical exports use actual device
revisions. The paused Observatory tour must leave both the exported
flight and its revision unchanged.

## Verification

Boat `bx_wvx6ztq9` used base `678e2be5` and a frozen pnpm install.
ESLint with zero warnings and Prettier passed for all 22 changed source
files. All three TypeScript configurations passed with the integrator’s
`flightStorage.ts` from `b2923875` and a temporary Boat-only `manual`
alias for unconverted specs outside this assignment. The temporary
helper was restored after the check and Boat confirmed the sandbox stopped.

Before the integrated menu was available, the base build passed nine
practice-landing checks across Chromium, Chrome and WebKit. Separate
Chromium probes exercised two Mars impacts and recovery of the original
version 3 discovery, and the signed-in redirect to the explicit Sol link.
Those probes predated the final confirmation wording and shared Mars
starting orbit.

The lead verified the integrated runtime, menu and storage journeys on
Chromium. Chrome and WebKit also restored the astronaut's excursion,
an active mission and a station refit on a phone viewport. In Chrome,
interrupted surface and station downloads left the stored flight intact
for a successful retry.
See the [integration report](../HANDOFF.md) for the broader checks.
No archived evidence was regenerated.
