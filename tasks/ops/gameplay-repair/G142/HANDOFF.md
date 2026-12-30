# G142 · Preserve a paid jump after a slow archive start

## Reproduction

On Boat `bx_rnxu69sb` the supplied production bundle used the same game
code as `ec0849a0`. Disposable Chromium probes flew the guest journey
in `jump-readiness.spec.ts`. The pilot surveyed Earth, collected a sample,
bought the drive and jumped to `hyg/16496`. The probes held the archive
digest only after the canvas changed and read the interruption key from
a separate connection at the first reveal.

- Hold the first archive open response for 3.5 seconds. The three-second
  recovery check timed out. Later device reads and all three ordinary
  saves succeeded, but the unavailable reservation prevented recovery
  writes for the rest of the flight. The key was missing at reveal and
  the later read still found no interruption. A real reload returned to
  Earth with 18,000 kg after the arrival had shown 17,500 kg.
- Close the warmed recovery database and dispatch its close event just
  before Confirm. The arrival had to open a connection after activation.
  The key was absent at reveal. With an ordinary reopen the later read
  found the arrival and reload worked. Holding the versioned open responses
  for 3.5 seconds after closing left the key empty through reload and
  brought back Earth with 18,000 kg.

Both paths reproduce the symptom from the original shard. The reported
trace timings alone cannot distinguish them.

## Change

After the device slot becomes readable, retry an unavailable interruption
check before adopting the view. A selected recovery keeps its exact ID
check. A known occupied key stays reserved. Jump and Sandbox service now
wait for the bounded recovery open before activation, with cancellation
through the pending scene signal. A failed open still permits play. The
existing writer queues the atomic insert only after a successful reveal.
No archive format, ownership rule, upload or timer changed.

The extra browser case fails the first archive open with a timeout error
and refuses the first attempt to create the recovery store. It verifies
both faults ran. It shares the original first-reveal read, departure
and arrival checks, real reload and final verified slot assertions.
The original case runs without fault injection. The station fixture
models unavailable recovery storage.

## Verification

The production build, TypeScript, scoped ESLint and Prettier passed.
Vite reported its existing large-chunk warning. All 144 Vitest cases
passed across flight resume, flight checkpoints, station payload,
flight start, archive lifecycle and journey service.

Both paid-jump cases passed in Chromium and Linux WebKit with two
workers. The read at reveal saw `['autosave', 1]`. The departure
remained in the slot while the interruption held the paid arrival.
Reload restored 17,500 kg, verified the arrival and retired its copy.
The three changed TypeScript files matched the isolated checkout by
Git object ID.

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --project=chromium --project=webkit --workers=2 jump-readiness.spec.ts \
  -g 'a paid jump survives'
```

Separate Chromium probes on the rebuilt game held the initial response
for 3.5 seconds, held the warm connection response for 5.5 seconds or
closed the warm connection and held the reopen for 3.5 seconds. Each
read the key at reveal and restored 17,500 kg on reload. A fourth
probe failed the initial check in G77's Continue Earth journey with
a newer Sandbox interruption. The chosen Earth save resumed and the
Sandbox interruption survived unchanged.

An earlier combined run had 19 passes, two failures and one expected
WebKit skip. Both engines passed the three G77 cases, blocked guest
storage, the unreadable pilot slot, cross-tab ownership, closing-page
writes and the original jump. The first version of the new test tried
to close a live connection before Confirm. In Chromium under load the
hook found no live handle. The final test above injects a failed open
directly and verifies the injection without depending on that timing.

The other failure was the Chromium-only signed-in outage case at
`flight-resume.spec.ts:1333`. Mars was still targeted on reload, but
the offline notice was missing. The trace shows an aborted save list at
90,996 ms and a retry at 97,117–97,276 ms. The active view was observed
at 97,125 ms. The retry changes the status to checking and the notice
requires offline at adoption. The trace does not log the exact status
at adoption. The full signed-in test passed alone on the same build,
including upload after reconnection and resume on the second device.
Reported the notice separately to the lead. No account code changed.

The probes used software graphics and a real reload. No live accounts,
native Apple browsers or physical process kills were tested. An occupied
recovery key or persistent storage failure can still leave a jump
unprotected until its verified save finishes. Deleted the Boat and
confirmed a subsequent lookup returned 404.
