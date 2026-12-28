# G93 · Reload during a replacement save

## Failure on 36f2aca2

The supplied Chromium trace shows the original Moon target at Earth
revision 1, stamped 10:54:09.213 UTC. The pilot chose Start over and
selected Mars. The next slot was revision 2, stamped 10:54:19.569,
with the original digest in the backup. One poll saw that slot before
the interruption copy. The next saw both, with the Mars interruption
dated 10:54:20.500. The poll finished at about 10:54:21.063. Reload
started about 3 ms later and finished at 10:54:21.196 on `/play`.
After 60 seconds the page still offered **Recover Exploration · Earth**
or **Start over…**. The trace's storage helper did not return the
interruption's parent or pending commit ID.

Both unchanged cases failed at the same post-reload assertion in
one-worker Chromium. A disposable two-worker probe on the same bundle
checked the missing details inside the browser. In both cases the
interruption had base revision 1, `replacing: true` and the same
`pendingCommit` as the revision 2 stamp's commit ID. During commit
the interruption was dated 659 ms after the stamp. After hiding it was
dated 2,100 ms earlier. Both reopened at the chooser. Choosing Recover
manually reached Mars at revision 3 with the Moon backup intact and
the interruption cleared.

The test fires `pagehide` inside the IndexedDB completion callback,
before the writer learns that it committed. The active scene preserved
the flight and was disposed, removing its `beforeunload` listener.
The real reload then fired `beforeunload` on the inactive document.
History still had `pendingStart=mode=sol` but no `startCommit`, both
after disposal and on the next page. The chooser correctly required a
decision without the matching exit ID.

## Changes and follow-up

`78f63831` hands the active writer's exit ID to history during
preservation on page exit, including when the same edit was already
captured on visibility loss. A visibility change alone still leaves
the launch choice unchanged. A disposed writer's late completion still
leaves the next selection alone.

With that fix alone, the offline pilot case at line 297 still stopped
at **Could not confirm your latest cloud saves**. The trace showed the
Mars interruption while the Moon slot was at revision 1, then Mars at
revision 2 with the original backup and a pending upload. The offline
guard treated the reload as a new explicit request.

`0e44f753` allows this offline reload when the one-use history ID,
interruption ID for the pending write and digest-bound slot commit ID
match. The slot must be exactly one revision beyond the interruption's
parent, with the same mode and seed as the interruption and launch.
Fresh requests, Continue, an uncommitted exit, conflicting or incomplete
proof and sign-in issues still require review. The in-flight offline
notice remains visible. The Chromium pilot test then recovered Mars,
kept Moon on the simulated server while offline and synced Mars on
reconnection. No save format, upload protocol or public link changed.

OP35 caught a regression in the first change. When another tab won
the recovery insert after visibility loss, the new reservation check
also hid the ID of the normal archive write already in progress.
`f6ddf337` lets the same edit and parent return that ID without writing
to the reserved key. The next page must still verify the match. Both
exit events failed the new regression test before this correction.
Stale and disposed writers, a changed pilot and a later edit leave the
history entry untouched.

## Competing tabs in the browser tests

At three workers, both competing-interruption tests failed in Chromium
and Chrome. The Chromium trace showed the untouched Unknown tab open at
9.65 s on the trace clock. The other tab created its Sandbox interruption
at 40.54 s. Unknown had already reached revision 1 at 41.98 s when the
test checked for an empty slot. In the same-seed case, the first Sandbox
tab also saved revision 1 before the test clicked Select target. Both
headless tabs had stayed visible long enough for the normal 30-second
coast save to retire the first tab's launch choice.

`6d53c325` opens the target picker and simulates a hidden first
document while the other tab flies. The test restores visibility, picks
the target and reloads in one task. It keeps both real launches, the
original storage and history assertions and the production timers.

## Verification

Boat `bx_rjm5q83u` ran the production bundle from `36f2aca2` with all four
changed TypeScript files matching the isolated checkout by Git object ID.
The two exit tests failed on the old writer and the offline test failed
before the second change. All 116 checks passed in
flight resume, flight checkpoints, archive lifecycle, flight start and
Clerk links after the fix. TypeScript, scoped ESLint and Prettier passed.
Vite bundled with the existing large-chunk warning.

On the first fix, Chromium also passed nine checks covering an edit
on real reload, an interrupted first replacement edit, a stale tab,
a competing revision, two competing interruptions, an earlier checkpoint,
recovery ahead of another mode and a jump during Start over.

With `f6ddf337`, both unmodified replacement cases passed in Chromium,
Chrome and Linux WebKit with three workers. Each restored Mars at revision
3, kept the original Moon backup and cleared the interruption. The
Chromium-only offline pilot test also passed. The same run exposed the
four setup failures above. Both competing cases passed in WebKit.

With the final test setup, all nine first-edit and competing-interruption
checks passed at three workers on that same bundle, three per browser.
The final typecheck and scoped style checks passed. Deleted the Boat
and confirmed a subsequent lookup returned 404.

To repeat the production checks, run

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --project=chromium --project=chrome --project=webkit --workers=3 \
  flight-resume.spec.ts mode-start.spec.ts \
  -g 'closing (during commit|after hiding)|an interrupted offline pilot|a competing interruption|a reload during the first edit'
```

The runs used software graphics, guest storage and a local simulated
pilot. The browser hook fires a synthetic pagehide before a real reload.
No physical process termination, native Apple device, live account or
deployment was tested. A browser that drops both exit events or denies
history access can still require a choice.
