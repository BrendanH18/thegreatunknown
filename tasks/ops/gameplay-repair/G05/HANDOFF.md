# G05 · Explicit flight starts

## Later changes

[G46](../G46/HANDOFF.md) keeps a verified Continue choice across refresh.
[G69](../G69/HANDOFF.md) and [G76](../G76/HANDOFF.md) cover leaving a
shared preview and restoring an interruption or an earlier checkpoint.

## Behaviour

The first briefing and launch links keep the selected mode and validated
seed in this entry's `history.state.pendingStart`. Refresh repeats the
request, including the occupied-slot checks. Starting over and refreshing
before the first edit asks again. Neither a copied URL nor the history
entry carries permission to replace a flight. Ordinary entry still checks
all slots and resumes the latest unambiguous save.

A verified write or an adopted load, recovery or switch retires the
request. If the first edit and reload happen together, the closing page
hands off to normal recovery after queuing the current checkpoint. A
switch to guest also drops the pilot's request.

**Fly on my own** at Earth uses the same requested-slot path as the other
explicit choices. **Continue to flight** and **Continue playing** after
transfer retain ordinary resume. No archive, cloud or URL schema changed.

## Evidence

On Boat `bx_zyhhqzaf`, the production bundle at `28e6e9c2` reproduced both
failures in Chrome. The seeded pilot's target changed from World 1 to Earth
on refresh. A returning pilot selecting Earth got the saved Sandbox
target Moon. The guest refresh and unedited replacement cases failed too.
All account tests used local simulated identities and isolated storage.

The final source and test diff matched the Boat checkout. Checks passed.

* TypeScript, the production bundle, ESLint and Prettier on the changed
  files, and all 40 resume and checkpoint Vitest cases.
* 34 Playwright cases, 17 each in Chrome and WebKit. These covered guest
  and signed-in refresh, custom seed 42, Sandbox, empty and occupied Earth
  slots, transfer, normal resume, interrupted edits, competing revisions,
  blocked storage, cold retries, shared links, mixed links and the device lab.
  The mode tests used desktop Chrome and touch WebKit at 390 × 844.
* Three Chromium-only cases used the isolated pilot host without the
  shared preview servers. They exercised offline replacement and sync,
  cloud-only selection on a new phone and a shared location in conflict
  with an unseen cloud flight. All three passed.

Deleted the assigned Boat after the runs. A subsequent lookup returned 404.

## Integration and limits

Keep the history cleanup in `flightProgress.ts` at verified save and
before unload, and in `journey.ts` after successful adoption. The chooser,
cloud sync and revision checks are unchanged. The lead should update the
launch contract in INTERFACES.md when integrating. Its previous cutoff
was first activation.

A browser can discard an in-flight write on exit. A queued checkpoint
still has to pass the existing recovery and conflict checks. The request
itself contains no progress. No live sign-in, native Apple hardware or
deployment was exercised.
